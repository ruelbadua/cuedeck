import { describe, expect, it } from 'vitest'
import { MAX_OUTLINE, isNetworkSettings, isOutputKey, parseOutline, parseRemoteCommand, DEFAULT_NETWORK } from '../src/shared/remote'

describe('remote commands', () => {
  it('accepts the fixed set, including picking a slide, and nothing else', () => {
    expect(parseRemoteCommand({ type: 'goto', slideId: '12:abc' })).toEqual({ type: 'goto', slideId: '12:abc' })
    expect(parseRemoteCommand({ type: 'record', op: 'start' })).toEqual({ type: 'record', op: 'start' })
    expect(parseRemoteCommand({ type: 'zoom', step: 'in' })).toEqual({ type: 'zoom', step: 'in' })
    expect(parseRemoteCommand({ type: 'zoom', step: 'left' })).toEqual({ type: 'zoom', step: 'left' })
    expect(parseRemoteCommand({ type: 'zoom', step: 'huge' })).toBeNull()
    expect(parseRemoteCommand({ type: 'zoom', scale: 4 })).toBeNull() // a phone asks for a step, never a number
    expect(parseRemoteCommand({ type: 'zoom', op: 'in' })).toEqual({ type: 'zoom', step: 'in' }) // older phone pages said `op`
    expect(parseRemoteCommand({ type: 'zoom', op: 'sideways' })).toBeNull()
    expect(parseRemoteCommand({ type: 'goto', slideId: '' })).toBeNull()
    expect(parseRemoteCommand({ type: 'goto', slideId: 'x'.repeat(141) })).toBeNull()
    expect(parseRemoteCommand({ type: 'goto', slideId: 5 })).toBeNull()
    expect(parseRemoteCommand({ type: 'record', op: 'pause' })).toBeNull()
    expect(parseRemoteCommand({ type: 'eval', code: 'x' })).toBeNull()
    expect(parseRemoteCommand(null)).toBeNull()
    expect(parseRemoteCommand('next')).toBeNull()
  })
})

describe('slide list from the operator', () => {
  it('keeps ids, trims and flattens text, and cuts very long lists instead of failing', () => {
    const out = parseOutline([{ id: 'a', label: ' Verse\n1 ', group: 'Song', text: 'Line one\n  line   two' }])
    expect(out).toEqual([{ id: 'a', label: 'Verse 1', group: 'Song', text: 'Line one line two' }])
    expect(parseOutline(Array.from({ length: MAX_OUTLINE + 50 }, (_, i) => ({ id: `s${i}`, text: 'x' })))).toHaveLength(MAX_OUTLINE)
    expect(parseOutline([{ id: 'a', text: 'y'.repeat(500) }])![0].text).toHaveLength(120)
  })
  it('refuses anything that is not a list of slides with ids', () => {
    expect(parseOutline('nope')).toBeNull()
    expect(parseOutline([{ text: 'no id' }])).toBeNull()
    expect(parseOutline([{ id: '' }])).toBeNull()
    expect(parseOutline([null])).toBeNull()
    expect(parseOutline([{ id: 'x'.repeat(200) }])).toBeNull()
    expect(parseOutline([])).toEqual([])
  })
})

describe('network settings', () => {
  it('validates ports, PINs and keys', () => {
    expect(isNetworkSettings({ ...DEFAULT_NETWORK, pin: '123456' })).toBe(true)
    expect(isNetworkSettings({ ...DEFAULT_NETWORK, port: 80 })).toBe(false)
    expect(isNetworkSettings({ ...DEFAULT_NETWORK, pin: '12' })).toBe(false)
    expect(isNetworkSettings({ ...DEFAULT_NETWORK, pin: 'abcd' })).toBe(false)
    expect(isOutputKey('a'.repeat(32))).toBe(true)
    expect(isOutputKey('A'.repeat(32))).toBe(false)
    expect(isOutputKey('short')).toBe(false)
    expect(isOutputKey('')).toBe(true)
  })
})

describe('camera from a phone', () => {
  it('accepts a known layout and target only', () => {
    expect(parseRemoteCommand({ type: 'camera', target: 'stream', layout: 'pip' })).toEqual({ type: 'camera', target: 'stream', layout: 'pip' })
    expect(parseRemoteCommand({ type: 'camera', target: 'stream', layout: 'zoom' })).toBeNull()
    expect(parseRemoteCommand({ type: 'camera', target: 'moon', layout: 'pip' })).toBeNull()
    expect(parseRemoteCommand({ type: 'camera', layout: 'pip' })).toBeNull()
  })
})
