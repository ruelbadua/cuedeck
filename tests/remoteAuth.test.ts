import { describe, expect, it } from 'vitest'
import { RemoteAuth, safeEqual } from '../src/main/remoteAuth'

const make = (o = {}) => { let t = 1_000_000; const a = new RemoteAuth({ now: () => t, ...o }); return { a, advance: (ms: number) => { t += ms } } }

describe('remote login', () => {
  it('a correct PIN returns a token that checks out; a wrong one does not', () => {
    const { a } = make()
    const r = a.login('1.2.3.4', '4821', '4821')
    expect(r.ok).toBe(true)
    if (r.ok) { expect(r.token).toMatch(/^[0-9a-f]{48}$/); expect(a.check(r.token)).toBe(true) }
    expect(a.login('1.2.3.4', '0000', '4821')).toMatchObject({ ok: false, reason: 'wrong' })
    expect(a.check('nope')).toBe(false)
    expect(a.check(null)).toBe(false)
  })
  it('no PIN set means nobody gets in, even with an empty guess', () => {
    const { a } = make()
    expect(a.login('x', '', '').ok).toBe(false)
  })
  it('locks a device after repeated wrong PINs, even if the next guess is right, then lets it back in', () => {
    const { a, advance } = make()
    for (let i = 0; i < 4; i++) expect(a.login('phone', '1111', '4821')).toMatchObject({ reason: 'wrong' })
    expect(a.login('phone', '1111', '4821')).toMatchObject({ reason: 'locked', retryAfterMs: 60_000 })
    expect(a.login('phone', '4821', '4821')).toMatchObject({ ok: false, reason: 'locked' })
    expect(a.login('other', '4821', '4821').ok).toBe(true) // another device is unaffected
    advance(60_001)
    expect(a.login('phone', '4821', '4821').ok).toBe(true)
  })
  it('after a lockout expires the device gets a fresh set of attempts', () => {
    const { a, advance } = make()
    for (let i = 0; i < 5; i++) a.login('p', 'x', '4821')
    advance(61_000)
    for (let i = 0; i < 4; i++) expect(a.login('p', 'x', '4821').ok).toBe(false)
    expect(a.login('p', '4821', '4821').ok).toBe(true) // 5th attempt would have locked; correct PIN still works
  })
  it('many devices guessing triggers a global lockout', () => {
    const { a, advance } = make({ globalFailures: 6, perClientFailures: 100 })
    for (let i = 0; i < 6; i++) a.login(`ip${i}`, 'bad', '4821')
    expect(a.login('fresh', '4821', '4821')).toMatchObject({ ok: false, reason: 'locked' })
    advance(5 * 60_000 + 1)
    expect(a.login('fresh', '4821', '4821').ok).toBe(true)
  })
  it('tokens expire, revoke, and are capped', () => {
    const { a, advance } = make({ maxTokens: 3 })
    const tok = (c: string) => { const r = a.login(c, '1234', '1234'); if (!r.ok) throw new Error('x'); return r.token }
    const t1 = tok('a'); tok('b'); tok('c'); tok('d')
    expect(a.check(t1)).toBe(false) // oldest dropped
    expect(a.activeSessions).toBe(3)
    const t5 = tok('e')
    advance(13 * 3600_000)
    expect(a.check(t5)).toBe(false)
    const t6 = tok('f'); a.revokeAll()
    expect(a.check(t6)).toBe(false)
  })
  it('safeEqual compares different lengths without throwing', () => {
    expect(safeEqual('abc', 'abcd')).toBe(false)
    expect(safeEqual('abc', 'abc')).toBe(true)
  })
})
