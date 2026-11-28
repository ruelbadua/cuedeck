import { describe, expect, it } from 'vitest'
import { LiveEngine } from '../src/main/liveEngine'
import { chooseAudienceTarget } from '../src/shared/audienceTarget'
import { computeView, initialLive, reduceLive } from '../src/shared/liveReducer'
import { ACTIONS, buildLookup, eventToCombo, findConflicts, normalizeCombo, resolveBindings, validateShortcutOverrides } from '../src/shared/shortcuts'
import { parseCommand, validateSetting } from '../src/shared/validate'
import type { Slide } from '../src/shared/types'

const a: Slide = { id: 'a', text: 'A', background: '#112233' }
const b: Slide = { id: 'b', text: 'B', background: '#445566' }
const ev = (key: string, m: Partial<{ ctrlKey: boolean; altKey: boolean; shiftKey: boolean; metaKey: boolean }> = {}) =>
  ({ key, ctrlKey: false, altKey: false, shiftKey: false, ...m })

describe('transitions and test pattern state', () => {
  it('remembers when the last change was an instant cut', () => {
    let s = reduceLive(initialLive, { type: 'goLive', slide: a, cut: true })
    expect(s.cut).toBe(true)
    s = reduceLive(s, { type: 'goLive', slide: b })
    expect(s.cut).toBe(false)
    s = reduceLive(reduceLive(initialLive, { type: 'goLive', slide: a, cut: true }), { type: 'black' })
    expect(s.cut).toBe(false)
  })
  it('toggles the test pattern; Go Live and Clear all remove it; black still covers it', () => {
    let s = reduceLive(initialLive, { type: 'testPattern' })
    expect(computeView(s).test).toBe(true)
    s = reduceLive(s, { type: 'black' })
    expect(computeView(s)).toMatchObject({ test: true, black: true })
    expect(computeView(reduceLive(s, { type: 'goLive', slide: a })).test).toBe(false)
    expect(computeView(reduceLive(s, { type: 'clearAll' })).test).toBe(false)
    expect(computeView(reduceLive(s, { type: 'testPattern' })).test).toBe(false)
  })
  it('validates the new commands and the cut flag', () => {
    expect(parseCommand({ type: 'testPattern' })).toEqual({ type: 'testPattern' })
    expect(parseCommand({ type: 'goLive', slide: a, cut: true })).toEqual({ type: 'goLive', slide: a, cut: true })
    expect(parseCommand({ type: 'goLive', slide: a, cut: 'yes' })).toBeNull()
    expect(validateSetting('transitionType', 'fade').ok).toBe(true)
    expect(validateSetting('transitionType', 'spin').ok).toBe(false)
  })
})

describe('live engine', () => {
  it('increases the revision on each command and notifies every listener', () => {
    const e = new LiveEngine()
    const seen: number[] = []
    e.subscribe((s) => seen.push(s.revision))
    e.subscribe(() => undefined)
    e.dispatch({ type: 'goLive', slide: a })
    e.dispatch({ type: 'black' })
    e.dispatch({ type: 'black' })
    expect(seen).toEqual([1, 2, 3])
    expect(e.get().black).toBe(false)
  })
  it('the audience view never changes when nothing is dispatched', () => {
    const e = new LiveEngine()
    e.dispatch({ type: 'goLive', slide: a })
    const before = JSON.stringify(computeView(e.get()))
    // operator-side activity (selecting, editing) never reaches the engine
    expect(JSON.stringify(computeView(e.get()))).toBe(before)
  })
})

describe('audience display placement', () => {
  const one = [{ id: 1 }]
  const two = [{ id: 1 }, { id: 2 }]
  it('uses a window on a single display', () => {
    expect(chooseAudienceTarget(one, 1, null, false)).toEqual({ displayId: 1, fullscreen: false, warning: null })
  })
  it('automatically goes full screen on the first extra display', () => {
    expect(chooseAudienceTarget(two, 1, null, false)).toEqual({ displayId: 2, fullscreen: true, warning: null })
  })
  it('honours a chosen display, and the main display is never covered', () => {
    expect(chooseAudienceTarget([{ id: 1 }, { id: 2 }, { id: 3 }], 1, 3, false).displayId).toBe(3)
    expect(chooseAudienceTarget(two, 1, 1, false)).toEqual({ displayId: 1, fullscreen: false, warning: null })
  })
  it('falls back to a window with a warning when the chosen display is unplugged, and returns when it is back', () => {
    const lost = chooseAudienceTarget(one, 1, 2, false)
    expect(lost.fullscreen).toBe(false)
    expect(lost.warning).not.toBeNull()
    expect(chooseAudienceTarget(two, 1, 2, false)).toEqual({ displayId: 2, fullscreen: true, warning: null })
  })
  it('respects "full screen off" on an extra display', () => {
    expect(chooseAudienceTarget(two, 1, 2, true)).toEqual({ displayId: 2, fullscreen: false, warning: null })
  })
})

describe('keyboard shortcuts', () => {
  it('canonicalizes key events', () => {
    expect(eventToCombo(ev(' '))).toBe('Space')
    expect(eventToCombo(ev('b'))).toBe('B')
    expect(eventToCombo(ev('z', { ctrlKey: true, shiftKey: true }))).toBe('Ctrl+Shift+Z')
    expect(eventToCombo(ev('Enter', { shiftKey: true }))).toBe('Shift+Enter')
    expect(eventToCombo(ev('s', { metaKey: true }))).toBe('Ctrl+S')
    expect(eventToCombo(ev('Control', { ctrlKey: true }))).toBeNull()
    expect(eventToCombo(ev('!'))).toBeNull()
    expect(normalizeCombo('Shift+Ctrl+A')).toBe('Ctrl+Shift+A')
    expect(validateShortcutOverrides({ black: ['Shift+Ctrl+A'] }).ok).toBe(false) // stored bindings must be canonical
    expect(normalizeCombo('Ctrl+Shift+A')).toBe('Ctrl+Shift+A')
  })
  it('the defaults have no conflicts and map keys to actions', () => {
    const b = resolveBindings({})
    expect(findConflicts(b)).toEqual([])
    const m = buildLookup(b)
    expect(m.get('Space')).toBe('next')
    expect(m.get('ArrowRight')).toBe('next')
    expect(m.get('B')).toBe('black')
    expect(m.get('Shift+Enter')).toBe('goLiveCut')
    expect(ACTIONS.length).toBeGreaterThan(10)
  })
  it('accepts a valid remap and rejects conflicts', () => {
    expect(validateShortcutOverrides({ black: ['Ctrl+B'] }).ok).toBe(true)
    const c = validateShortcutOverrides({ black: ['C'] })
    expect(c.ok).toBe(false)
    expect(!c.ok && c.error).toContain('already used')
    expect(validateShortcutOverrides({ clearText: ['B'] }).ok).toBe(false) // B still belongs to Black
    expect(validateShortcutOverrides({ clearText: ['B'], black: ['Ctrl+B'] }).ok).toBe(true) // swapping is fine
  })
  it('keeps reserved keys and protects dangerous actions', () => {
    expect(validateShortcutOverrides({ black: ['Escape'] }).ok).toBe(false)
    expect(validateShortcutOverrides({ clearAll: ['X'] }).ok).toBe(false)
    expect(validateShortcutOverrides({ clearAll: ['Ctrl+Shift+X'] }).ok).toBe(true)
    expect(validateShortcutOverrides({ nope: ['A'] }).ok).toBe(false)
    expect(validateShortcutOverrides({ black: ['b'] }).ok).toBe(false)
    expect(validateShortcutOverrides({ black: ['A', 'A'] }).ok).toBe(false)
    expect(validateSetting('shortcuts', { freeze: ['Ctrl+Alt+F'] }).ok).toBe(true)
  })
})
