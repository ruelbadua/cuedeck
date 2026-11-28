import { describe, expect, it } from 'vitest'
import { relaxFraming } from '../src/main/frameHeaders'

describe('relaxFraming', () => {
  it('drops X-Frame-Options and only the frame-ancestors part of a CSP', () => {
    const r = relaxFraming({ 'X-Frame-Options': ['DENY'], 'Content-Security-Policy': ["default-src 'self'; frame-ancestors 'none'; img-src *"], 'Content-Type': ['text/html'] })
    expect(r['X-Frame-Options']).toBeUndefined()
    expect(r['Content-Security-Policy']).toEqual(["default-src 'self'; img-src *"])
    expect(r['Content-Type']).toEqual(['text/html'])
  })
  it('removes a CSP header that held only frame-ancestors, in any letter case', () => {
    const r = relaxFraming({ 'content-security-policy': ["frame-ancestors 'self' https://a.com"], 'x-frame-options': ['SAMEORIGIN'] })
    expect(Object.keys(r)).toEqual([])
  })
})
