import { describe, expect, it } from 'vitest'
import { DEFAULT_TRANSITION_MS, durationFor, isTransitionDurations, transitionFollowUps } from '../src/shared/animation'
import { SettingsStore } from '../src/main/settings'
import { testDb } from './helpers'

describe('each transition has its own length', () => {
  it('brings back a transition’s length when it is chosen, and saves a new length for the chosen one', () => {
    expect(transitionFollowUps('transitionType', 'push', { transitionType: 'dissolve', transitionDurations: { push: 900 } })).toEqual({ transitionMs: 900 })
    expect(transitionFollowUps('transitionType', 'wipe', { transitionType: 'dissolve', transitionDurations: {} })).toEqual({ transitionMs: DEFAULT_TRANSITION_MS.wipe })
    expect(transitionFollowUps('transitionMs', 1200, { transitionType: 'fade', transitionDurations: { push: 900 } })).toEqual({ transitionDurations: { push: 900, fade: 1200 } })
    expect(transitionFollowUps('churchName', 'x', { transitionType: 'fade', transitionDurations: {} })).toEqual({})
    expect(durationFor('zoom', {})).toBe(450)
    expect(isTransitionDurations({ push: 600, cut: 0 })).toBe(true)
    expect(isTransitionDurations({ push: 6000 })).toBe(false)
    expect(isTransitionDurations({ sparkle: 300 })).toBe(false)
  })
  it('works through the settings store, the way the control bar, macros and looks use it', () => {
    const s = new SettingsStore(testDb())
    const seen: string[] = []
    s.onChange((k) => seen.push(k))
    s.set('transitionType', 'push')
    expect(s.get('transitionMs')).toBe(500)
    s.set('transitionMs', 1500) // the length for Push
    s.set('transitionType', 'dissolve')
    expect(s.get('transitionMs')).toBe(400)
    s.set('transitionType', 'push')
    expect(s.get('transitionMs')).toBe(1500)
    expect(s.get('transitionDurations')).toEqual({ push: 1500 })
    expect(seen).toContain('transitionMs')
  })
  it('keeps the length an operator had before this change', () => {
    const db = testDb()
    db.prepare("INSERT INTO settings(key, value, updated_at) VALUES ('transitionMs', '800', ''), ('transitionType', '\"fade\"', '')").run()
    const s = new SettingsStore(db)
    s.set('transitionType', 'push')
    s.set('transitionType', 'fade')
    expect(s.get('transitionMs')).toBe(800)
  })
})
