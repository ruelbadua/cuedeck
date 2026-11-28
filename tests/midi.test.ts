import { describe, expect, it } from 'vitest'
import { DEFAULT_MIDI, describeTrigger, isMidiSettings, MidiEdge, parseMidi, triggersFor, type MidiTrigger } from '../src/shared/midi'
import { allowPermission } from '../src/main/permissions'
import { DEFAULT_SETTINGS, validateSetting } from '../src/shared/validate'

const t = (p: Partial<MidiTrigger>): MidiTrigger => ({ id: 'a', input: '', kind: 'note', channel: 0, number: 60, action: { type: 'next' }, ...p })

describe('MIDI messages', () => {
  it('reads note on, control change and program change, and ignores the rest', () => {
    expect(parseMidi([0x90, 60, 100])).toEqual({ kind: 'note', channel: 1, number: 60, value: 100 })
    expect(parseMidi([0x99, 36, 1])).toEqual({ kind: 'note', channel: 10, number: 36, value: 1 })
    expect(parseMidi([0x90, 60, 0])).toBeNull() // note on with velocity 0 is a note off
    expect(parseMidi([0x80, 60, 64])).toBeNull()
    expect(parseMidi([0xb2, 20, 127])).toEqual({ kind: 'cc', channel: 3, number: 20, value: 127 })
    expect(parseMidi([0xc0, 4])).toEqual({ kind: 'program', channel: 1, number: 4, value: 127 })
    expect(parseMidi([0xf8])).toBeNull() // clock
    expect(parseMidi([0xf0, 1, 2, 0xf7])).toBeNull() // sysex
    expect(parseMidi([])).toBeNull()
  })
  it('fires a controller once when it crosses half way', () => {
    const e = new MidiEdge()
    const cc = (v: number) => e.press('pad', { kind: 'cc', channel: 1, number: 20, value: v })
    expect([cc(10), cc(70), cc(127), cc(0), cc(127)]).toEqual([false, true, false, false, true])
    expect(e.press('pad', { kind: 'note', channel: 1, number: 60, value: 90 })).toBe(true)
  })
  it('matches triggers by kind, number, channel and device', () => {
    const list = [t({ id: '1' }), t({ id: '2', channel: 2 }), t({ id: '3', input: 'APC mini' }), t({ id: '4', kind: 'cc' })]
    const ids = (input: string, channel: number) => triggersFor(list, input, { kind: 'note', channel, number: 60, value: 1 }).map((x) => x.id)
    expect(ids('APC mini', 1)).toEqual(['1', '3'])
    expect(ids('Keyboard', 2)).toEqual(['1', '2'])
  })
  it('describes triggers the way musicians read them', () => {
    expect(describeTrigger(t({ number: 60, channel: 1 }))).toBe('Note C3 (60) · ch 1')
    expect(describeTrigger(t({ kind: 'cc', number: 20, input: 'APC' }))).toBe('CC 20 · any channel · APC')
    expect(describeTrigger(t({ kind: 'program', number: 0, channel: 10 }))).toBe('Program 1 · ch 10')
  })
})

describe('MIDI settings and permissions', () => {
  it('validates triggers and allows only the fixed list of actions', () => {
    expect(DEFAULT_SETTINGS.midi).toEqual(DEFAULT_MIDI)
    expect(validateSetting('midi', { enabled: true, triggers: [t({}), t({ id: 'b', action: { type: 'macro', macroId: 'm1' } })] }).ok).toBe(true)
    expect(isMidiSettings({ enabled: true, triggers: [t({}), t({})] })).toBe(false) // duplicate ids
    expect(isMidiSettings({ enabled: true, triggers: [t({ number: 128 })] })).toBe(false)
    expect(isMidiSettings({ enabled: true, triggers: [t({ action: { type: 'deleteSong' } as never })] })).toBe(false)
    expect(isMidiSettings({ enabled: true, triggers: [t({ action: { type: 'next', extra: 1 } as never })] })).toBe(false)
  })
  it('lets CueDeck use MIDI but never system-exclusive messages', () => {
    const trust = { devOrigin: null, serverPort: null }
    expect(allowPermission({ permission: 'midi', url: 'file:///app/index.html' }, trust)).toBe(true)
    expect(allowPermission({ permission: 'midiSysex', url: 'file:///app/index.html' }, trust)).toBe(false)
    expect(allowPermission({ permission: 'midi', url: 'https://example.com' }, trust)).toBe(false)
  })
})
