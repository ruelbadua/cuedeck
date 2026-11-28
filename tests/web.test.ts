import { describe, expect, it } from 'vitest'
import { isWebUrl, normalizeWebUrl, webLabel } from '../src/shared/web'

describe('web content addresses', () => {
  it('adds https and keeps valid pages', () => {
    expect(normalizeWebUrl('example.com/page')).toBe('https://example.com/page')
    expect(normalizeWebUrl(' https://www.example.org ')).toBe('https://www.example.org/')
  })
  it('rejects unsafe or malformed addresses', () => {
    for (const bad of ['', 'http://example.com', 'javascript:alert(1)', 'file:///etc/passwd', 'https://user:pw@example.com', 'https://localhost', 'two words.com', 'ftp://a.com'])
      expect(normalizeWebUrl(bad)).toBeNull()
  })
  it('isWebUrl only accepts https strings', () => {
    expect(isWebUrl('https://example.com')).toBe(true)
    expect(isWebUrl('http://example.com')).toBe(false)
    expect(isWebUrl(5)).toBe(false)
  })
  it('labels by host', () => { expect(webLabel('https://www.example.com/a')).toBe('example.com') })
})
