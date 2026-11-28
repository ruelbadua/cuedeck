import type { SongSection } from './types'

/**
 * Song arrangements: named orders of a song's sections ("Short": Verse 1, Chorus, Chorus; "Christmas": Intro, Verse 1, Verse 3,
 * Chorus, Ending). A section can come more than once. Sections are named by their label, so editing a song never breaks an
 * arrangement; a label that no longer exists is skipped.
 */
export interface SongArrangement { id: string; name: string; order: string[] }
export const MAX_ARRANGEMENTS = 12, MAX_ORDER = 60

export function isArrangement(x: unknown): x is SongArrangement {
  if (typeof x !== 'object' || x === null) return false
  const a = x as Record<string, unknown>
  return typeof a.id === 'string' && /^[\w-]{1,40}$/.test(a.id) && typeof a.name === 'string' && a.name.trim().length > 0 && a.name.length <= 60 &&
    Array.isArray(a.order) && a.order.length <= MAX_ORDER && a.order.every((l) => typeof l === 'string' && l.trim().length > 0 && l.length <= 60)
}
export function parseArrangements(x: unknown): SongArrangement[] {
  if (!Array.isArray(x)) return []
  const seen = new Set<string>()
  return x.filter(isArrangement).filter((a) => (seen.has(a.id) ? false : (seen.add(a.id), true))).slice(0, MAX_ARRANGEMENTS).map((a) => ({ id: a.id, name: a.name.trim(), order: a.order.map((l) => l.trim()) }))
}

const key = (label: string): string => label.trim().toLowerCase()

/** A section's label as arrangements use it (the label, or its kind when it has none). */
export const sectionName = (s: Pick<SongSection, 'label' | 'kind'>): string => (s.label || s.kind).trim()

/**
 * The song's sections in an arrangement's order. A section used again gets its own ids ("~2", "~3") so every slide on screen is
 * distinct; `baseSlideId` turns such an id back into the song's own slide id.
 */
export function arrangeSections(sections: SongSection[], order: string[]): SongSection[] {
  const byName = new Map<string, SongSection>()
  for (const s of sections) if (!byName.has(key(sectionName(s)))) byName.set(key(sectionName(s)), s)
  const uses = new Map<string, number>()
  const out: SongSection[] = []
  for (const label of order) {
    const s = byName.get(key(label))
    if (!s) continue
    const n = (uses.get(s.id) ?? 0) + 1
    uses.set(s.id, n)
    out.push(n === 1 ? s : { ...s, id: `${s.id}~${n}`, slides: s.slides.map((sl) => ({ ...sl, id: `${sl.id}~${n}` })) })
  }
  return out
}
export const baseSlideId = (id: string): string => id.replace(/~\d+$/, '')

/** The labels of a song's sections in their written order (the starting point for a new arrangement). */
export const writtenOrder = (sections: SongSection[]): string[] => sections.map(sectionName).filter(Boolean)

/** Short form for the service order: "V1 C V2 C B C". */
export function arrangementShort(order: string[]): string {
  return order.map((l) => {
    const m = l.trim().match(/^(\S+?)(?:\s+(\d+))?$/)
    const word = m ? m[1] : l
    const abbr = /^pre/i.test(l) ? 'PC' : word.slice(0, 1).toUpperCase()
    return `${abbr}${m?.[2] ?? ''}`
  }).join(' ')
}
