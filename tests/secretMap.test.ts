import { describe, expect, it } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SecretMap, SecretStore } from '../src/main/secrets'

const fake = { available: () => true, encrypt: (s: string) => Buffer.from(s.split('').reverse().join('')), decrypt: (b: Buffer) => b.toString().split('').reverse().join('') }

describe('keys of extra destinations', () => {
  it('stores several keys encrypted in one file, reports only which exist, and survives a restart', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'sm-')), 'k')
    const m = new SecretMap(new SecretStore(file, fake))
    m.set('a1', 'KEY-ONE'); m.set('a2', 'KEY-TWO')
    expect(m.saved()).toEqual({ a1: true, a2: true })
    const again = new SecretMap(new SecretStore(file, fake))
    expect(again.get('a2')).toBe('KEY-TWO')
    again.set('a1', null); again.set('a2', null)
    expect(again.saved()).toEqual({})
    expect(new SecretMap(new SecretStore(file, fake)).get('a1')).toBe('')
  })
})
