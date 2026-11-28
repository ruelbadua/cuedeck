import { describe, expect, it } from 'vitest'
import { chooseOutput2Target, DEFAULT_OUTPUT2, isOutput2Settings } from '../src/shared/output2'
import { DEFAULT_SETTINGS, validateSetting } from '../src/shared/validate'

const D = (...ids: number[]) => ids.map((id) => ({ id }))

describe('second audience screen placement', () => {
  it('automatically takes a display that is not the main, audience or stage one', () => {
    expect(chooseOutput2Target(D(1, 2, 3, 4), 1, 2, 3, null, false)).toEqual({ displayId: 4, fullscreen: true, warning: null })
    expect(chooseOutput2Target(D(1, 2, 3), 1, 2, null, null, false)).toEqual({ displayId: 3, fullscreen: true, warning: null })
  })
  it('falls back to a window on the main display, saying why, when nothing is free', () => {
    const r = chooseOutput2Target(D(1, 2, 3), 1, 2, 3, null, false)
    expect(r).toMatchObject({ displayId: 1, fullscreen: false })
    expect(r.warning).toMatch(/no free display/)
    expect(chooseOutput2Target(D(1), 1, null, null, null, false)).toEqual({ displayId: 1, fullscreen: false, warning: null })
  })
  it('honours a chosen display, but never covers the audience or stage screen', () => {
    expect(chooseOutput2Target(D(1, 2, 3), 1, 2, null, 3, false)).toEqual({ displayId: 3, fullscreen: true, warning: null })
    expect(chooseOutput2Target(D(1, 2, 3), 1, 2, null, 2, false).warning).toMatch(/same display as the audience/)
    expect(chooseOutput2Target(D(1, 2, 3), 1, 2, 3, 3, false).warning).toMatch(/same display as the stage/)
    expect(chooseOutput2Target(D(1, 2), 1, 2, null, 9, false).warning).toMatch(/not connected/)
    expect(chooseOutput2Target(D(1, 2, 3), 1, 2, null, 3, true)).toEqual({ displayId: 3, fullscreen: false, warning: null })
  })
  it('validates its settings', () => {
    expect(DEFAULT_SETTINGS.output2).toEqual(DEFAULT_OUTPUT2)
    expect(validateSetting('output2', { displayId: 5, look: 'words', wordsScale: 150 }).ok).toBe(true)
    expect(isOutput2Settings({ displayId: null, look: 'party', wordsScale: 100 })).toBe(false)
    expect(isOutput2Settings({ displayId: null, look: 'mirror', wordsScale: 500 })).toBe(false)
  })
})
