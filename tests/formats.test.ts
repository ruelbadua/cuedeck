import { describe, expect, it } from 'vitest'
import { DEFAULT_FORMAT, parseFormat, parseFormatPatch, resolveFormat, sanitizeFormat } from '../src/shared/format'
import { History } from '../src/shared/history'
import { exportPlaylistNative, exportSongsNative, parsePlaylistNative, parseSongsNative, safeFileName } from '../src/shared/nativeFormat'
import { parseOpenLyrics, toOpenLyrics } from '../src/shared/openlyrics'
import { decodeEntities, parseXml, textOf } from '../src/shared/xml'
import { song } from './helpers'

describe('text format', () => {
  it('validates full formats and patches', () => {
    expect(parseFormat(DEFAULT_FORMAT)).not.toBeNull()
    expect(parseFormat({ fontScale: 120 })).toBeNull() // not complete
    expect(parseFormatPatch({ fontScale: 120 })).toEqual({ fontScale: 120 })
    expect(parseFormatPatch({ fontScale: 9999 })).toBeNull()
    expect(parseFormatPatch({ fontFamily: 'Comic; evil' })).toBeNull()
    expect(parseFormatPatch({ color: 'red' })).toBeNull()
    expect(parseFormatPatch({ nope: 1 })).toBeNull()
    expect(parseFormatPatch([])).toBeNull()
  })
  it('resolves overrides and repairs damaged stored data', () => {
    expect(resolveFormat(DEFAULT_FORMAT, { align: 'left' }).align).toBe('left')
    expect(resolveFormat(DEFAULT_FORMAT, null)).toEqual(DEFAULT_FORMAT)
    const fixed = sanitizeFormat({ fontScale: 130, align: 'sideways', color: 'nope' })
    expect(fixed.fontScale).toBe(130)
    expect(fixed.align).toBe('center')
    expect(fixed.color).toBe('#ffffff')
    expect(sanitizeFormat('garbage')).toEqual(DEFAULT_FORMAT)
  })
})

describe('history', () => {
  it('undoes and redoes, and a new change clears redo', () => {
    const h = new History<number>()
    h.record(1, null, 0); h.record(2, null, 5000)
    expect(h.undo(3)).toBe(2)
    expect(h.undo(2)).toBe(1)
    expect(h.undo(1)).toBeNull()
    expect(h.redo(1)).toBe(2)
    expect(h.canRedo).toBe(true)
    h.record(9, null, 9000)
    expect(h.canRedo).toBe(false)
  })
  it('collapses rapid edits with the same key into one step', () => {
    const h = new History<string>(100, 1000)
    h.record('a', 'title', 0); h.record('ab', 'title', 300); h.record('abc', 'title', 600)
    expect(h.undo('abcd')).toBe('a')
    expect(h.undo('a')).toBeNull()
  })
  it('caps its size', () => {
    const h = new History<number>(3)
    for (let i = 0; i < 10; i++) h.record(i, null, i * 5000)
    let n = 0
    let cur = 10
    for (let v = h.undo(cur); v !== null; v = h.undo(cur)) { cur = v; n++ }
    expect(n).toBe(3)
  })
})

describe('xml reader', () => {
  it('parses elements, attributes, entities, CDATA and comments', () => {
    const r = parseXml('<?xml version="1.0"?><!-- c --><a x="1 &amp; 2" y=\'q\'><b>hi &lt;there&gt; &#65;</b><c/><![CDATA[<raw>]]></a>')
    expect(r.name).toBe('a')
    expect(r.attrs.x).toBe('1 & 2')
    expect(textOf(r)).toBe('hi <there> A<raw>')
  })
  it('strips namespace prefixes', () => {
    expect(parseXml('<ol:song xmlns:ol="u"><ol:x/></ol:song>').name).toBe('song')
  })
  it('never expands custom entities (no XXE)', () => {
    const r = parseXml('<!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]><x>&e;</x>')
    expect(textOf(r)).toBe('&e;')
  })
  it('rejects malformed documents', () => {
    expect(() => parseXml('<a><b></a>')).toThrow()
    expect(() => parseXml('<a>')).toThrow()
    expect(() => parseXml('text only')).toThrow()
    expect(() => parseXml('<a/><b/>')).toThrow()
    expect(() => parseXml('<a>' .repeat(150))).toThrow()
  })
  it('decodes numeric entities safely', () => {
    expect(decodeEntities('&#x41;&#66;&#0;&#99999999;')).toBe('AB&#0;&#99999999;')
  })
})

const OL = `<?xml version="1.0" encoding="UTF-8"?>
<song xmlns="http://openlyrics.info/namespace/2009/song" version="0.8" createdIn="Other 1.0">
  <properties>
    <titles><title lang="en">Sample Hymn</title><title>Alt title</title></titles>
    <authors><author>A. Writer</author><author>B. Composer</author></authors>
    <copyright>Public domain</copyright>
    <ccliNo>12345</ccliNo>
    <verseOrder>v1 c v2 c</verseOrder>
    <themes><theme>Grace</theme><theme>Praise</theme></themes>
  </properties>
  <lyrics>
    <verse name="v1"><lines>First <chord name="G"/>line<br/>Second line</lines></verse>
    <verse name="c"><lines part="a">Chorus <tag name="i">one</tag></lines><lines part="b">Chorus two</lines></verse>
    <verse name="v2"><lines>Third line<br/>Fourth line &amp; more</lines></verse>
  </lyrics>
</song>`

describe('OpenLyrics', () => {
  it('imports metadata, verse order, chords, tags, and entities', () => {
    const { song: s, warnings } = parseOpenLyrics(OL)
    expect(warnings).toEqual([])
    expect(s.title).toBe('Sample Hymn')
    expect(s.author).toBe('A. Writer, B. Composer')
    expect(s.copyright).toBe('Public domain')
    expect(s.ccliNumber).toBe('12345')
    expect(s.tags).toBe('Grace, Praise')
    expect(s.sections.map((x) => x.label)).toEqual(['Verse 1', 'Chorus', 'Verse 2', 'Chorus'])
    expect(s.sections[0].slides[0].body).toBe('First [G]line\nSecond line')
    expect(s.sections[1].slides.map((x) => x.body)).toEqual(['Chorus one', 'Chorus two'])
    expect(s.sections[2].slides[0].body).toBe('Third line\nFourth line & more')
    const ids = s.sections.flatMap((x) => [x.id, ...x.slides.map((y) => y.id)])
    expect(new Set(ids).size).toBe(ids.length) // repeated chorus gets fresh ids
    expect(s.originalImport).toBe(OL)
  })
  it('falls back to document order and reports problems', () => {
    const { song: s, warnings } = parseOpenLyrics(OL.replace('<verseOrder>v1 c v2 c</verseOrder>', '<verseOrder>v1 zz</verseOrder>'))
    expect(s.sections.map((x) => x.label)).toEqual(['Verse 1'])
    expect(warnings.length).toBe(1)
    const none = parseOpenLyrics(OL.replace(/<verseOrder>.*<\/verseOrder>/, ''))
    expect(none.song.sections.map((x) => x.label)).toEqual(['Verse 1', 'Chorus', 'Verse 2'])
  })
  it('rejects files that are not usable songs', () => {
    expect(() => parseOpenLyrics('<other/>')).toThrow()
    expect(() => parseOpenLyrics('<song><properties/><lyrics><verse name="v1"><lines>x</lines></verse></lyrics></song>')).toThrow()
    expect(() => parseOpenLyrics('<song><properties><titles><title>T</title></titles></properties></song>')).toThrow()
    expect(() => parseOpenLyrics('not xml at all')).toThrow()
  })
  it('splits long pages by the max-lines setting without losing lines', () => {
    const lines = Array.from({ length: 9 }, (_, i) => `l${i}`).join('<br/>')
    const { song: s } = parseOpenLyrics(`<song><properties><titles><title>T</title></titles></properties><lyrics><verse name="v1"><lines>${lines}</lines></verse></lyrics></song>`, 4)
    expect(s.sections[0].slides.map((x) => x.body).join('\n').split('\n')).toHaveLength(9)
    expect(s.sections[0].slides.length).toBeGreaterThan(1)
  })
  it('round-trips our own export', () => {
    const original = song({ title: 'Fish & Chips <test>', copyright: '(c) 2026', ccliNumber: '777', tags: 'one, two', author: 'Me' })
    const xml = toOpenLyrics(original, '0.1.0', new Date('2026-01-02T03:04:05Z'))
    expect(xml).toContain('modifiedDate="2026-01-02T03:04:05"')
    const back = parseOpenLyrics(xml).song
    expect(back.title).toBe(original.title)
    expect(back.author).toBe('Me')
    expect(back.tags).toBe('one, two')
    expect(back.ccliNumber).toBe('777')
    expect(back.sections.map((x) => [x.label, x.slides.map((y) => y.body)])).toEqual(
      original.sections.map((x) => [x.label, x.slides.map((y) => y.body)]))
  })
})

describe('native files', () => {
  it('round-trips songs losslessly, including formatting', () => {
    const s = song({ format: { ...DEFAULT_FORMAT, fontScale: 140, align: 'left' }, originalImport: 'raw' })
    s.sections[0].slides[0].format = { color: '#ff0000' }
    const keyed = parseSongsNative(exportSongsNative([{ ...s, key: 'G', stageKey: 'A', chordMode: 'numbers' }]))[0]
    expect(keyed).toMatchObject({ key: 'G', stageKey: 'A', chordMode: 'numbers' })
    expect(parseSongsNative(exportSongsNative([s]))[0]).not.toHaveProperty('key')
    const back = parseSongsNative(exportSongsNative([s]))
    expect(back).toEqual([s])
  })
  it('rejects wrong, damaged, newer and invalid files with clear messages', () => {
    expect(() => parseSongsNative('{nope')).toThrow()
    expect(() => parseSongsNative(JSON.stringify({ format: 'other', version: 1 }))).toThrow()
    expect(() => parseSongsNative(JSON.stringify({ format: 'worship-presenter/songs', version: 99, songs: [] }))).toThrow()
    expect(() => parseSongsNative(JSON.stringify({ format: 'worship-presenter/songs', version: 1, songs: [{ title: '' }] }))).toThrow()
  })
  it('round-trips a playlist and validates items', () => {
    const meta = { name: 'Svc', eventName: 'E', serviceDate: '2026-11-01', isTemplate: false }
    const text = exportPlaylistNative(meta, [
      { type: 'song', song: song(), notes: 'cue' }, { type: 'slide', title: 'Welcome', text: 'Hi', background: '#112233', notes: '' }
    ])
    const back = parsePlaylistNative(text)
    expect(back.playlist).toEqual(meta)
    expect(back.items).toHaveLength(2)
    expect(() => parsePlaylistNative(text.replace('"slide"', '"bogus"'))).toThrow()
  })
  it('makes safe Windows file names', () => {
    expect(safeFileName('A/B: C?*')).toBe('AB C')
    expect(safeFileName('CON')).toBe('_CON')
    expect(safeFileName('   ')).toBe('song')
    expect(safeFileName('name. ')).toBe('name')
  })
})

describe('OpenLyrics repeats', () => {
  it('writes a repeated chorus once and repeats it in the verse order', () => {
    const s = parseOpenLyrics(OL).song // v1 c v2 c
    const xml = toOpenLyrics(s)
    expect((xml.match(/<verse /g) ?? []).length).toBe(3)
    expect(xml).toContain('<verseOrder>v1 c v2 c</verseOrder>')
    const back = parseOpenLyrics(xml).song
    expect(back.sections.map((x) => x.label)).toEqual(['Verse 1', 'Chorus', 'Verse 2', 'Chorus'])
    expect(back.sections.map((x) => x.slides.map((y) => y.body))).toEqual(s.sections.map((x) => x.slides.map((y) => y.body)))
  })
})

describe('OpenLyrics chords and second language', () => {
  it('writes chords as chord marks and the second language as its own verse, and reads both back', () => {
    const src = song({ language: 'en', sections: [
      { id: 'a', kind: 'verse', label: 'Verse 1', slides: [
        { id: 'a1', body: '[G]Amazing grace how [C]sweet', alt: 'Sublime gracia', background: null, media: null, format: null },
        { id: 'a2', body: 'That saved a wretch', background: null, media: null, format: null },
        { id: 'a3', body: 'I once was lost', alt: 'Perdido estaba', background: null, media: null, format: null }] },
      { id: 'b', kind: 'chorus', label: 'Chorus', slides: [{ id: 'b1', body: 'My chains are gone', background: null, media: null, format: null }] }] })
    const xml = toOpenLyrics(src)
    expect(xml).toContain('<lines><chord name="G"/>Amazing grace how <chord name="C"/>sweet</lines>')
    expect(xml).toContain('<verse name="v1" lang="en">')
    expect(xml).toContain('<verse name="v1" lang="und">')
    expect(xml).not.toContain('<verse name="c" lang="und">') // no translation, no extra verse
    const back = parseOpenLyrics(xml).song
    expect(back.sections[0].slides.map((s) => [s.body, s.alt ?? ''])).toEqual([
      ['[G]Amazing grace how [C]sweet', 'Sublime gracia'], ['That saved a wretch', ''], ['I once was lost', 'Perdido estaba']])
    expect(back.sections[1].slides[0].alt).toBeUndefined()
  })
  it('reads OpenLyrics 0.9 chords and keeps only two languages', () => {
    const xml = `<?xml version="1.0"?><song xmlns="http://openlyrics.info/namespace/2009/song" version="0.9"><properties><titles><title lang="de">Lied</title></titles></properties><lyrics>
      <verse name="v1" lang="en"><lines>Hello world</lines></verse>
      <verse name="v1" lang="de"><lines><chord root="D" structure="m7">Hal</chord>lo Welt</lines></verse>
      <verse name="v1" lang="en"><lines>Hello world</lines></verse>
      <verse name="v1" lang="fr"><lines>Bonjour</lines></verse></lyrics></song>`
    const { song: s, warnings } = parseOpenLyrics(xml)
    expect(s.sections[0].slides[0].body).toBe('[Dm7]Hallo Welt') // the title's language is the main one
    expect(s.sections[0].slides[0].alt).toBe('Hello world')
    expect(warnings.join(' ')).toContain('fr')
  })
})
