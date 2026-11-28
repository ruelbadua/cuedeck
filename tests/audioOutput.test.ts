import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, validateSetting } from '../src/shared/validate'

describe('sound outputs', () => {
  it('defaults to the computer’s output and validates choices', () => {
    expect(DEFAULT_SETTINGS.audioOutput).toEqual({ media: '', mediaLabel: '', music: '', musicLabel: '' })
    expect(validateSetting('audioOutput', { media: 'abc123', mediaLabel: 'USB Audio', music: '', musicLabel: '' }).ok).toBe(true)
    expect(validateSetting('audioOutput', { media: 'a\u0000', mediaLabel: '', music: '', musicLabel: '' }).ok).toBe(false)
    expect(validateSetting('audioOutput', { media: '' }).ok).toBe(false)
  })
})
