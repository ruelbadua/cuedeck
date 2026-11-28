import { describe, expect, it } from 'vitest'
import { NO_PICKS, keepShown, pickAll, pickClick } from '../src/shared/multiSelect'
import { applyCue, cueLength, cueText, describeCue, isCountdownCue, DEFAULT_COUNTDOWN_CUE } from '../src/shared/countdownItem'
import { DEFAULT_UPDATES, describeUpdate, friendlyUpdateError, initialUpdateState, isUpdateSettings, parseRepo, plainNotes } from '../src/shared/updates'
import { ACTIONS } from '../src/shared/shortcuts'
import { DEFAULT_SETTINGS, parseItemPatch, parseNewItem, validateSetting } from '../src/shared/validate'
import { addItem, createPlaylist, getPlaylist, updateItem } from '../src/main/playlistRepo'
import { testDb } from './helpers'

describe('picking several files', () => {
  const order = [5, 3, 9, 1, 7]
  it('click, Ctrl+click, Shift+click and tick boxes', () => {
    let p = pickClick(NO_PICKS, 3, order, {})
    expect(p).toEqual({ ids: [3], anchor: 3 })
    p = pickClick(p, 7, order, { ctrl: true })
    expect(p.ids).toEqual([3, 7])
    p = pickClick(p, 3, order, { ctrl: true })
    expect(p.ids).toEqual([7])
    // Shift picks the run on screen from the last one clicked.
    p = pickClick({ ids: [9], anchor: 9 }, 7, order, { shift: true })
    expect(p.ids).toEqual([9, 1, 7])
    p = pickClick({ ids: [9], anchor: 9 }, 5, order, { shift: true })
    expect(p.ids).toEqual([5, 3, 9])
    // Ctrl+Shift adds the run to what is picked.
    expect(pickClick({ ids: [7], anchor: 3 }, 9, order, { shift: true, ctrl: true }).ids).toEqual([7, 3, 9])
    expect(pickClick({ ids: [3], anchor: 3 }, 1, order, { toggle: true }).ids).toEqual([3, 1])
  })
  it('select all, select none, and what is no longer shown', () => {
    expect(pickAll(NO_PICKS, order).ids).toEqual(order)
    expect(pickAll({ ids: [...order], anchor: null }, order)).toEqual(NO_PICKS)
    const p = { ids: [3, 9, 4], anchor: 4 }
    expect(keepShown(p, order)).toEqual({ ids: [3, 9], anchor: null })
    const same = { ids: [3], anchor: 3 }
    expect(keepShown(same, order)).toBe(same)
  })
})

describe('countdown items', () => {
  it('checks and describes the timing', () => {
    expect(isCountdownCue(DEFAULT_COUNTDOWN_CUE)).toBe(true)
    expect(isCountdownCue({ ...DEFAULT_COUNTDOWN_CUE, durationSec: 0 })).toBe(false)
    expect(isCountdownCue({ ...DEFAULT_COUNTDOWN_CUE, toTime: '25:00' })).toBe(false)
    expect(isCountdownCue({ ...DEFAULT_COUNTDOWN_CUE, caption: 'x'.repeat(121) })).toBe(false)
    expect(cueLength(300)).toBe('5:00')
    expect(cueLength(3725)).toBe('1:02:05')
    expect(describeCue({ ...DEFAULT_COUNTDOWN_CUE, mode: 'toTime', toTime: '10:30' })).toBe('Countdown to 10:30')
    expect(cueText({ ...DEFAULT_COUNTDOWN_CUE, durationSec: 600 }, 'Starting soon')).toBe('Starting soon\n10:00')
  })
  it('puts the item timing into the countdown screen and keeps its look', () => {
    const screen = { ...DEFAULT_SETTINGS.countdown, color: '#ff0000' }
    const out = applyCue(screen, { mode: 'duration', durationSec: 120, toTime: '09:00', caption: 'Welcome' })
    expect(out).toMatchObject({ mode: 'duration', durationSec: 120, caption: 'Welcome', color: '#ff0000' })
    expect(applyCue(screen, { ...DEFAULT_COUNTDOWN_CUE, caption: '  ' }).caption).toBe(screen.caption)
  })
  it('is saved in the service and stays a countdown when edited', () => {
    const db = testDb()
    const pl = createPlaylist(db, { name: 'Sunday', eventName: '', serviceDate: null, isTemplate: false })
    const cue = { mode: 'duration' as const, durationSec: 300, toTime: '10:00', caption: 'We begin in' }
    const parsed = parseNewItem({ type: 'slide', title: 'Countdown', text: 'We begin in\n5:00', background: '#101820', countdown: cue })
    expect(parsed.ok).toBe(true)
    expect(parseNewItem({ type: 'slide', title: 'Countdown', text: '', background: '#101820', countdown: { ...cue, durationSec: -1 } }).ok).toBe(false)
    if (!parsed.ok) return
    let p = addItem(db, pl.id, parsed.value)
    const item = p.items[0]
    expect(item.subtitle).toBe('Countdown · 5:00')
    expect(item.slides[0].countdown).toEqual(cue)
    // A title or colour change from the slide editor keeps the countdown.
    const patch = parseItemPatch({ slide: { title: 'Pre-service', text: 'x', background: '#000000' } })
    expect(patch.ok).toBe(true)
    if (patch.ok) p = updateItem(db, pl.id, item.id, patch.value)
    expect(getPlaylist(db, pl.id)!.items[0].custom).toMatchObject({ title: 'Pre-service', countdown: cue })
    // Ordinary text slides are unchanged.
    p = addItem(db, pl.id, { type: 'slide', title: 'Welcome', text: 'Hi', background: '#112233' })
    expect(p.items[1].subtitle).toBe('Text slide')
    expect(p.items[1].slides[0].countdown).toBeUndefined()
  })
})

describe('back to the service', () => {
  it('has its own key that does not clash with another', () => {
    const r = ACTIONS.find((a) => a.id === 'returnToFlow')
    expect(r?.defaults).toEqual(['R'])
    const all = ACTIONS.flatMap((a) => a.defaults)
    expect(all.filter((k) => k === 'R')).toHaveLength(1)
  })
})

describe('updates from GitHub Releases', () => {
  it('reads the repository however it is written', () => {
    expect(parseRepo('my-church/shepherd')).toBe('my-church/shepherd')
    expect(parseRepo('https://github.com/my-church/shepherd/releases')).toBe('my-church/shepherd')
    expect(parseRepo('github.com/my-church/shepherd.git')).toBe('my-church/shepherd')
    expect(parseRepo('  ')).toBe('')
    expect(parseRepo('shepherd')).toBeNull()
    expect(parseRepo('a/b/c')).toBeNull()
    expect(parseRepo('../etc')).toBeNull()
    expect(parseRepo('owner/.hidden')).toBeNull()
  })
  it('validates the settings', () => {
    expect(DEFAULT_SETTINGS.updates).toEqual(DEFAULT_UPDATES)
    expect(isUpdateSettings({ auto: true, repo: 'a/b', prerelease: false })).toBe(true)
    expect(isUpdateSettings({ auto: true, repo: 'https://github.com/a/b', prerelease: false })).toBe(false) // stored as owner/name
    expect(validateSetting('updates', { auto: 'yes', repo: '', prerelease: false }).ok).toBe(false)
  })
  it('tells the operator what is happening in plain words', () => {
    const s = initialUpdateState('0.1.0')
    expect(describeUpdate({ ...s, status: 'none' })).toContain('0.1.0')
    expect(describeUpdate({ ...s, status: 'downloading', version: '0.2.0', percent: 42.4 })).toBe('Downloading version 0.2.0… 42%')
    expect(describeUpdate({ ...s, status: 'ready', version: '0.2.0' })).toContain('installs when you close')
    expect(friendlyUpdateError(new Error('HttpError: 404 Not Found'))).toContain('no release')
    expect(friendlyUpdateError(new Error('net::ERR_INTERNET_DISCONNECTED'))).toBe('no internet connection.')
    expect(plainNotes('<h2>New</h2><ul><li>Countdown items</li><li>Back &amp; forth</li></ul>')).toBe('New\n• Countdown items\n• Back & forth')
    expect(plainNotes([{ version: '1', note: '<p>A</p>' }, { version: '2', note: 'B' }])).toBe('A\n\nB')
    expect(plainNotes('')).toBeNull()
  })
})
