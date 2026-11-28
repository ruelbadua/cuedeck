import { describe, expect, it } from 'vitest'
import { booksIn, chapterCounts, cleanIncomplete, deleteTranslation, getPassage, getTranslation, importBible, listTranslations, searchVerses } from '../src/main/bibleRepo'
import { BOOKS, findBook, normalizeBookName } from '../src/shared/bibleBooks'
import { DEFAULT_BIBLE_OPTIONS } from '../src/shared/bibleDefaults'
import { bookCount, parseBibleFile, parseNativeBible, parseVerseLines, parseZefania, validateMeta } from '../src/shared/bibleImport'
import { formatReference, parseReference, referenceForVerses, type RefResult } from '../src/shared/bibleRef'
import { SAMPLE_BIBLE } from '../src/shared/bibleSample'
import { buildScriptureSlides, splitText } from '../src/shared/scripture'
import { parseBibleSettings, parseNewItem, validateSetting } from '../src/shared/validate'
import { testDb } from './helpers'

const ref = (s: string) => { const r: RefResult = parseReference(s); if (!r.ok) throw new Error(r.error); return r.ref }

describe('books', () => {
  it('knows 66 books and many spellings', () => {
    expect(BOOKS).toHaveLength(66)
    expect(findBook('John')).toBe(43)
    for (const s of ['Jn', 'jhn', 'JOHN']) expect(findBook(s)).toBe(43)
    for (const s of ['1 John', 'I John', '1st John', 'first john', '1john', '1 Jn', '1 Joh']) expect(findBook(s)).toBe(62)
    expect(findBook('Ps.')).toBe(19)
    expect(findBook('Psalm')).toBe(19)
    expect(findBook('Song of Songs')).toBe(22)
    expect(findBook('Rev')).toBe(66)
    expect(findBook('Revelations')).toBe(66)
    expect(findBook('Jud')).toBe(65)
    expect(findBook('Judg')).toBe(7)
    expect(findBook('The Book of Genesis')).toBe(1)
    expect(findBook('2 Kgs')).toBe(12)
    expect(findBook('nonsense')).toBeNull()
    expect(normalizeBookName('  III   John ')).toBe('3 john')
  })
  it('every book has a unique name and is found by its own name and abbreviation', () => {
    expect(new Set(BOOKS.map((b) => b.name)).size).toBe(66)
    for (const b of BOOKS) { expect(findBook(b.name)).toBe(b.n); expect(findBook(b.abbr)).toBe(b.n) }
  })
})

describe('reference parsing', () => {
  it('reads verses, ranges, chapters and lists', () => {
    expect(ref('John 3:16')).toEqual({ book: 43, ranges: [{ c1: 3, v1: 16, c2: 3, v2: 16 }] })
    expect(ref('Jn 3:16-18').ranges).toEqual([{ c1: 3, v1: 16, c2: 3, v2: 18 }])
    expect(ref('Jn 3:16–18').ranges).toEqual([{ c1: 3, v1: 16, c2: 3, v2: 18 }]) // en dash
    expect(ref('1 Cor 13').ranges).toEqual([{ c1: 13, v1: 1, c2: 13, v2: 999 }])
    expect(ref('1Cor13:4-7')).toEqual({ book: 46, ranges: [{ c1: 13, v1: 4, c2: 13, v2: 7 }] })
    expect(ref('Gen 1:1-2:3').ranges).toEqual([{ c1: 1, v1: 1, c2: 2, v2: 3 }])
    expect(ref('Ps 1-3').ranges).toEqual([{ c1: 1, v1: 1, c2: 3, v2: 999 }])
    expect(ref('John 3:16,18-20').ranges).toEqual([{ c1: 3, v1: 16, c2: 3, v2: 16 }, { c1: 3, v1: 18, c2: 3, v2: 20 }])
    expect(ref('Rom 8; 12').ranges.map((r) => r.c1)).toEqual([8, 12])
    expect(ref('Ps 1,3').ranges.map((r) => r.c1)).toEqual([1, 3])
    expect(ref('  psalm 23 ').book).toBe(19)
  })
  it('explains what is wrong', () => {
    const err = (s: string) => { const r = parseReference(s); return r.ok ? '' : r.error }
    expect(err('John')).toContain('Add a chapter')
    expect(err('Foo 3:1')).toContain('not a book')
    expect(err('John 3:5-2')).toContain('before')
    expect(err('John 0:1')).toContain('out of range')
    expect(err('John 3:16-')).not.toBe('')
    expect(err('')).not.toBe('')
    expect(err('John 3:1,,2')).not.toBe('')
  })
  it('formats references neatly', () => {
    expect(formatReference(ref('John 3:16'))).toBe('John 3:16')
    expect(formatReference(ref('jn 3:16-18'))).toBe('John 3:16–18')
    expect(formatReference(ref('1 cor 13'))).toBe('1 Corinthians 13')
    expect(formatReference(ref('Gen 1:1-2:3'))).toBe('Genesis 1:1–2:3')
    expect(formatReference(ref('ps 1-3'))).toBe('Psalms 1–3')
    expect(formatReference(ref('ps 23'))).toBe('Psalm 23')
    expect(formatReference(ref('ps 23:1-3'))).toBe('Psalm 23:1–3')
    expect(formatReference(ref('ps 23:1-3'), 'short')).toBe('Ps 23:1–3')
    expect(formatReference(ref('John 3:16,18-20'))).toBe('John 3:16, 18–20')
    expect(formatReference(ref('Rom 8; 12'))).toBe('Romans 8; 12')
    expect(formatReference(ref('Revelation 21:1'), 'short')).toBe('Rev 21:1')
  })
  it('formatting and parsing agree', () => {
    for (const s of ['John 3:16', 'John 3:16-18', 'Genesis 1:1-2:3', 'Psalms 1-3', 'John 3:16, 18-20', 'Romans 8; 12', '1 Corinthians 13:4-7']) {
      expect(ref(formatReference(ref(s)))).toEqual(ref(s))
    }
  })
  it('labels the verses actually shown', () => {
    const v = (chapter: number, verse: number) => ({ book: 43, chapter, verse, text: 't' })
    expect(referenceForVerses([v(3, 16), v(3, 17)], 'full')).toBe('John 3:16–17')
    expect(referenceForVerses([v(3, 16), v(3, 18)], 'full')).toBe('John 3:16, 18')
    expect(referenceForVerses([v(3, 16)], 'short')).toBe('John 3:16')
    expect(referenceForVerses([], 'full')).toBe('')
  })
})

describe('scripture slides', () => {
  const words = (s: string) => s.replace(/\s+/g, ' ').trim().split(' ')
  it('splits long text without losing a word', () => {
    const long = 'In the beginning God created the heaven and the earth. And the earth was without form, and void; and darkness was upon the face of the deep, and the Spirit of God moved upon the face of the waters. And God said, Let there be light: and there was light.'
    for (const max of [40, 80, 120, 500]) {
      const parts = splitText(long, max)
      expect(parts.every((p) => p.length <= max)).toBe(true)
      expect(words(parts.join(' '))).toEqual(words(long))
    }
    expect(splitText('short', 100)).toEqual(['short'])
    expect(splitText('a'.repeat(250), 100).join('')).toBe('a'.repeat(250)) // no spaces: hard split
  })
  const verses = [1, 2, 3, 4, 5].map((n) => ({ book: 43, chapter: 3, verse: 15 + n, text: `Verse number ${15 + n} has a few words in it.` }))
  it('groups verses and labels each slide with its own reference', () => {
    const s = buildScriptureSlides(verses, 'KJV', { ...DEFAULT_BIBLE_OPTIONS, versesPerSlide: 2, maxChars: 500 })
    expect(s).toHaveLength(3)
    expect(s.map((x) => x.label)).toEqual(['John 3:16–17 (KJV)', 'John 3:18–19 (KJV)', 'John 3:20 (KJV)'])
    expect(s[0].elements).toHaveLength(2)
    expect(s[0].elements![0].text).toBe('16 Verse number 16 has a few words in it.\n17 Verse number 17 has a few words in it.')
    expect(s[0].elements![1].text).toBe('John 3:16–17 (KJV)')
    expect(new Set(s.map((x) => x.id)).size).toBe(3)
  })
  it('honours the options for numbers, reference, style and translation', () => {
    const o = { ...DEFAULT_BIBLE_OPTIONS, versesPerSlide: 1, showVerseNumbers: false, showReference: false }
    const s = buildScriptureSlides(verses.slice(0, 1), 'KJV', o)
    expect(s[0].elements).toHaveLength(1)
    expect(s[0].elements![0].text).toBe('Verse number 16 has a few words in it.')
    const t = buildScriptureSlides(verses.slice(0, 1), 'KJV', { ...DEFAULT_BIBLE_OPTIONS, referenceStyle: 'short', showTranslation: false })
    expect(t[0].label).toBe('John 3:16')
  })
  it('splits a verse longer than the limit across slides and keeps every word', () => {
    const big = { book: 1, chapter: 1, verse: 1, text: 'word '.repeat(120).trim() }
    const s = buildScriptureSlides([big, { ...big, verse: 2, text: 'second verse' }], 'X', { ...DEFAULT_BIBLE_OPTIONS, versesPerSlide: 3, maxChars: 150 })
    expect(s.length).toBeGreaterThan(3)
    const all = s.map((x) => x.elements![0].text).join(' ').replace(/\b[12] /g, '')
    expect(words(all)).toEqual(words(`${big.text} second verse`))
    expect(s.every((x) => x.elements![0].text.length <= 160)).toBe(true)
  })
})

describe('Bible import formats', () => {
  it('reads the native format, including sparse chapters', () => {
    const p = parseNativeBible(JSON.stringify(SAMPLE_BIBLE))
    expect(p.meta.abbreviation).toBe('KJVS')
    expect(p.verses.length).toBe(39)
    expect(p.verses[0]).toMatchObject({ book: 1, chapter: 1, verse: 1 })
    expect(p.verses.find((v) => v.book === 43 && v.chapter === 3 && v.verse === 16)?.text).toContain('God so loved the world')
    expect(bookCount(p.verses)).toBe(10)
    const arr = parseNativeBible(JSON.stringify({ format: 'worship-presenter/bible', version: 1, translation: {}, books: [{ book: 'Genesis', chapters: [['a', 'b'], ['c']] }] }))
    expect(arr.verses.map((v) => `${v.chapter}:${v.verse}`)).toEqual(['1:1', '1:2', '2:1'])
  })
  it('reads Zefania XML', () => {
    const xml = `<?xml version="1.0"?><XMLBIBLE biblename="Test Bible"><INFORMATION><title>Test Bible</title><identifier>TB</identifier><language>en</language><rights>Public domain</rights></INFORMATION>
      <BIBLEBOOK bnumber="43" bname="John"><CHAPTER cnumber="3"><VERS vnumber="16">For God <STYLE x="1">so</STYLE> loved</VERS><VERS vnumber="17">Second</VERS></CHAPTER></BIBLEBOOK>
      <BIBLEBOOK bnumber="70"><CHAPTER cnumber="1"><VERS vnumber="1">Outside the canon</VERS></CHAPTER></BIBLEBOOK></XMLBIBLE>`
    const p = parseZefania(xml)
    expect(p.verses.map((v) => v.text)).toEqual(['For God so loved', 'Second'])
    expect(p.meta).toMatchObject({ abbreviation: 'TB', name: 'Test Bible', copyright: 'Public domain' })
    expect(p.warnings.join(' ')).toContain('outside the 66-book canon')
  })
  it('reads one-verse-per-line text and tells the operator to fill in the details', () => {
    const p = parseVerseLines('# comment\nJohn 3:16\tFor God so loved\nJn 3:17 Second verse\nnot a verse line\nJohn 3:16\tduplicate\nFoo 1:1\tunknown book')
    expect(p.verses.map((v) => v.verse)).toEqual([16, 17])
    expect(p.needsMeta).toBe(true)
    expect(p.warnings.length).toBeGreaterThanOrEqual(2)
  })
  it('rejects files that are not usable, with clear reasons', () => {
    expect(() => parseNativeBible('{bad')).toThrow()
    expect(() => parseNativeBible(JSON.stringify({ format: 'other' }))).toThrow()
    expect(() => parseNativeBible(JSON.stringify({ format: 'worship-presenter/bible', version: 9, books: [] }))).toThrow()
    expect(() => parseNativeBible(JSON.stringify({ format: 'worship-presenter/bible', version: 1, books: [] }))).toThrow()
    expect(() => parseZefania('<other/>')).toThrow()
    expect(() => parseVerseLines('nothing here')).toThrow()
    expect(() => parseBibleFile('x.pdf', '')).toThrow()
  })
  it('validates the details the operator provides', () => {
    const ok = { abbreviation: 'KJV', name: 'King James', language: 'en', copyright: '', license: '' }
    expect(validateMeta(ok)).toBeNull()
    expect(validateMeta({ ...ok, abbreviation: 'bad name!' })).not.toBeNull()
    expect(validateMeta({ ...ok, name: ' ' })).not.toBeNull()
  })
})

describe('Bible library', () => {
  const sample = () => parseNativeBible(JSON.stringify(SAMPLE_BIBLE))
  const loaded = async () => { const db = testDb(); const p = sample(); await importBible(db, p.meta, p.verses, 7); return db }
  it('imports in chunks and lists the translation', async () => {
    const db = await loaded()
    const t = listTranslations(db)
    expect(t).toHaveLength(1)
    expect(t[0].abbreviation).toBe('KJVS')
    expect(t[0].verseCount).toBe(sample().verses.length)
    expect(getTranslation(db, 'kjvs')?.name).toContain('King James')
  })
  it('finds passages, ranges across chapters, and reports what is missing', async () => {
    const db = await loaded()
    const john = getPassage(db, 'KJVS', ref('John 3:16-17'))
    expect(john.reference).toBe('John 3:16–17')
    expect(john.verses.map((v) => v.verse)).toEqual([16, 17])
    expect(john.missing).toEqual([])
    const part = getPassage(db, 'KJVS', ref('John 3:16-19'))
    expect(part.verses).toHaveLength(2)
    expect(part.missing).toEqual(['John 3:18, 19'])
    const none = getPassage(db, 'KJVS', ref('Jude 1:3'))
    expect(none.verses).toEqual([])
    expect(none.missing).toEqual(['Jude 1:3'])
    expect(getPassage(db, 'KJVS', ref('Psalm 23')).verses).toHaveLength(6)
    expect(getPassage(db, 'KJVS', ref('John 1:4-3:16')).verses.map((v) => `${v.chapter}:${v.verse}`)).toEqual(['1:4', '1:5', '3:16'])
    expect(getPassage(db, 'KJVS', ref('John 3:16,1:1')).verses).toHaveLength(2)
    expect(() => getPassage(db, 'NOPE', ref('John 3:16'))).toThrow()
  })
  it('lists books, chapters and searches by words', async () => {
    const db = await loaded()
    expect(booksIn(db, 'KJVS')).toEqual([1, 19, 20, 23, 24, 40, 43, 45, 46, 50])
    expect(chapterCounts(db, 'KJVS', 43)).toEqual([{ chapter: 1, verses: 5 }, { chapter: 3, verses: 17 }])
    expect(searchVerses(db, 'KJVS', 'shepherd')[0].reference).toBe('Psalm 23:1')
    expect(searchVerses(db, 'KJVS', 'loved world').map((h) => h.reference)).toEqual(['John 3:16'])
    expect(searchVerses(db, 'KJVS', '100%')).toEqual([])
    expect(searchVerses(db, 'KJVS', '   ')).toEqual([])
  })
  it('refuses a duplicate name, and an import that fails leaves nothing behind', async () => {
    const db = await loaded()
    const p = sample()
    await expectRejects(() => importBible(db, p.meta, p.verses))
    const bad = { ...p.meta, abbreviation: 'BAD' }
    await expectRejects(() => importBible(db, bad, [{ book: 99, chapter: 1, verse: 1, text: 'x' }]))
    expect(listTranslations(db).map((t) => t.abbreviation)).toEqual(['KJVS'])
    expect((db.prepare("SELECT COUNT(*) AS n FROM bible_translations WHERE abbreviation = 'BAD'").get() as { n: number }).n).toBe(0)
  })
  it('hides and cleans up interrupted imports, and deleting a translation removes its verses', async () => {
    const db = await loaded()
    db.prepare("INSERT INTO bible_translations(abbreviation, name, complete) VALUES ('HALF', 'Half', 0)").run()
    expect(listTranslations(db).map((t) => t.abbreviation)).toEqual(['KJVS'])
    expect(cleanIncomplete(db)).toBe(1)
    deleteTranslation(db, listTranslations(db)[0].id)
    expect((db.prepare('SELECT COUNT(*) AS n FROM bible_verses').get() as { n: number }).n).toBe(0)
  })
})

describe('Bible settings and playlist items', () => {
  it('validates settings', () => {
    const good = { translation: 'KJV', recents: [{ translation: 'KJV', reference: 'John 3:16' }], options: DEFAULT_BIBLE_OPTIONS }
    expect(parseBibleSettings(good)).not.toBeNull()
    expect(parseBibleSettings({ ...good, translation: 'bad name' })).toBeNull()
    expect(parseBibleSettings({ ...good, options: { ...DEFAULT_BIBLE_OPTIONS, versesPerSlide: 99 } })).toBeNull()
    expect(parseBibleSettings({ ...good, recents: Array(21).fill(good.recents[0]) })).toBeNull()
    expect(validateSetting('bible', good).ok).toBe(true)
    expect(validateSetting('bible', {}).ok).toBe(false)
  })
  it('validates Bible and presentation playlist items', () => {
    const ok = { type: 'bible', translation: 'KJV', reference: 'John 3:16', options: DEFAULT_BIBLE_OPTIONS }
    expect(parseNewItem(ok).ok).toBe(true)
    expect(parseNewItem({ ...ok, reference: 'Nonsense 99' }).ok).toBe(false)
    expect(parseNewItem({ ...ok, translation: 'no spaces allowed' }).ok).toBe(false)
    expect(parseNewItem({ type: 'presentation', presentationId: 4 }).ok).toBe(true)
    expect(parseNewItem({ type: 'presentation', presentationId: 0 }).ok).toBe(false)
  })
})

async function expectRejects(fn: () => Promise<unknown>): Promise<void> {
  let threw = false
  try { await fn() } catch { threw = true }
  expect(threw).toBe(true)
}
