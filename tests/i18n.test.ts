import { describe, expect, it } from 'vitest'
import { LANGUAGES, allTables, isLangCode, isRtl, pickLanguage, translate } from '../src/shared/i18n'
import { en } from '../src/shared/i18n/en'
import { validateSetting } from '../src/shared/validate'

const keys = Object.keys(en) as (keyof typeof en)[]
const placeholders = (s: string): string[] => (s.match(/\{\w+\}/g) ?? []).sort()

describe('translations', () => {
  it('has the 14 languages promised, each once', () => {
    expect(LANGUAGES.map((l) => l.code).sort()).toEqual(['ar', 'en', 'es', 'fr', 'hi', 'id', 'it', 'ko', 'pt', 'ru', 'ta', 'tl', 'uk', 'zh'])
    expect(new Set(LANGUAGES.map((l) => l.name)).size).toBe(14)
  })
  it('gives every language every key, and nothing extra', () => {
    for (const [code, table] of Object.entries(allTables())) {
      expect(Object.keys(table).sort(), code).toEqual([...keys].sort())
    }
  })
  it('keeps every {placeholder} exactly as in English and never leaves a blank', () => {
    for (const [code, table] of Object.entries(allTables())) {
      for (const k of keys) {
        const text = (table as Record<string, string>)[k]
        expect(text.trim().length, `${code} ${k}`).toBeGreaterThan(0)
        expect(placeholders(text), `${code} ${k}`).toEqual(placeholders(en[k]))
      }
    }
  })
  it('really translates: other languages differ from English for nearly every key', () => {
    for (const l of LANGUAGES.filter((x) => x.code !== 'en')) {
      const table = allTables()[l.code] as Record<string, string>
      const same = keys.filter((k) => table[k] === en[k])
      expect(same.length / keys.length, `${l.code}: ${same.join(', ')}`).toBeLessThan(0.1) // a few shared words (Audio, Item) are fine
    }
  })
  it('looks text up with parameters and falls back to English', () => {
    expect(translate('en', 'ctl.onAir', { n: 2, total: 9 })).toBe('On air: slide 2 of 9')
    expect(translate('fr', 'ctl.onAir', { n: 2, total: 9 })).toBe('En direct : diapositive 2 sur 9')
    expect(translate('zz', 'top.settings')).toBe('Settings')
    expect(translate('ar', 'top.audienceOn', { name: 'HDMI 2' })).toContain('HDMI 2')
    expect(translate('en', 'top.audienceOn')).toBe('Audience: {name}') // an unfilled placeholder is left visible, not hidden
  })
  it('knows which languages read right to left', () => {
    expect(isRtl('ar')).toBe(true)
    expect(LANGUAGES.filter((l) => l.rtl).map((l) => l.code)).toEqual(['ar'])
    expect(isRtl('en')).toBe(false)
    expect(isLangCode('xx')).toBe(false)
  })
  it('chooses a starting language from the computer\'s own list', () => {
    expect(pickLanguage(['es-MX', 'en-US'])).toBe('es')
    expect(pickLanguage(['fil-PH'])).toBe('tl')
    expect(pickLanguage(['zh-Hans-CN'])).toBe('zh')
    expect(pickLanguage(['de-DE', 'uk-UA'])).toBe('uk')
    expect(pickLanguage(['de-DE'])).toBe('en')
    expect(pickLanguage([])).toBe('en')
  })
  it('accepts only supported languages as the setting', () => {
    expect(validateSetting('language', 'ta').ok).toBe(true)
    expect(validateSetting('language', 'de').ok).toBe(false)
    expect(validateSetting('language', 5).ok).toBe(false)
  })
})
