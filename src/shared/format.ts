import type { TextFormat } from './types'

export const LATIN_FONTS = [
  'Segoe UI', 'Arial', 'Calibri', 'Verdana', 'Tahoma', 'Trebuchet MS', 'Georgia', 'Times New Roman', 'Palatino Linotype', 'Impact'
] as const

/** Fonts that ship with Windows for other scripts. A font that is not installed falls back to one that has the script. */
export const SCRIPT_FONTS = [
  { name: 'Nirmala UI', scripts: 'Tamil, Telugu, Hindi (Devanagari), Bengali and more' },
  { name: 'Mangal', scripts: 'Hindi (Devanagari)' },
  { name: 'Latha', scripts: 'Tamil' },
  { name: 'Gautami', scripts: 'Telugu' },
  { name: 'Traditional Arabic', scripts: 'Arabic' },
  { name: 'Sakkal Majalla', scripts: 'Arabic' },
  { name: 'Malgun Gothic', scripts: 'Korean' },
  { name: 'Microsoft YaHei', scripts: 'Chinese' },
  { name: 'Leelawadee UI', scripts: 'Thai' }
] as const

export const FONT_FAMILIES = [...LATIN_FONTS, ...SCRIPT_FONTS.map((f) => f.name)] as readonly string[]

/**
 * A font family name that is safe to use: the built-in ones, or any font installed on the computer whose name is letters, digits,
 * spaces and . _ - & ( ) + only (no quotes, semicolons or brackets, so it can never break out of CSS or HTML).
 */
export const isFontName = (v: unknown): v is string =>
  typeof v === 'string' && v.length > 0 && v.length <= 80 && v.trim() === v && /^[\p{L}\p{N} ._\-&()+]+$/u.test(v)

/** The largest text size: big display titles from PowerPoint (a 140 pt title on a 540 pt slide is about 340%) must fit. */
export const MAX_FONT_SCALE = 600

export const DEFAULT_FORMAT: TextFormat = {
  fontFamily: 'Segoe UI', fontScale: 100, bold: true, align: 'center', color: '#ffffff',
  lineHeight: 1.25, shadow: true, vAlign: 'middle', margin: 6
}

const HEX = /^#[0-9a-fA-F]{6}$/
const num = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max

/** Validates a partial format (per-slide overrides). Returns null if any present field is invalid or unknown. */
export function parseFormatPatch(x: unknown): Partial<TextFormat> | null {
  if (typeof x !== 'object' || x === null || Array.isArray(x)) return null
  const o = x as Record<string, unknown>
  const out: Partial<TextFormat> = {}
  for (const [k, v] of Object.entries(o)) {
    switch (k) {
      case 'fontFamily': if (isFontName(v)) out.fontFamily = v; else return null; break
      case 'fontScale': if (num(v, 15, MAX_FONT_SCALE)) out.fontScale = v; else return null; break
      case 'bold': if (typeof v === 'boolean') out.bold = v; else return null; break
      case 'align': if (v === 'left' || v === 'center' || v === 'right') out.align = v; else return null; break
      case 'color': if (typeof v === 'string' && HEX.test(v)) out.color = v; else return null; break
      case 'lineHeight': if (num(v, 0.8, 2.5)) out.lineHeight = v; else return null; break
      case 'shadow': if (typeof v === 'boolean') out.shadow = v; else return null; break
      case 'vAlign': if (v === 'top' || v === 'middle' || v === 'bottom') out.vAlign = v; else return null; break
      case 'margin': if (num(v, 0, 25)) out.margin = v; else return null; break
      case 'italic': case 'underline': case 'strike': if (typeof v === 'boolean') out[k] = v; else return null; break
      case 'letterSpacing': if (num(v, -10, 50)) out.letterSpacing = v; else return null; break
      case 'caps': if (v === 'none' || v === 'upper' || v === 'lower' || v === 'title') out.caps = v; else return null; break
      case 'boxColor': if (typeof v === 'string' && (v === '' || HEX.test(v))) out.boxColor = v; else return null; break
      case 'boxOpacity': if (num(v, 0, 100)) out.boxOpacity = v; else return null; break
      case 'boxRadius': if (num(v, 0, 100)) out.boxRadius = v; else return null; break
      case 'boxPad': if (num(v, 0, 100)) out.boxPad = v; else return null; break
      case 'boxStyle': if (v === 'block' || v === 'lines') out.boxStyle = v; else return null; break
      case 'weight': if (num(v, 100, 900) && Number.isInteger(v)) out.weight = v; else return null; break
      case 'noWrap': if (typeof v === 'boolean') out.noWrap = v; else return null; break
      default: return null
    }
  }
  return out
}

/** A complete, valid format (every field present). */
export function parseFormat(x: unknown): TextFormat | null {
  const p = parseFormatPatch(x)
  if (!p) return null
  return Object.keys(DEFAULT_FORMAT).every((k) => k in p) ? (p as TextFormat) : null
}

/** Stored JSON may be old or damaged: fall back to defaults field by field. */
export function sanitizeFormat(x: unknown): TextFormat {
  const full = parseFormat(x)
  if (full) return full
  const out = { ...DEFAULT_FORMAT }
  if (typeof x === 'object' && x !== null) {
    for (const [k, v] of Object.entries(x as Record<string, unknown>)) {
      const one = parseFormatPatch({ [k]: v })
      if (one) Object.assign(out, one)
    }
  }
  return out
}

export const resolveFormat = (base: TextFormat, over: Partial<TextFormat> | null | undefined): TextFormat =>
  over ? { ...base, ...over } : base

/** "#rrggbb" and an opacity (0..100) as an rgba() colour. */
export function rgba(hex: string, opacity: number): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex)
  if (!m) return 'transparent'
  return `rgba(${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)},${Math.max(0, Math.min(100, opacity)) / 100})`
}
const CAPS = { none: 'none', upper: 'uppercase', lower: 'lowercase', title: 'capitalize' } as const

/** The extra text styling as CSS property values (shared by every window and the browser-source page). */
export function extraTextCss(f: TextFormat): { fontStyle?: string; textDecoration?: string; letterSpacing?: string; textTransform?: string; fontWeight?: number } {
  const deco = [f.underline ? 'underline' : '', f.strike ? 'line-through' : ''].filter(Boolean).join(' ')
  return {
    ...(f.italic ? { fontStyle: 'italic' } : {}),
    ...(deco ? { textDecoration: deco } : {}),
    ...(f.letterSpacing ? { letterSpacing: `${f.letterSpacing / 100}em` } : {}),
    ...(f.caps && f.caps !== 'none' ? { textTransform: CAPS[f.caps] } : {}),
    ...(f.weight ? { fontWeight: f.weight } : {})
  }
}

/** The background behind the text, when there is one: a panel behind the whole text, or a highlight behind each line. */
export function textBox(f: TextFormat): { style: 'block' | 'lines'; background: string; radius: string; pad: string } | null {
  if (!f.boxColor) return null
  const op = f.boxOpacity ?? 70
  if (op <= 0) return null
  return { style: f.boxStyle ?? 'block', background: rgba(f.boxColor, op), radius: `${(f.boxRadius ?? 20) / 100}em`, pad: `${(f.boxPad ?? 30) / 100}em` }
}

/** A slide background colour: #rrggbb, or "transparent" (nothing behind the words: black on a projector, see-through in OBS and vMix). */
export const TRANSPARENT = 'transparent'
export const isBgColor = (v: unknown): v is string => typeof v === 'string' && (/^#[0-9a-fA-F]{6}$/.test(v) || v === TRANSPARENT)
