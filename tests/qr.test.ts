import { describe, expect, it } from 'vitest'
import { MAX_VERSION, capacityBytes, encodeQr, qrSvgPath } from '../src/shared/qr'

// Whether a code can really be scanned is checked by tools/verify-qr.py with OpenCV's decoder (all versions, boundary lengths, non-ASCII text).
describe('QR encoder', () => {
  it('picks the smallest version that fits, at the published capacities', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(capacityBytes)).toEqual([14, 26, 42, 62, 84, 106, 122, 152, 180, 213])
    expect(encodeQr('x'.repeat(14)).version).toBe(1)
    expect(encodeQr('x'.repeat(15)).version).toBe(2)
    expect(encodeQr('x'.repeat(213)).version).toBe(10)
    expect(encodeQr('http://192.168.100.200:8686/').version).toBeLessThanOrEqual(3)
  })
  it('refuses text that is too long, in plain words', () => {
    expect(() => encodeQr('x'.repeat(214))).toThrow(/too long/)
    expect(MAX_VERSION).toBe(10)
  })
  it('is a square of the right size with the three finder squares and the dark module', () => {
    const q = encodeQr('hello')
    expect(q.size).toBe(21)
    expect(q.modules).toHaveLength(21)
    for (const [r0, c0] of [[0, 0], [0, 14], [14, 0]]) {
      for (let i = 0; i < 7; i++) { expect(q.modules[r0][c0 + i]).toBe(true); expect(q.modules[r0 + 6][c0 + i]).toBe(true); expect(q.modules[r0 + i][c0]).toBe(true); expect(q.modules[r0 + i][c0 + 6]).toBe(true) }
      expect(q.modules[r0 + 3][c0 + 3]).toBe(true) // centre of the finder
      expect(q.modules[r0 + 1][c0 + 1]).toBe(false) // its light ring
    }
    expect(q.modules[q.size - 8][8]).toBe(true) // the always-dark module
    expect(q.modules[6][8]).toBe(true); expect(q.modules[6][9]).toBe(false) // timing pattern alternates
  })
  it('is deterministic, and different text gives a different picture', () => {
    const a = JSON.stringify(encodeQr('http://10.0.0.5:8686/').modules)
    expect(JSON.stringify(encodeQr('http://10.0.0.5:8686/').modules)).toBe(a)
    expect(JSON.stringify(encodeQr('http://10.0.0.6:8686/').modules)).not.toBe(a)
  })
  it('handles non-ASCII text as UTF-8 bytes', () => {
    expect(encodeQr('Café ☕').version).toBe(1)
    expect(() => encodeQr('é'.repeat(107))).toThrow(/too long/) // 214 bytes
  })
  it('the SVG path has one square per dark module and shifts by the border', () => {
    const q = encodeQr('a')
    const dark = q.modules.flat().filter(Boolean).length
    const path = qrSvgPath(q, 4)
    expect(path.split('M').length - 1).toBe(dark)
    expect(path.startsWith('M4,4h1v1h-1z')).toBe(true) // top-left corner of the first finder
  })
})
