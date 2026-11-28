import { BOOKS, findBook } from './bibleBooks'
import type { BibleImportMeta, BibleVerse } from './types'
import { kids, parseXml, textOf, type XNode } from './xml'

export const MAX_VERSES = 100000
export interface ParsedBible { meta: BibleImportMeta; verses: BibleVerse[]; warnings: string[]; needsMeta: boolean }
export const EMPTY_META: BibleImportMeta = { abbreviation: '', name: '', language: 'en', copyright: '', license: '' }

const clean = (s: string) => s.replace(/[\u0000-\u0008\u000b-\u001f]/g, '').replace(/\s+/g, ' ').trim()

export function validateMeta(m: BibleImportMeta): string | null {
  if (!/^[A-Za-z0-9._-]{1,12}$/.test(m.abbreviation)) return 'The short name (like KJV) must be 1 to 12 letters or numbers.'
  if (!m.name.trim() || m.name.length > 100) return 'Enter the translation’s name (up to 100 characters).'
  if (m.language.length < 2 || m.language.length > 20) return 'Enter the language code, like en.'
  if (m.copyright.length > 300 || m.license.length > 500) return 'The copyright or license text is too long.'
  return null
}

/** Collects verses, ignoring duplicates and reporting what was skipped, so nothing disappears silently. */
class Collector {
  verses: BibleVerse[] = []
  warnings: string[] = []
  private seen = new Set<string>()
  private dupes = 0
  private outside = 0
  private empty = 0
  add(book: number | null, chapter: number, verse: number, raw: string): void {
    if (book === null || book < 1 || book > 66) { this.outside++; return }
    const text = clean(raw)
    if (!text) { this.empty++; return }
    if (!Number.isInteger(chapter) || !Number.isInteger(verse) || chapter < 1 || verse < 1 || chapter > 200 || verse > 300 || text.length > 5000) { this.empty++; return }
    const key = `${book}:${chapter}:${verse}`
    if (this.seen.has(key)) { this.dupes++; return }
    if (this.verses.length >= MAX_VERSES) throw new Error(`The file has more than ${MAX_VERSES.toLocaleString()} verses, which is more than any one translation.`)
    this.seen.add(key)
    this.verses.push({ book, chapter, verse, text })
  }
  finish(): void {
    if (this.outside) this.warnings.push(`${this.outside} verse${this.outside === 1 ? '' : 's'} from books outside the 66-book canon (for example deuterocanonical books) were not imported.`)
    if (this.dupes) this.warnings.push(`${this.dupes} duplicate verse${this.dupes === 1 ? '' : 's'} were ignored (the first copy was kept).`)
    if (this.empty) this.warnings.push(`${this.empty} empty or invalid verse${this.empty === 1 ? '' : 's'} were skipped.`)
    if (!this.verses.length) throw new Error('No verses could be read from this file.')
    this.verses.sort((a, b) => a.book - b.book || a.chapter - b.chapter || a.verse - b.verse)
  }
}

const metaOf = (o: Record<string, unknown>): BibleImportMeta => ({
  abbreviation: typeof o.abbreviation === 'string' ? o.abbreviation.trim() : '', name: typeof o.name === 'string' ? clean(o.name) : '',
  language: typeof o.language === 'string' ? o.language.trim() : 'en', copyright: typeof o.copyright === 'string' ? clean(o.copyright) : '',
  license: typeof o.license === 'string' ? clean(o.license) : ''
})

const bookOf = (b: unknown): number | null => (typeof b === 'number' ? b : typeof b === 'string' ? (/^\d+$/.test(b) ? Number(b) : findBook(b)) : null)

/** CueDeck's own format. Chapters and verses may be lists (starting at 1) or objects keyed by number. */
export function parseNativeBible(text: string): ParsedBible {
  let o: unknown
  try { o = JSON.parse(text) } catch { throw new Error('This file is not valid JSON, or it is damaged.') }
  const r = o as Record<string, unknown>
  if (!r || r.format !== 'worship-presenter/bible') throw new Error('This is not a CueDeck Bible file.')
  if (typeof r.version !== 'number' || r.version < 1) throw new Error('This file has no valid version number.')
  if (r.version > 1) throw new Error(`This file was made by a newer version of CueDeck (format ${r.version}). Update the app to open it.`)
  if (!Array.isArray(r.books)) throw new Error('The file has no list of books.')
  const c = new Collector()
  const entries = <T,>(x: unknown, fromOne: (v: unknown) => T[]): [number, unknown][] =>
    Array.isArray(x) ? x.map((v, i): [number, unknown] => [i + 1, v]) : x && typeof x === 'object' ? Object.entries(x).map(([k, v]): [number, unknown] => [Number(k), v]) : fromOne(x) as never
  for (const b of r.books as Record<string, unknown>[]) {
    const book = bookOf(b?.book)
    for (const [ch, verses] of entries(b?.chapters, () => [])) {
      for (const [v, t] of entries(verses, () => [])) c.add(book, ch, v, typeof t === 'string' ? t : '')
    }
  }
  c.finish()
  return { meta: metaOf((r.translation ?? {}) as Record<string, unknown>), verses: c.verses, warnings: c.warnings, needsMeta: false }
}

/** Zefania XML (a common format for free Bible texts). */
export function parseZefania(text: string): ParsedBible {
  const root = parseXml(text)
  if (root.name !== 'XMLBIBLE') throw new Error('This is not a Zefania XML Bible file.')
  const c = new Collector()
  for (const b of kids(root, 'BIBLEBOOK')) {
    const book = b.attrs.bnumber ? Number(b.attrs.bnumber) : findBook(b.attrs.bname ?? '')
    for (const ch of kids(b, 'CHAPTER')) for (const v of kids(ch, 'VERS')) c.add(book, Number(ch.attrs.cnumber), Number(v.attrs.vnumber), textOf(v))
  }
  c.finish()
  const info = kids(root, 'INFORMATION')[0]
  const field = (n: XNode | undefined, k: string) => (n ? clean(kids(n, k).map(textOf).join(' ')) : '')
  return {
    meta: {
      abbreviation: (field(info, 'identifier') || root.attrs.biblename?.match(/[A-Za-z0-9]+/)?.[0] || '').slice(0, 12),
      name: field(info, 'title') || clean(root.attrs.biblename ?? ''), language: field(info, 'language').slice(0, 20) || 'en',
      copyright: field(info, 'rights') || field(info, 'publisher'), license: ''
    },
    verses: c.verses, warnings: c.warnings, needsMeta: false
  }
}

/** OSIS and USFX book codes, in canon order (the 66 books). */
const OSIS_BOOKS = 'Gen Exod Lev Num Deut Josh Judg Ruth 1Sam 2Sam 1Kgs 2Kgs 1Chr 2Chr Ezra Neh Esth Job Ps Prov Eccl Song Isa Jer Lam Ezek Dan Hos Joel Amos Obad Jonah Mic Nah Hab Zeph Hag Zech Mal Matt Mark Luke John Acts Rom 1Cor 2Cor Gal Eph Phil Col 1Thess 2Thess 1Tim 2Tim Titus Phlm Heb Jas 1Pet 2Pet 1John 2John 3John Jude Rev'.split(' ')
const USFX_BOOKS = 'GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV'.split(' ')
const codeBook = (code: string): number | null => {
  const o = OSIS_BOOKS.findIndex((b) => b.toLowerCase() === code.toLowerCase())
  if (o >= 0) return o + 1
  const u = USFX_BOOKS.indexOf(code.toUpperCase())
  if (u >= 0) return u + 1
  return /^\d+$/.test(code) ? Number(code) : findBook(code)
}
/** A book given by number, name or code, whichever the file uses. */
const anyBook = (n?: string, name?: string): number | null => (n && /^\d+$/.test(n.trim()) ? Number(n) : n ? codeBook(n.trim()) : name ? findBook(name) : null)
const isNode = (x: XNode | string): x is XNode => typeof x !== 'string'
const lower = (n: XNode) => n.name.toLowerCase()
/** Verse text without footnotes, cross-references and headings that some files put inside verses. */
const SKIP = new Set(['note', 'title', 'f', 'x', 'rf', 'fn', 'footnote', 'crossref', 'rdg', 'ref'])
const plain = (n: XNode): string => n.children.map((c) => (typeof c === 'string' ? c : SKIP.has(lower(c)) ? ' ' : plain(c))).join('')
const attr = (n: XNode, ...keys: string[]): string | undefined => {
  for (const k of keys) for (const [a, v] of Object.entries(n.attrs)) if (a.toLowerCase() === k) return v
  return undefined
}

/** OpenSong (<bible><b n="Genesis"><c n="1"><v n="1">…), the format many NIV, NKJV and ESV files are shared in. */
export function parseOpenSong(root: XNode): ParsedBible {
  const c = new Collector()
  for (const b of root.children.filter(isNode).filter((n) => lower(n) === 'b')) {
    const book = anyBook(undefined, attr(b, 'n') ?? '')
    for (const ch of b.children.filter(isNode).filter((n) => lower(n) === 'c'))
      for (const v of ch.children.filter(isNode).filter((n) => lower(n) === 'v')) {
        // Some files write a range ("v n="16-17"); the text goes to the first verse.
        c.add(book, Number(attr(ch, 'n')), parseInt(attr(v, 'n') ?? '', 10), plain(v))
      }
  }
  c.finish()
  return { meta: { ...EMPTY_META, name: clean(attr(root, 'n', 'name') ?? '') }, verses: c.verses, warnings: c.warnings, needsMeta: true }
}

/** "Holy Bible XML" (Beblia and others): <bible translation="…"><testament><book number="1"><chapter number="1"><verse number="1">… */
export function parseBookChapterVerse(root: XNode): ParsedBible {
  const c = new Collector()
  const books: XNode[] = []
  const walk = (n: XNode) => { for (const k of n.children.filter(isNode)) { if (lower(k) === 'book') books.push(k); else walk(k) } }
  walk(root)
  for (const b of books) {
    const book = anyBook(attr(b, 'number', 'bnumber', 'id', 'code'), attr(b, 'name', 'bname'))
    for (const ch of b.children.filter(isNode).filter((n) => lower(n) === 'chapter'))
      for (const v of ch.children.filter(isNode).filter((n) => lower(n) === 'verse'))
        c.add(book, Number(attr(ch, 'number', 'cnumber', 'n')), parseInt(attr(v, 'number', 'vnumber', 'n') ?? '', 10), plain(v))
  }
  c.finish()
  const name = clean(attr(root, 'translation', 'name', 'biblename') ?? '')
  const abbr = (attr(root, 'abbreviation', 'abbr', 'code') ?? '').replace(/[^A-Za-z0-9._-]/g, '').slice(0, 12)
  return { meta: { ...EMPTY_META, name, abbreviation: abbr, language: (attr(root, 'language', 'lang') ?? 'en').slice(0, 20) }, verses: c.verses, warnings: c.warnings, needsMeta: !name || !abbr }
}

/**
 * OSIS and USFX. Both can mark a verse two ways: as an element holding its text, or as a start marker with the text running on
 * until the end marker (or the next verse). The document is read in order, so both work, even mixed.
 */
function parseMarked(root: XNode, kind: 'osis' | 'usfx'): ParsedBible {
  const c = new Collector()
  let book: number | null = null, chapter = 0, verse = 0
  let buf: string[] | null = null
  const flush = () => { if (buf && verse > 0) c.add(book, chapter, verse, buf.join('')); buf = null }
  const ref = (id: string) => { // OSIS "Gen.1.1" (or "Gen.1.1 Gen.1.2" for a combined verse: the first is used)
    const [bk, ch, v] = id.trim().split(/\s+/)[0].split('.')
    return { book: codeBook(bk ?? ''), chapter: Number(ch), verse: Number(v) }
  }
  const visit = (n: XNode) => {
    const name = lower(n)
    if (SKIP.has(name) && buf) return
    if (kind === 'usfx' && name === 'book') { flush(); book = codeBook(attr(n, 'id') ?? ''); chapter = 0; verse = 0 }
    if (kind === 'usfx' && name === 'c') { flush(); chapter = Number(attr(n, 'id')); verse = 0 }
    if (kind === 'usfx' && name === 'v') { flush(); verse = parseInt(attr(n, 'id') ?? '', 10); buf = [] }
    if (kind === 'usfx' && name === 've') { flush(); return }
    if (kind === 'osis' && name === 'div' && attr(n, 'type') === 'book' && attr(n, 'osisid')) { flush(); book = codeBook(attr(n, 'osisid')!) }
    if (kind === 'osis' && name === 'verse') {
      const eid = attr(n, 'eid')
      if (eid !== undefined) { flush(); return }
      const id = attr(n, 'osisid') ?? attr(n, 'sid')
      if (id) {
        flush()
        const r = ref(id); book = r.book; chapter = r.chapter; verse = r.verse; buf = []
        if (n.children.length) { for (const k of n.children) { if (typeof k === 'string') buf.push(k); else if (!SKIP.has(lower(k))) buf.push(plain(k)) } flush() }
        return
      }
    }
    for (const k of n.children) {
      if (typeof k === 'string') { if (buf) buf.push(k) }
      else visit(k)
    }
  }
  visit(root)
  flush()
  c.finish()
  const header = (tag: string): string => {
    let found = ''
    const find = (n: XNode) => { if (found) return; if (lower(n) === tag) { found = clean(plain(n)); return } for (const k of n.children.filter(isNode)) { if (lower(k) === 'div' || lower(k) === 'book') return; find(k) } }
    find(root)
    return found
  }
  const work = kind === 'osis' ? (() => { let w = ''; const f = (n: XNode) => { if (w) return; const v = attr(n, 'osisidwork'); if (v) { w = v; return } n.children.filter(isNode).forEach(f) }; f(root); return w })() : ''
  const name = header('title') || header('h') || work
  const abbr = (work || '').replace(/[^A-Za-z0-9._-]/g, '').slice(0, 12)
  return { meta: { ...EMPTY_META, name, abbreviation: abbr, language: (header('language') || attr(root, 'xml:lang', 'lang') || 'en').slice(0, 20), copyright: header('rights') }, verses: c.verses, warnings: c.warnings, needsMeta: !name || !abbr }
}

/**
 * Any supported Bible XML, recognised by what is inside rather than by the file name: Zefania, OSIS, USFX, OpenSong and the
 * book/chapter/verse layout (Beblia and similar). The translation details are filled in from the file where it has them; the
 * import dialog asks for whatever is missing.
 */
export function parseBibleXml(text: string): ParsedBible {
  const root = parseXml(text)
  const r = lower(root)
  if (r === 'xmlbible') return parseZefania(text)
  if (r === 'osis') return parseMarked(root, 'osis')
  if (r === 'usfx') return parseMarked(root, 'usfx')
  const kidNames = new Set(root.children.filter(isNode).map(lower))
  if (r === 'bible' && kidNames.has('b')) return parseOpenSong(root)
  let hasBook = false
  const look = (n: XNode, d: number) => { if (hasBook || d > 3) return; for (const k of n.children.filter(isNode)) { if (lower(k) === 'book') { hasBook = true; return } look(k, d + 1) } }
  look(root, 0)
  if (hasBook) return parseBookChapterVerse(root)
  throw new Error('This XML file is not a Bible format CueDeck can read. Supported: Zefania, OSIS, USFX, OpenSong and Holy Bible XML (Beblia).')
}

/** Paragraph markers whose text is not Bible text: titles, headings, introductions, references, comments. */
const USFM_SKIP = /^(id|ide|h|toc\d*|toca\d*|mt\d*|mte\d*|ms\d*|mr|s\d*|sr|r|d|rem|sts|cl|cd|imt\d*|imte\d*|is\d*|ip|ipi|ipq|ipr|iq\d*|im|imi|imq|io\d*|ior|iot|iex|ie|ili\d*|ib|periph|usfm|cp|sp|qa|restore|lit)$/

/**
 * USFM, the plain-text format Bible societies (and Paratext) publish, usually one file per book. Several books can be read at
 * once (their text one after another). Footnotes, cross references, headings, introductions and word attributes are left out.
 */
export function parseUsfm(text: string): ParsedBible {
  const c = new Collector()
  const t = text.replace(/\r\n?/g, '\n')
    .replace(/\\(f|fe|x|ef|ex|fig|rq|ca|va|vp)\s[\s\S]*?\\\1\*/g, ' ') // notes and alternate numbers, with their content
    .replace(/\|[^\\\n]*(?=\\\+?[a-z]+\d*\*)/g, '') // \w grace|lemma="…"\w*  →  grace
    .replace(/\\\+?[a-z]+\d*\*/g, '') // closing character markers
  let book: number | null = null, chapter = 0, verse = 0, books = 0, unknown = 0
  let buf: string[] | null = null
  const flush = () => { if (buf && verse > 0 && chapter > 0) c.add(book, chapter, verse, buf.join(' ')); buf = null }
  const parts = t.split(/\\(\+?[a-z]+\d*)(?=[\s\\]|$)/i)
  if (parts.length < 3) throw new Error('This is not a USFM file (it has no \\id, \\c or \\v markers).')
  for (let i = 1; i < parts.length; i += 2) {
    const marker = parts[i].replace(/^\+/, '').toLowerCase()
    const body = parts[i + 1] ?? ''
    if (marker === 'id') {
      flush()
      const code = body.trim().split(/\s+/)[0] ?? ''
      book = codeBook(code); chapter = 0; verse = 0
      if (book === null || book > 66) unknown++; else books++
      continue
    }
    if (marker === 'c') { flush(); chapter = parseInt(body, 10) || 0; verse = 0; continue }
    if (marker === 'v') {
      flush()
      const m = /^\s*(\d+)[a-z]?(?:[-–]\d+[a-z]?)?\s?([\s\S]*)$/.exec(body)
      if (!m) continue
      verse = Number(m[1]); buf = [m[2]]
      continue
    }
    if (USFM_SKIP.test(marker)) { flush(); continue } // a heading ends the verse before it; its own words are skipped
    if (buf) buf.push(body) // \p \q1 \m \wj \nd \add …: the verse goes on
  }
  flush()
  if (!books && !unknown) throw new Error('This USFM file has no \\id line naming its book.')
  c.finish()
  if (unknown) c.warnings.push(`${unknown} book${unknown === 1 ? ' was' : 's were'} not one of the 66 books and ${unknown === 1 ? 'was' : 'were'} left out.`)
  return { meta: { ...EMPTY_META }, verses: c.verses, warnings: c.warnings, needsMeta: true }
}

/** One verse per line: "John 3:16<tab>For God so loved…". The file carries no details, so the operator enters them. */
export function parseVerseLines(text: string): ParsedBible {
  const c = new Collector()
  let bad = 0
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue
    const m = /^\s*(.+?)\s+(\d+)\s*:\s*(\d+)\s*[\t ]+(.+)$/.exec(line)
    if (!m) { bad++; continue }
    c.add(findBook(m[1]), Number(m[2]), Number(m[3]), m[4])
  }
  c.finish()
  if (bad) c.warnings.push(`${bad} line${bad === 1 ? '' : 's'} did not look like “Book 3:16 text” and were skipped.`)
  return { meta: { ...EMPTY_META }, verses: c.verses, warnings: c.warnings, needsMeta: true }
}

export function parseBibleFile(fileName: string, text: string): ParsedBible {
  const ext = fileName.slice(fileName.lastIndexOf('.') + 1).toLowerCase()
  if (ext === 'json') return parseNativeBible(text)
  if (ext === 'xml' || ext === 'osis' || ext === 'usfx' || ext === 'xmm') return parseBibleXml(text)
  if (ext === 'txt' || ext === 'tsv') return parseVerseLines(text)
  if (ext === 'usfm' || ext === 'sfm' || ext === 'ptx') return parseUsfm(text)
  throw new Error('Use a .json (CueDeck), .xml (Zefania, OSIS, USFX, OpenSong or Holy Bible XML), .usfm (one or more books) or .txt (one verse per line) file.')
}

export const bookCount = (verses: BibleVerse[]): number => new Set(verses.map((v) => v.book)).size
export const BOOK_COUNT = BOOKS.length
