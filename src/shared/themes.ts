import { DEFAULT_FORMAT, parseFormat } from './format'
import { parseBackgroundMedia } from './media'
import type { SongInput, TextFormat, ThemeData } from './types'

export interface ThemePreset { name: string; category: string; data: ThemeData }
const f = (over: Partial<TextFormat>): TextFormat => ({ ...DEFAULT_FORMAT, ...over })
const t = (name: string, background: string, format: TextFormat): ThemePreset => ({ name, category: 'Preset', data: { background, media: null, format } })

/** Built-in looks. A test checks every one for readable text/background contrast. */
export const THEME_PRESETS: ThemePreset[] = [
  t('Praise and worship', '#0b1f3a', f({ fontScale: 105 })),
  t('Contemporary worship', '#14141f', f({ fontFamily: 'Trebuchet MS', fontScale: 110, align: 'left', color: '#f5f5f5', margin: 8 })),
  t('Traditional church', '#f4efe3', f({ fontFamily: 'Georgia', fontScale: 95, bold: false, shadow: false, color: '#2b2118', lineHeight: 1.35 })),
  t('Sermon presentation', '#101820', f({ fontFamily: 'Calibri', align: 'left', vAlign: 'top', margin: 7 })),
  t('Bible reading', '#1d2b1f', f({ fontFamily: 'Palatino Linotype', fontScale: 90, bold: false, color: '#f3f0e0', lineHeight: 1.4 })),
  t('Announcements', '#0f4c5c', f({ fontFamily: 'Arial' })),
  t('Offering', '#3b2a14', f({ fontFamily: 'Georgia', color: '#ffe9c0' })),
  t('Prayer meeting', '#1a1a2e', f({ fontFamily: 'Palatino Linotype', fontScale: 95, bold: false, color: '#e6e6fa', lineHeight: 1.4 })),
  t('Special events', '#2d0a4e', f({ fontFamily: 'Trebuchet MS', fontScale: 115 }))
]

const channel = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }
const luminance = (hex: string) => 0.2126 * channel(parseInt(hex.slice(1, 3), 16)) + 0.7152 * channel(parseInt(hex.slice(3, 5), 16)) + 0.0722 * channel(parseInt(hex.slice(5, 7), 16))
/** WCAG contrast ratio between two #rrggbb colors (1 to 21). */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

export function parseThemeData(x: unknown): ThemeData | null {
  if (typeof x !== 'object' || x === null) return null
  const o = x as Record<string, unknown>
  const format = parseFormat(o.format)
  if (!format || typeof o.background !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(o.background)) return null
  if (o.media === null) return { background: o.background, media: null, format }
  const media = parseBackgroundMedia(o.media)
  return media ? { background: o.background, media, format } : null
}

/** Copies a theme's look onto a song. Per-slide overrides are cleared so the whole song matches the theme. */
export function applyTheme(song: SongInput, theme: ThemeData): SongInput {
  return {
    ...song, background: theme.background, backgroundMedia: theme.media, format: { ...theme.format },
    sections: song.sections.map((sec) => ({ ...sec, slides: sec.slides.map((s) => ({ ...s, background: null, media: null, format: null })) }))
  }
}
