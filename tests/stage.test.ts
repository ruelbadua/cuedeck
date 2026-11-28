import { describe, expect, it } from 'vitest'
import { activeMessages, DEFAULT_MESSAGE, DEFAULT_PROP, DEFAULT_TIMER, formatTimer, initialOverlay, msUntilTime, reduceOverlay, runtimeOf, timerValue } from '../src/shared/overlays'
import { allLayouts, BUILTIN_LAYOUTS, buildStageFeed, DEFAULT_STAGE_LAYOUT_ID, EMPTY_FEED, layoutById, statusText } from '../src/shared/stage'
import { chooseStageTarget } from '../src/shared/stagePlacement'
import { initialLive, reduceLive } from '../src/shared/liveReducer'
import { isMessageDef, isPropDef, isStageLayout, isTimerDef, parseCommand, parseOverlayCommand, parseStageFeed, validateSetting } from '../src/shared/validate'
import type { MessageDef, Slide, TimerDef } from '../src/shared/types'

const T0 = new Date(2026, 10, 8, 9, 0, 0).getTime() // 8 Nov 2026, 09:00:00 local
const timer = (over: Partial<TimerDef> = {}): TimerDef => ({ id: 'tm1', name: 'Countdown', ...DEFAULT_TIMER, ...over })
const message = (over: Partial<MessageDef> = {}): MessageDef => ({ id: 'm1', name: 'Phones', text: 'Please silence your phones', ...DEFAULT_MESSAGE, ...over })

describe('timers', () => {
  it('counts down from start, pauses without losing time, and resets', () => {
    const def = timer({ durationSec: 300 })
    let s = reduceOverlay(initialOverlay, { type: 'timerStart', id: 'tm1' }, T0)
    expect(formatTimer(timerValue(def, runtimeOf(s, 'tm1'), T0))).toBe('5:00')
    expect(formatTimer(timerValue(def, runtimeOf(s, 'tm1'), T0 + 61_000))).toBe('3:59')
    s = reduceOverlay(s, { type: 'timerPause', id: 'tm1' }, T0 + 60_000)
    expect(formatTimer(timerValue(def, runtimeOf(s, 'tm1'), T0 + 999_000))).toBe('4:00') // paused: time stands still
    s = reduceOverlay(s, { type: 'timerStart', id: 'tm1' }, T0 + 120_000)
    expect(formatTimer(timerValue(def, runtimeOf(s, 'tm1'), T0 + 150_000))).toBe('3:30')
    s = reduceOverlay(s, { type: 'timerReset', id: 'tm1' }, T0 + 200_000)
    expect(formatTimer(timerValue(def, runtimeOf(s, 'tm1'), T0 + 300_000))).toBe('5:00')
  })
  it('stops at zero or keeps counting below zero', () => {
    const run = (def: TimerDef, at: number) => timerValue(def, { status: 'running', startedAt: T0, elapsedMs: 0 }, T0 + at)
    const stop = timer({ durationSec: 10, overrun: 'stop' })
    expect(run(stop, 10_000)).toMatchObject({ ms: 0, done: true })
    expect(formatTimer(run(stop, 99_000))).toBe('0:00')
    const over = timer({ durationSec: 10, overrun: 'continue' })
    expect(formatTimer(run(over, 22_000))).toBe('-0:12')
    expect(run(over, 9_500).done).toBe(false)
    expect(formatTimer(run(over, 9_500))).toBe('0:01') // never shows 0:00 before the end
  })
  it('counts up and formats hours', () => {
    const up = timer({ kind: 'countup' })
    expect(formatTimer(timerValue(up, { status: 'running', startedAt: T0, elapsedMs: 5000 }, T0 + 62_000))).toBe('1:07')
    expect(formatTimer({ ms: 3_725_000, done: false, direction: 'up' })).toBe('1:02:05')
    expect(formatTimer(timerValue(timer({ durationSec: 7200 }), { status: 'stopped', startedAt: null, elapsedMs: 0 }, T0))).toBe('2:00:00')
  })
  it('counts down to a time of day, rolling over to tomorrow', () => {
    expect(msUntilTime('09:30', T0)).toBe(30 * 60_000)
    expect(msUntilTime('09:00', T0)).toBe(24 * 3600_000) // already passed (exactly now): tomorrow
    expect(msUntilTime('08:00', T0)).toBe(23 * 3600_000)
    const def = timer({ kind: 'toTime', toTime: '09:45' })
    expect(formatTimer(timerValue(def, runtimeOf(initialOverlay, 'x'), T0))).toBe('45:00')
  })
  it('timer commands for a stopped or already-running timer change nothing', () => {
    const s = reduceOverlay(initialOverlay, { type: 'timerStart', id: 'a' }, T0)
    expect(reduceOverlay(s, { type: 'timerStart', id: 'a' }, T0 + 5)).toBe(s)
    expect(reduceOverlay(initialOverlay, { type: 'timerPause', id: 'zzz' }, T0)).toBe(initialOverlay)
  })
})

describe('messages and props', () => {
  it('shows a message, replaces it by id, and hides it', () => {
    let s = reduceOverlay(initialOverlay, { type: 'showMessage', message: message() }, T0)
    s = reduceOverlay(s, { type: 'showMessage', message: message({ text: 'Updated' }) }, T0 + 5)
    expect(s.messages).toHaveLength(1)
    expect(s.messages[0].def.text).toBe('Updated')
    expect(activeMessages(s, T0 + 10)).toHaveLength(1)
    s = reduceOverlay(s, { type: 'hideMessage', id: 'm1' }, T0 + 20)
    expect(s.messages).toEqual([])
    expect(reduceOverlay(s, { type: 'hideMessage', id: 'm1' }, T0)).toBe(s)
  })
  it('an auto-hide message disappears by itself', () => {
    const s = reduceOverlay(initialOverlay, { type: 'showMessage', message: message({ autoHideSec: 5 }) }, T0)
    expect(activeMessages(s, T0 + 4_999)).toHaveLength(1)
    expect(activeMessages(s, T0 + 5_000)).toHaveLength(0)
    const stays = reduceOverlay(initialOverlay, { type: 'showMessage', message: message({ autoHideSec: 0 }) }, T0)
    expect(activeMessages(stays, T0 + 99_999_999)).toHaveLength(1)
  })
  it('toggles props and can hide everything at once', () => {
    let s = reduceOverlay(initialOverlay, { type: 'showProp', id: 'logo' }, T0)
    expect(reduceOverlay(s, { type: 'showProp', id: 'logo' }, T0)).toBe(s)
    s = reduceOverlay(s, { type: 'toggleProp', id: 'bug' }, T0)
    expect(s.props).toEqual(['logo', 'bug'])
    s = reduceOverlay(s, { type: 'toggleProp', id: 'logo' }, T0)
    expect(s.props).toEqual(['bug'])
    s = reduceOverlay(s, { type: 'showMessage', message: message() }, T0)
    s = reduceOverlay(s, { type: 'hideAll' }, T0)
    expect([s.props, s.messages]).toEqual([[], []])
    expect(reduceOverlay(s, { type: 'hideAll' }, T0)).toBe(s)
  })
  it('revision increases with each change', () => {
    let s = reduceOverlay(initialOverlay, { type: 'showProp', id: 'a' }, T0)
    s = reduceOverlay(s, { type: 'hideProp', id: 'a' }, T0)
    expect(s.revision).toBe(2)
  })
})

describe('validation', () => {
  it('accepts good definitions and rejects bad ones', () => {
    expect(isTimerDef(timer())).toBe(true)
    expect(isTimerDef(timer({ durationSec: 0 }))).toBe(false)
    expect(isTimerDef(timer({ toTime: '25:00' }))).toBe(false)
    expect(isTimerDef(timer({ id: 'has space' }))).toBe(false)
    expect(isMessageDef(message())).toBe(true)
    expect(isMessageDef(message({ text: 'x'.repeat(501) }))).toBe(false)
    expect(isMessageDef(message({ color: 'red' }))).toBe(false)
    const prop = { id: 'logo', name: 'Logo', ...DEFAULT_PROP }
    expect(isPropDef(prop)).toBe(true)
    expect(isPropDef({ ...prop, w: 0 })).toBe(false)
    expect(isPropDef({ ...prop, kind: 'video' })).toBe(false)
  })
  it('validates settings arrays, unique ids and layout names', () => {
    expect(validateSetting('timers', [timer()]).ok).toBe(true)
    expect(validateSetting('timers', [timer(), timer()]).ok).toBe(false)
    expect(validateSetting('messages', [message()]).ok).toBe(true)
    expect(validateSetting('props', 'nope').ok).toBe(false)
    expect(validateSetting('stageDisplayId', null).ok).toBe(true)
    expect(validateSetting('stageLayoutId', '').ok).toBe(false)
    const custom = { ...BUILTIN_LAYOUTS[0], id: 'mine', name: 'Mine' }
    expect(validateSetting('stageLayouts', [custom]).ok).toBe(true)
    expect(validateSetting('stageLayouts', [{ ...custom, id: 'builtin:x' }]).ok).toBe(false) // the prefix is reserved
    expect(isStageLayout({ ...custom, elements: [{ ...custom.elements[0], w: 500 }] })).toBe(false)
  })
  it('checks overlay commands and stage feeds crossing the IPC boundary', () => {
    expect(parseOverlayCommand({ type: 'timerStart', id: 'tm1' })).toEqual({ type: 'timerStart', id: 'tm1' })
    expect(parseOverlayCommand({ type: 'timerStart', id: '../etc' })).toBeNull()
    expect(parseOverlayCommand({ type: 'showMessage', message: message() })).not.toBeNull()
    expect(parseOverlayCommand({ type: 'showMessage', message: { ...message(), opacity: 400 } })).toBeNull()
    expect(parseOverlayCommand({ type: 'hideAll' })).toEqual({ type: 'hideAll' })
    expect(parseOverlayCommand({ type: 'launch' })).toBeNull()
    expect(parseStageFeed(EMPTY_FEED)).not.toBeNull()
    expect(parseStageFeed({ ...EMPTY_FEED, current: 'x'.repeat(7000) })).toBeNull()
    expect(parseStageFeed({ ...EMPTY_FEED, black: 'yes' })).toBeNull()
  })
})

const slide = (id: string, text: string, group: string, label: string): Slide => ({ id, text, background: '#000000', group, label })
const list: Slide[] = [
  slide('a1', 'Verse one', 'Song A', 'Verse 1'), slide('a2', 'Chorus', 'Song A', 'Chorus'), slide('a3', 'Verse two', 'Song A', 'Verse 2'),
  slide('b1', 'Other song verse', 'Song B', 'Verse 1'), slide('c1', 'Prayer', 'Prayer', 'Prayer')
]
const goLive = (id: string) => reduceLive(initialLive, { type: 'goLive', slide: list.find((s) => s.id === id)! })

describe('stage feed', () => {
  it('shows the live slide, the next slide, and the next item', () => {
    const f = buildStageFeed(goLive('a1'), list)
    expect(f).toMatchObject({ hasLive: true, title: 'Song A', section: 'Verse 1', current: 'Verse one', next: 'Chorus', nextSection: 'Chorus', nextItem: 'Song B', position: '1 / 3' })
  })
  it('at the last slide of an item, the next slide is blank and the next item is named', () => {
    const f = buildStageFeed(goLive('a3'), list)
    expect(f).toMatchObject({ next: '', nextItem: 'Song B', position: '3 / 3' })
  })
  it('at the very end there is nothing next', () => {
    expect(buildStageFeed(goLive('c1'), list)).toMatchObject({ next: '', nextItem: '', position: '1 / 1' })
  })
  it('nothing live gives an empty feed that still reports black', () => {
    expect(buildStageFeed(initialLive, list)).toEqual(EMPTY_FEED)
    expect(buildStageFeed(reduceLive(initialLive, { type: 'black' }), list).black).toBe(true)
  })
  it('keeps lyrics on the stage when the audience text is cleared, and reports the status', () => {
    const s = reduceLive(goLive('a2'), { type: 'clearText' })
    const f = buildStageFeed(s, list)
    expect([f.current, f.textCleared]).toEqual(['Chorus', true])
    expect(statusText(f)).toBe('TEXT CLEARED')
    expect(statusText(buildStageFeed(reduceLive(s, { type: 'black' }), list))).toBe('BLACK SCREEN')
    expect(statusText(buildStageFeed(reduceLive(goLive('a1'), { type: 'freeze' }), list))).toBe('FROZEN')
  })
  it('copes with a live slide that is not in the list (the list changed)', () => {
    const f = buildStageFeed(goLive('a1'), [])
    expect([f.current, f.next, f.nextItem, f.position]).toEqual(['Verse one', '', '', ''])
  })
})

describe('presenter notes on the stage', () => {
  const noted: Slide[] = [{ ...slide('n1', 'Welcome', 'Talk', 'Intro'), notes: 'Smile. Ask who is new.' }, slide('n2', 'Point one', 'Talk', 'One')]
  const live = (id: string) => reduceLive(initialLive, { type: 'goLive', slide: noted.find((s) => s.id === id)! })

  it('takes the live slide\'s notes from the list, and never keeps them in the live state', () => {
    const s = live('n1')
    expect(s.current).not.toHaveProperty('notes') // the audience side never holds them
    expect(buildStageFeed(s, noted).notes).toBe('Smile. Ask who is new.')
    expect(buildStageFeed(live('n2'), noted).notes).toBe('')
  })
  it('has no notes when the live slide is not in the list, or nothing is live', () => {
    expect(buildStageFeed(live('n1'), []).notes).toBe('')
    expect(buildStageFeed(initialLive, noted).notes).toBe('')
  })
  it('accepts a feed with or without notes, and refuses notes that are too long', () => {
    expect(parseStageFeed({ ...EMPTY_FEED, notes: 'ok' })).not.toBeNull()
    const { notes: _n, ...old } = EMPTY_FEED
    expect(parseStageFeed(old)).not.toBeNull()
    expect(parseStageFeed({ ...EMPTY_FEED, notes: 'x'.repeat(2001) })).toBeNull()
    expect(parseStageFeed({ ...EMPTY_FEED, notes: 5 })).toBeNull()
  })
  it('a layout may contain a notes box, and a slide may carry notes into a live command', () => {
    const custom = { ...BUILTIN_LAYOUTS[0], id: 'mine', name: 'Mine' }
    expect(validateSetting('stageLayouts', [custom]).ok).toBe(true)
    expect(BUILTIN_LAYOUTS.some((l) => l.elements.some((e) => e.kind === 'notes'))).toBe(true)
    expect(parseCommand({ type: 'goLive', slide: noted[0] })).not.toBeNull()
    expect(parseCommand({ type: 'goLive', slide: { ...noted[0], notes: 'x'.repeat(2001) } })).toBeNull()
  })
})

describe('chords on the stage display', () => {
  const sung: Slide[] = [{ ...slide('c1', 'Amazing grace', 'Song', 'Verse'), chords: 'G       C\nAmazing grace' }, slide('c2', 'Plain words', 'Song', 'Chorus')]
  const live = (id: string) => reduceLive(initialLive, { type: 'goLive', slide: sung.find((s) => s.id === id)! })

  it('takes the live slide\'s chords from the list, and never keeps them in the live state', () => {
    const s = live('c1')
    expect(s.current).not.toHaveProperty('chords')
    expect(buildStageFeed(s, sung).chords).toBe('G       C\nAmazing grace')
    expect(buildStageFeed(live('c2'), sung).chords).toBe('')
    expect(buildStageFeed(initialLive, sung)).toEqual(EMPTY_FEED)
  })
  it('accepts a feed with or without chords, and refuses bad ones', () => {
    expect(parseStageFeed({ ...EMPTY_FEED, chords: 'G\nwords' })).not.toBeNull()
    const { chords: _c, ...old } = EMPTY_FEED
    expect(parseStageFeed(old)).not.toBeNull()
    expect(parseStageFeed({ ...EMPTY_FEED, chords: 'x'.repeat(8001) })).toBeNull()
    expect(parseStageFeed({ ...EMPTY_FEED, chords: 3 })).toBeNull()
  })
  it('has a built-in layout with a chords box, and a slide may carry chords into a live command', () => {
    expect(BUILTIN_LAYOUTS.find((l) => l.id === 'builtin:chords')?.elements.some((e) => e.kind === 'chords')).toBe(true)
    expect(parseCommand({ type: 'goLive', slide: sung[0] })).not.toBeNull()
    expect(parseCommand({ type: 'goLive', slide: { ...sung[0], chords: 'x'.repeat(8001) } })).toBeNull()
  })
})

describe('live zoom on the stage', () => {
  const s1: Slide = slide('z1', 'Verse words', 'Song', 'Verse')
  const live = reduceLive(initialLive, { type: 'goLive', slide: s1 })
  const zoomed = reduceLive(live, { type: 'zoom', scale: 2, x: 30, y: 70 })

  it('puts the zoom in the feed only while zoomed, and nothing when not live', () => {
    expect(buildStageFeed(live, [s1])).not.toHaveProperty('zoom')
    expect(buildStageFeed(zoomed, [s1]).zoom).toEqual({ scale: 2, x: 30, y: 70 })
    expect(buildStageFeed(initialLive, [s1])).toEqual(EMPTY_FEED)
  })
  it('a new slide resets the zoom on the stage too', () => {
    expect(buildStageFeed(reduceLive(zoomed, { type: 'goLive', slide: slide('z2', 'Next', 'Song', 'Chorus') }), [s1]).zoom).toBeUndefined()
  })
  it('accepts a good zoom in a feed and refuses a bad one', () => {
    expect(parseStageFeed({ ...EMPTY_FEED, zoom: { scale: 2, x: 30, y: 70 } })).not.toBeNull()
    expect(parseStageFeed({ ...EMPTY_FEED, zoom: { scale: 9, x: 30, y: 70 } })).toBeNull()
    expect(parseStageFeed({ ...EMPTY_FEED, zoom: { scale: 2, x: -1, y: 70 } })).toBeNull()
    expect(parseStageFeed({ ...EMPTY_FEED, zoom: 'big' })).toBeNull()
    expect(parseStageFeed({ ...EMPTY_FEED, zoom: null })).toBeNull()
  })
})

describe('stage layouts', () => {
  it('built-in layouts are valid, inside the screen, and have unique ids', () => {
    const ids = BUILTIN_LAYOUTS.map((l) => l.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const l of BUILTIN_LAYOUTS) {
      expect(l.id.startsWith('builtin:')).toBe(true)
      expect(new Set(l.elements.map((e) => e.id)).size).toBe(l.elements.length)
      for (const e of l.elements) { expect(e.x + e.w).toBeLessThanOrEqual(100.0001); expect(e.y + e.h).toBeLessThanOrEqual(100.0001) }
      expect(l.elements.some((e) => e.kind === 'current' || e.kind === 'chords')).toBe(true) // a chords box shows the plain words for a slide without chords
      expect(l.elements.some((e) => e.kind === 'message')).toBe(true)
    }
  })
  it('finds a layout by id and falls back to the default', () => {
    expect(layoutById([], DEFAULT_STAGE_LAYOUT_ID).id).toBe(DEFAULT_STAGE_LAYOUT_ID)
    expect(layoutById([], 'gone').id).toBe(BUILTIN_LAYOUTS[0].id)
    const mine = { ...BUILTIN_LAYOUTS[1], id: 'mine', name: 'Mine' }
    expect(layoutById([mine], 'mine').name).toBe('Mine')
    expect(allLayouts([mine])).toHaveLength(BUILTIN_LAYOUTS.length + 1)
  })
})

describe('stage display placement', () => {
  const d = (...ids: number[]) => ids.map((id) => ({ id }))
  it('uses a window when there is no spare display', () => {
    expect(chooseStageTarget(d(1), 1, null, null, false)).toEqual({ displayId: 1, fullscreen: false, warning: null })
    expect(chooseStageTarget(d(1, 2), 1, 2, null, false).fullscreen).toBe(false) // display 2 belongs to the audience
  })
  it('takes the first free display, never the audience’s or the main one', () => {
    expect(chooseStageTarget(d(1, 2, 3), 1, 2, null, false)).toEqual({ displayId: 3, fullscreen: true, warning: null })
    expect(chooseStageTarget(d(1, 2), 1, null, null, false)).toEqual({ displayId: 2, fullscreen: true, warning: null })
  })
  it('honours a chosen display and warns about unusable choices', () => {
    expect(chooseStageTarget(d(1, 2, 3), 1, 2, 3, false)).toEqual({ displayId: 3, fullscreen: true, warning: null })
    expect(chooseStageTarget(d(1, 2, 3), 1, 2, 2, false).warning).toContain('same screen as the audience')
    expect(chooseStageTarget(d(1, 2), 1, 2, 9, false).warning).toContain('not connected')
    expect(chooseStageTarget(d(1, 2, 3), 1, 2, 1, false)).toEqual({ displayId: 1, fullscreen: false, warning: null })
  })
  it('returns to full screen when a missing display comes back, and respects "full screen off"', () => {
    expect(chooseStageTarget(d(1), 1, null, 3, false).fullscreen).toBe(false)
    expect(chooseStageTarget(d(1, 3), 1, null, 3, false)).toEqual({ displayId: 3, fullscreen: true, warning: null })
    expect(chooseStageTarget(d(1, 3), 1, null, 3, true).fullscreen).toBe(false)
  })
})
