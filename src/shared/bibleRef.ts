import { bookAbbr, bookName, findBook } from './bibleBooks'
import type { BibleRange, BibleRef, BibleVerse } from './types'

export const END = 999 // "to the end of the chapter"
const MAX_CHAPTER = 150
const MAX_VERSE = 200

export type RefResult = { ok: true; ref: BibleRef } | { ok: false; error: string }

const num = (s: string): number => parseInt(s, 10)

/**
 * Reads a typed reference: "John 3:16", "Jn 3:16-18", "1 Cor 13", "Ps 23:1-6", "Gen 1:1-2:3", "Ps 1-3", "John 3:16,18-20", "Rom 8; 12".
 * A bare number after a comma is a verse if the previous part named a verse, otherwise a chapter. A semicolon starts a new chapter.
 */
export function parseReference(input: string): RefResult {
  const m = /^\s*((?:[1-3]\s*|[iI]{1,3}\s+)?[A-Za-z][A-Za-z .']*?)\s*(\d[\d\s:.,;\-–—]*)?$/.exec(input)
  if (!m) return { ok: false, error: 'Type a book and chapter, like “John 3:16”.' }
  const book = findBook(m[1])
  if (book === null) return { ok: false, error: `“${m[1].trim()}” is not a book of the Bible I recognize.` }
  if (!m[2] || !/\d/.test(m[2])) return { ok: false, error: `Add a chapter, like “${bookName(book)} 1”.` }
  const ranges: BibleRange[] = []
  let chapter = 0
  let verseContext = false
  const bad = (part: string): RefResult => ({ ok: false, error: `I could not read “${part.trim()}”. Try “${bookName(book)} 3:16-18”.` })
  for (const seg of m[2].replace(/\s+/g, '').replace(/[–—]/g, '-').split(/(?=[;,])/)) {
    const sep = seg[0] === ';' || seg[0] === ',' ? seg[0] : ''
    const part = sep ? seg.slice(1) : seg
    if (!part) return bad(seg)
    const resetChapter = sep === ';' || sep === ''
    // chapter:verse - chapter:verse
    let r = /^(\d+)[:.](\d+)-(\d+)[:.](\d+)$/.exec(part)
    if (r) { ranges.push({ c1: num(r[1]), v1: num(r[2]), c2: num(r[3]), v2: num(r[4]) }); chapter = num(r[3]); verseContext = true; continue }
    // chapter:verse-verse, chapter:verse
    r = /^(\d+)[:.](\d+)(?:-(\d+))?$/.exec(part)
    if (r) { chapter = num(r[1]); ranges.push({ c1: chapter, v1: num(r[2]), c2: chapter, v2: r[3] ? num(r[3]) : num(r[2]) }); verseContext = true; continue }
    // a bare number or range: a verse (after a verse, with a comma) or a chapter
    r = /^(\d+)(?:-(\d+))?$/.exec(part)
    if (!r) return bad(part)
    if (sep === ',' && verseContext && chapter > 0) ranges.push({ c1: chapter, v1: num(r[1]), c2: chapter, v2: r[2] ? num(r[2]) : num(r[1]) })
    else {
      const c1 = num(r[1])
      const c2 = r[2] ? num(r[2]) : c1
      ranges.push({ c1, v1: 1, c2, v2: END })
      chapter = c2
      verseContext = false
    }
    void resetChapter
  }
  for (const g of ranges) {
    if (g.c1 < 1 || g.c2 > MAX_CHAPTER || g.v1 < 1 || (g.v2 !== END && g.v2 > MAX_VERSE)) return { ok: false, error: 'That chapter or verse number is out of range.' }
    if (g.c2 < g.c1 || (g.c2 === g.c1 && g.v2 < g.v1)) return { ok: false, error: 'The end of the range comes before the start.' }
  }
  return ranges.length > 12 ? { ok: false, error: 'That reference has too many parts.' } : { ok: true, ref: { book, ranges } }
}

/** "John 3:16–18", "Genesis 1:1–2:3", "Psalm 23", "Psalms 1–3", "John 3:16, 18–20". */
export function formatReference(ref: BibleRef, style: 'full' | 'short' = 'full'): string {
  // One psalm reads "Psalm 23"; several read "Psalms 1–3".
  const oneChapter = ref.ranges.every((g) => g.c1 === g.c2 && g.c1 === ref.ranges[0].c1)
  const name = style === 'short' ? bookAbbr(ref.book) : ref.book === 19 && oneChapter ? 'Psalm' : bookName(ref.book)
  const parts: string[] = []
  let last = -1
  for (const g of ref.ranges) {
    const whole = g.v1 === 1 && g.v2 === END
    let s: string
    if (whole) s = g.c1 === g.c2 ? `${g.c1}` : `${g.c1}–${g.c2}`
    else if (g.c1 === g.c2) {
      const v = g.v1 === g.v2 ? `${g.v1}` : g.v2 === END ? `${g.v1}–end` : `${g.v1}–${g.v2}`
      s = last === g.c1 ? v : `${g.c1}:${v}`
    } else s = `${g.c1}:${g.v1}–${g.c2}:${g.v2 === END ? 'end' : g.v2}`
    parts.push(s)
    last = !whole && g.c1 === g.c2 ? g.c1 : -1
  }
  let out = ''
  parts.forEach((p, i) => {
    if (i === 0) out = p
    else out += ref.ranges[i].c1 === ref.ranges[i - 1].c2 && !p.includes(':') && ref.ranges[i].v1 !== 1 ? `, ${p}` : `; ${p}`
  })
  return `${name} ${out}`
}

/** The reference for verses actually shown: consecutive verses become one range. */
export function referenceForVerses(verses: BibleVerse[], style: 'full' | 'short'): string {
  if (!verses.length) return ''
  const ranges: BibleRange[] = []
  for (const v of verses) {
    const cur = ranges[ranges.length - 1]
    if (cur && cur.c2 === v.chapter && v.verse === cur.v2 + 1) cur.v2 = v.verse
    else if (cur && cur.c2 === v.chapter - 1 && v.verse === 1) { cur.c2 = v.chapter; cur.v2 = 1 }
    else ranges.push({ c1: v.chapter, v1: v.verse, c2: v.chapter, v2: v.verse })
  }
  return formatReference({ book: verses[0].book, ranges }, style)
}
