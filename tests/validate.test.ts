import { describe, expect, it } from 'vitest'
import { parseCommand, validateSetting } from '@shared/validate'

describe('IPC validation', () => {
  it('accepts well-formed commands', () => {
    expect(parseCommand({ type: 'black' })).toEqual({ type: 'black' })
    expect(parseCommand({ type: 'goLive', slide: { id: 'x', text: 'hi', background: '#000000' } })).not.toBeNull()
  })
  it('rejects malformed commands', () => {
    expect(parseCommand(null)).toBeNull()
    expect(parseCommand({ type: 'rm -rf' })).toBeNull()
    expect(parseCommand({ type: 'goLive', slide: { id: 'x', text: 'hi', background: 'red' } })).toBeNull()
    expect(parseCommand({ type: 'goLive', slide: { id: 'x', text: 'a'.repeat(5001), background: '#000000' } })).toBeNull()
  })
  it('validates settings', () => {
    expect(validateSetting('churchName', '').ok).toBe(false)
    expect(validateSetting('churchName', 'Grace Chapel').ok).toBe(true)
    expect(validateSetting('transitionMs', -1).ok).toBe(false)
    expect(validateSetting('outputWidth', 1920).ok).toBe(true)
    expect(validateSetting('audienceDisplayId', null).ok).toBe(true)
    expect(validateSetting('nope', 1).ok).toBe(false)
  })
})

describe('appearance settings', () => {
  it('accepts a sensible scale and a hex accent, rejects the rest', async () => {
    const { validateSetting } = await import('../src/shared/validate')
    expect(validateSetting('uiScale', 120).ok).toBe(true)
    expect(validateSetting('uiScale', 30).ok).toBe(false)
    expect(validateSetting('accentColor', '#ff8800').ok).toBe(true)
    expect(validateSetting('accentColor', 'orange').ok).toBe(false)
  })
})
