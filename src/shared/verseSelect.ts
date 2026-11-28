/**
 * The Scripture browser's verse picking: Click = send, Ctrl+Click = pick several, Shift+Click = a range.
 * Pure functions, so the rules are unit tested.
 */
import { BOOKS, findBook } from './bibleBooks'
import { buildScriptureSlides, fitScale } from './scripture'
import { parseReference } from './bibleRef'
import type { BibleOptions, BibleVerse, PlaylistSlide } from './types'

export interface VerseMods { ctrl: boolean; shift: boolean }
export interface VerseSelection { verses: number[]; anchor: number | null }
export const NO_SELECTION: VerseSelection = { verses: [], anchor: null }

const sorted = (xs: Iterable<number>): number[] => [...new Set(xs)].sort((a, b) => a - b)
const range = (a: number, b: number): number[] => Array.from({ length: Math.abs(b - a) + 1 }, (_, i) => Math.min(a, b) + i)

/**
 * What one click does to the selection, and whether it sends to the output.
 * - Click: that verse alone, sent straight away.
 * - Ctrl (or Cmd)+Click: adds or removes that verse; nothing is sent.
 * - Shift+Click: everything from the last clicked verse to this one (Ctrl+Shift adds the range to what is picked); nothing is sent.
 */
export function clickVerse(sel: VerseSelection, verse: number, mods: VerseMods): VerseSelection & { send: boolean } {
  if (mods.shift && sel.anchor !== null) {
    const span = range(sel.anchor, verse)
    return { verses: sorted(mods.ctrl ? [...sel.verses, ...span] : span), anchor: sel.anchor, send: false }
  }
  if (mods.ctrl || mods.shift) {
    const has = sel.verses.includes(verse)
    return { verses: has ? sel.verses.filter((v) => v !== verse) : sorted([...sel.verses, verse]), anchor: verse, send: false }
  }
  return { verses: [verse], anchor: verse, send: true }
}

/** "16–18, 20" for the footer and references. */
export function verseList(verses: number[]): string {
  const parts: string[] = []
  const v = sorted(verses)
  for (let i = 0; i < v.length; i++) {
    let j = i
    while (j + 1 < v.length && v[j + 1] === v[j] + 1) j++
    parts.push(j > i ? `${v[i]}–${v[j]}` : `${v[i]}`)
    i = j
  }
  return parts.join(', ')
}

// ---------- Books ----------

export type Testament = 'all' | 'old' | 'new'
export const testamentOf = (book: number): 'old' | 'new' => (book <= 39 ? 'old' : 'new')

/** The short tag at the right of a book row: JOHN, 1JOHN, GEN. */
export const bookTag = (book: number): string => (BOOKS[book - 1]?.abbr ?? '').replace(/\s+/g, '').toUpperCase()

/** Books in this translation, filtered by testament and by what is typed (name, abbreviation or number: "jo", "1 jn", "43"). */
export function filterBooks(available: number[], testament: Testament, query: string): number[] {
  const q = query.trim().toLowerCase().replace(/\s+/g, ' ')
  const list = (available.length ? available : BOOKS.map((b) => b.n)).filter((n) => testament === 'all' || testamentOf(n) === testament)
  if (!q) return list
  const compact = q.replace(/\s/g, '')
  const alias = findBook(q) // "1 jn", "ps", "jhn"
  return list.filter((n) => {
    if (n === alias) return true
    const b = BOOKS[n - 1]
    if (!b) return false
    const name = b.name.toLowerCase()
    return String(n) === q || name.includes(q) || name.replace(/\s/g, '').includes(compact) || b.abbr.toLowerCase().replace(/\s/g, '').startsWith(compact) ||
      name.split(' ').some((w) => w.startsWith(q))
  })
}

export function testamentCounts(available: number[]): Record<Testament, number> {
  const list = available.length ? available : BOOKS.map((b) => b.n)
  return { all: list.length, old: list.filter((n) => testamentOf(n) === 'old').length, new: list.filter((n) => testamentOf(n) === 'new').length }
}

// ---------- Slides ----------

/**
 * A whole chapter as slides, one verse at a time (a long verse is still split, never cut), so Next and Previous walk the chapter
 * verse by verse after a click. `first[v]` is the id of verse v's first slide; `verses[id]` is the verse a slide shows.
 */
export function chapterSlides(verses: BibleVerse[], abbr: string, o: BibleOptions, reference: string): { slides: PlaylistSlide[]; first: Record<number, string>; verseOf: Record<string, number[]> } {
  const slides: PlaylistSlide[] = []
  const first: Record<number, string> = {}
  const verseOf: Record<string, number[]> = {}
  for (const v of verses) {
    const own = buildScriptureSlides([v], abbr, { ...o, versesPerSlide: 1 }, `bible:${v.book}:${v.chapter}:${v.verse}`).map((s) => ({ ...s, group: reference }))
    own.forEach((s, i) => { if (i === 0) first[v.verse] = s.id; verseOf[s.id] = [v.verse] })
    slides.push(...own)
  }
  return { slides, first, verseOf }
}

export { fitScale }

/**
 * Several picked verses together on one slide, as one flowing paragraph (verse numbers kept when they are on), with the text
 * made smaller as needed so it all fits. The reference covers exactly the picked verses ("John 3:1–3", "John 3:16, 18").
 */
export function combinedSlide(verses: BibleVerse[], abbr: string, o: BibleOptions, reference: string, aspect = 16 / 9): PlaylistSlide {
  const [slide] = buildScriptureSlides(verses, abbr, { ...o, versesPerSlide: 999, maxChars: 1_000_000 }, 'bible:all')
  const body = verses.map((v) => (o.showVerseNumbers ? `${v.verse} ${v.text.trim()}` : v.text.trim())).join(' ')
  const els = slide.elements ?? []
  const second = els.find((e) => e.id.endsWith('-alt')) // a second translation, beside or under the first
  const alt = second ? verses.map((v) => (o.showVerseNumbers ? `${v.verse} ${v.alt?.trim() ?? ''}` : v.alt?.trim() ?? '')).join(' ') : ''
  const max = Math.round(o.format.fontScale * (els[0]?.format?.fontScale ?? 100) / 100)
  const fit = (t: string, e: { w: number; h: number }) => fitScale(t.length, 0, o.format.lineHeight, max, e.w, e.h, aspect)
  const scale = els[0] ? Math.min(fit(body, els[0]), second ? fit(alt, second) : Infinity) : 100
  const elements = els.map((e, i) => (i === 0 ? { ...e, text: body, format: { ...(e.format ?? {}), fontScale: scale } } : e === second ? { ...e, text: alt, format: { ...(e.format ?? {}), fontScale: scale } } : e))
  const ref = o.showReference ? elements[1]?.text ?? '' : ''
  const words = second ? `${body}\n\n${alt}` : body
  const out: PlaylistSlide = { ...slide, id: `bible:all:${verses.map((v) => `${v.chapter}.${v.verse}`).join('-')}`.slice(0, 64), text: ref ? `${words}\n${ref}` : words, elements }
  return Object.assign(out, { group: reference }) // the stage display shows it as the title
}

/** Picked verses as slides with the operator's own settings (verses per slide, length). `verseOf` maps each slide to its verses. */
export function selectionSlides(verses: BibleVerse[], abbr: string, o: BibleOptions, reference: string): { slides: PlaylistSlide[]; verseOf: Record<string, number[]> } {
  if (o.combinePicked !== false && verses.length > 1) {
    const one = combinedSlide(verses, abbr, o, reference)
    return { slides: [one], verseOf: { [one.id]: verses.map((v) => v.verse) } }
  }
  const slides = buildScriptureSlides(verses, abbr, o, `bible:sel`).map((s) => ({ ...s, group: reference }))
  const verseOf: Record<string, number[]> = {}
  for (const sl of slides) verseOf[sl.id] = versesInLabel(sl.label)
  return { slides, verseOf }
}

/** The verse numbers a slide's reference covers ("John 3:16–18 (KJV)" → 16, 17, 18). Only single-chapter ranges are expanded. */
export function versesInLabel(label: string): number[] {
  const r = parseReference(label.replace(/\s*\([^)]*\)\s*$/, ''))
  if (!r.ok) return []
  return sorted(r.ref.ranges.flatMap((g) => (g.c1 === g.c2 && g.v2 < 999 ? range(g.v1, g.v2) : [g.v1])))
}
