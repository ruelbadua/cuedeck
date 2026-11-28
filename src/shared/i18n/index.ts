import { en, type Dict, type Key } from './en'
import { ar } from './ar'
import { es } from './es'
import { fr } from './fr'
import { hi } from './hi'
import { id } from './id'
import { it } from './it'
import { ko } from './ko'
import { pt } from './pt'
import { ru } from './ru'
import { ta } from './ta'
import { tl } from './tl'
import { uk } from './uk'
import { zh } from './zh'

export type { Key, Dict }

export const LANGUAGES = [
  { code: 'en', name: 'English', rtl: false },
  { code: 'es', name: 'Español', rtl: false },
  { code: 'it', name: 'Italiano', rtl: false },
  { code: 'pt', name: 'Português', rtl: false },
  { code: 'tl', name: 'Tagalog', rtl: false },
  { code: 'ko', name: '한국어', rtl: false },
  { code: 'fr', name: 'Français', rtl: false },
  { code: 'zh', name: '中文', rtl: false },
  { code: 'hi', name: 'हिन्दी', rtl: false },
  { code: 'ar', name: 'العربية', rtl: true },
  { code: 'id', name: 'Bahasa Indonesia', rtl: false },
  { code: 'ta', name: 'தமிழ்', rtl: false },
  { code: 'ru', name: 'Русский', rtl: false },
  { code: 'uk', name: 'Українська', rtl: false }
] as const
export type LangCode = (typeof LANGUAGES)[number]['code']

const TABLES: Record<LangCode, Partial<Dict>> = { en, es, it, pt, tl, ko, fr, zh, hi, ar, id, ta, ru, uk }

export const isLangCode = (x: unknown): x is LangCode => typeof x === 'string' && LANGUAGES.some((l) => l.code === x)
export const isRtl = (code: string): boolean => LANGUAGES.find((l) => l.code === code)?.rtl === true
export const allTables = (): Record<LangCode, Partial<Dict>> => TABLES

/** Text for a key in a language. A missing translation falls back to English, so a half-finished language never shows a blank. */
export function translate(lang: string, key: Key, params?: Record<string, string | number>): string {
  const table = isLangCode(lang) ? TABLES[lang] : en
  const text = table[key] ?? en[key]
  return params ? text.replace(/\{(\w+)\}/g, (m, name: string) => (name in params ? String(params[name]) : m)) : text
}

/** The best supported language for the computer's own language list, for a first run. English when nothing matches. */
export function pickLanguage(preferred: readonly string[]): LangCode {
  for (const p of preferred) {
    const base = p.toLowerCase().split('-')[0]
    const alias = base === 'fil' ? 'tl' : base === 'in' ? 'id' : base // Filipino and the old Indonesian code
    if (isLangCode(alias)) return alias
  }
  return 'en'
}
