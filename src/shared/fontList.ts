import { isFontName } from './format'

const STYLE = /\s+(bold|italic|oblique|light|semilight|semibold|demibold|demi|black|heavy|medium|thin|hairline|extralight|ultralight|extrabold|ultrabold|regular|book|normal|roman|bolditalic|extra|ultra|semi)$/i

/** A font family from a Windows font name: "Arial Bold Italic (TrueType)" → "Arial"; "Cambria & Cambria Math (TrueType)" → both. */
export function familiesFromWindowsName(name: string): string[] {
  const base = name.replace(/\s*\([^)]*\)\s*$/, '').trim()
  return base.split(/\s+&\s+/).map((part) => {
    let f = part.trim()
    for (let i = 0; i < 4 && STYLE.test(f); i++) f = f.replace(STYLE, '').trim()
    return f
  }).filter(isFontName)
}

/** Families listed by `reg query …\\Fonts` on Windows. */
export function parseWindowsFontRegistry(out: string): string[] {
  const names: string[] = []
  for (const line of out.split(/\r?\n/)) {
    const m = /^\s{2,}(.+?)\s{2,}REG_(?:SZ|EXPAND_SZ)\s/.exec(line)
    if (m) names.push(...familiesFromWindowsName(m[1]))
  }
  return tidy(names)
}

/** Families listed by `fc-list : family` (Linux, and macOS where fontconfig is installed). */
export function parseFcList(out: string): string[] {
  return tidy(out.split(/\r?\n/).map((l) => l.split(',')[0].trim()).filter(isFontName))
}

const tidy = (names: string[]): string[] => [...new Set(names)].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
