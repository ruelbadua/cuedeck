/**
 * Fonts the app adds for imported presentations: when a PowerPoint uses a font this computer does not have (most Canva and
 * SlidesCarnival decks use Google Fonts), the app downloads it once from Google Fonts and uses it on every screen.
 */
export interface FontFile { family: string; weight: number; style: 'normal' | 'italic'; file: string; range: string }

/** Fonts Windows (and Office) already have: never downloaded. */
export const SYSTEM_FONTS = new Set([
  'arial', 'arial black', 'arial narrow', 'calibri', 'calibri light', 'cambria', 'cambria math', 'candara', 'comic sans ms', 'consolas', 'constantia', 'corbel',
  'courier new', 'ebrima', 'franklin gothic medium', 'gabriola', 'gadugi', 'georgia', 'impact', 'ink free', 'javanese text', 'leelawadee ui', 'lucida console',
  'lucida sans unicode', 'malgun gothic', 'microsoft himalaya', 'microsoft jhenghei', 'microsoft yahei', 'mongolian baiti', 'mv boli', 'myanmar text', 'nirmala ui',
  'palatino linotype', 'segoe print', 'segoe script', 'segoe ui', 'segoe ui black', 'segoe ui light', 'segoe ui semibold', 'segoe ui semilight', 'segoe ui emoji',
  'segoe ui symbol', 'simsun', 'sitka', 'sylfaen', 'symbol', 'tahoma', 'times new roman', 'trebuchet ms', 'verdana', 'webdings', 'wingdings', 'yu gothic',
  'aptos', 'aptos display', 'century gothic', 'garamond', 'book antiqua', 'bookman old style', 'century', 'gill sans mt', 'rockwell', 'tw cen mt', 'bahnschrift',
  'sans-serif', 'serif', 'monospace', 'system-ui'
])
export const isSystemFont = (family: string): boolean => SYSTEM_FONTS.has(family.trim().toLowerCase())

const SUBSETS = new Set(['latin', 'latin-ext'])

/** The woff2 files in a Google Fonts stylesheet (only the Latin subsets), with weight, style and character range. */
export function parseGoogleCss(css: string): { weight: number; style: 'normal' | 'italic'; url: string; range: string; subset: string }[] {
  const out: { weight: number; style: 'normal' | 'italic'; url: string; range: string; subset: string }[] = []
  const re = /\/\*\s*([\w-]+)\s*\*\/\s*@font-face\s*\{([^}]*)\}/g
  for (let m = re.exec(css); m; m = re.exec(css)) {
    const subset = m[1], body = m[2]
    if (!SUBSETS.has(subset)) continue
    const url = /src:\s*url\((https:\/\/fonts\.gstatic\.com\/[^)\s]+\.woff2)\)/.exec(body)?.[1]
    const weight = Number(/font-weight:\s*(\d{3})/.exec(body)?.[1] ?? 400)
    const style = /font-style:\s*italic/.test(body) ? 'italic' : 'normal'
    const range = (/unicode-range:\s*([^;]+);/.exec(body)?.[1] ?? '').trim()
    if (url && /^[U+0-9A-Fa-f, -]*$/.test(range)) out.push({ weight, style, url, range, subset })
  }
  return out
}

/** The address of a family on Google Fonts (regular, or one weight). */
export const googleCssUrl = (family: string, weight?: number): string =>
  `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replace(/%20/g, '+')}${weight ? `:wght@${weight}` : ''}&display=swap`

/** A safe file name for one face of a font. */
export const fontFileName = (family: string, weight: number, style: string, subset: string): string =>
  `${family.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50)}-${weight}${style === 'italic' ? 'i' : ''}-${subset}.woff2`
export const isFontFileName = (f: string): boolean => /^[a-z0-9-]{1,80}\.woff2$/.test(f)

/** The @font-face rules for the added fonts; `url` turns a file name into an address this page can load. */
export function fontFaceCss(fonts: readonly FontFile[], url: (file: string) => string): string {
  return fonts.filter((f) => isFontFileName(f.file) && /^[\p{L}\p{N} ._\-&()+]+$/u.test(f.family)).map((f) =>
    `@font-face{font-family:"${f.family}";font-style:${f.style};font-weight:${f.weight};font-display:swap;src:url("${url(f.file)}") format("woff2");${f.range ? `unicode-range:${f.range};` : ''}}`).join('\n')
}

export function isFontFile(x: unknown): x is FontFile {
  if (typeof x !== 'object' || x === null) return false
  const f = x as Record<string, unknown>
  return typeof f.family === 'string' && f.family.length <= 80 && typeof f.weight === 'number' && (f.style === 'normal' || f.style === 'italic') &&
    typeof f.file === 'string' && isFontFileName(f.file) && typeof f.range === 'string' && f.range.length <= 2000
}
