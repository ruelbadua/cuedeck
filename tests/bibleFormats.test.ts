import { describe, expect, it } from 'vitest'
import { parseBibleFile, parseBibleXml } from '../src/shared/bibleImport'
import { isFontName, parseFormatPatch } from '../src/shared/format'

describe('Bible XML formats', () => {
  it('reads OpenSong files (how NIV and NKJV files are often shared)', () => {
    const x = `<?xml version="1.0"?><bible n="New International Version"><b n="Genesis"><c n="1"><v n="1">In the beginning God created the heavens and the earth.</v><v n="2">Now the earth was formless.</v></c></b><b n="John"><c n="3"><v n="16">For God so loved the world…</v></c></b></bible>`
    const p = parseBibleFile('NIV.xml', x)
    expect(p.verses).toHaveLength(3)
    expect(p.verses[2]).toMatchObject({ book: 43, chapter: 3, verse: 16 })
    expect(p.meta.name).toBe('New International Version')
    expect(p.needsMeta).toBe(true)
  })
  it('reads Holy Bible XML (Beblia) with book numbers', () => {
    const x = `<bible translation="English NIV" abbreviation="NIV"><testament name="New"><book number="43"><chapter number="3"><verse number="16">For God so loved</verse><verse number="17">For God did not send</verse></chapter></book></testament></bible>`
    const p = parseBibleXml(x)
    expect(p.verses.map((v) => `${v.book}:${v.chapter}:${v.verse}`)).toEqual(['43:3:16', '43:3:17'])
    expect(p.meta).toMatchObject({ name: 'English NIV', abbreviation: 'NIV' })
    expect(p.needsMeta).toBe(false)
  })
  it('reads OSIS with container verses and with milestones, leaving notes out', () => {
    const x = `<osis xmlns="http://www.bibletechnologies.net/2003/OSIS/namespace"><osisText osisIDWork="WEB"><header><work osisWork="WEB"><title>World English Bible</title></work></header>
      <div type="book" osisID="Gen"><chapter osisID="Gen.1"><verse osisID="Gen.1.1">In the beginning<note>a footnote</note> God created</verse></chapter></div>
      <div type="book" osisID="John"><chapter sID="John.3"/><verse sID="John.3.16" osisID="John.3.16"/>For God so <w lemma="x">loved</w> the world<verse eID="John.3.16"/><verse sID="John.3.17" osisID="John.3.17"/>For God didn’t send<verse eID="John.3.17"/></div></osisText></osis>`
    const p = parseBibleXml(x)
    expect(p.verses.map((v) => [v.book, v.chapter, v.verse, v.text])).toEqual([[1, 1, 1, 'In the beginning God created'], [43, 3, 16, 'For God so loved the world'], [43, 3, 17, 'For God didn’t send']])
    expect(p.meta).toMatchObject({ name: 'World English Bible', abbreviation: 'WEB' })
  })
  it('reads USFX milestones', () => {
    const x = `<usfx><book id="JHN"><h>John</h><c id="3"/><p><v id="16"/>For God so loved the world<f>note</f>.<ve/><v id="17"/>For God did not send<ve/></p></book></usfx>`
    const p = parseBibleXml(x)
    expect(p.verses.map((v) => [v.book, v.chapter, v.verse, v.text])).toEqual([[43, 3, 16, 'For God so loved the world.'], [43, 3, 17, 'For God did not send']])
  })
  it('still reads Zefania and explains unknown XML', () => {
    expect(parseBibleXml('<XMLBIBLE biblename="KJV"><BIBLEBOOK bnumber="1"><CHAPTER cnumber="1"><VERS vnumber="1">In the beginning</VERS></CHAPTER></BIBLEBOOK></XMLBIBLE>').verses).toHaveLength(1)
    expect(() => parseBibleXml('<songs><song/></songs>')).toThrow(/not a Bible format/)
  })
})

describe('font names', () => {
  it('accepts installed fonts but nothing that could break CSS', () => {
    expect(isFontName('Bernard MT Condensed')).toBe(true)
    expect(isFontName('Noto Sans Tamil')).toBe(true)
    expect(isFontName('Comic; evil')).toBe(false)
    expect(isFontName('A"B')).toBe(false)
    expect(isFontName('x{}')).toBe(false)
    expect(parseFormatPatch({ fontFamily: 'Bodoni MT Black' })).toEqual({ fontFamily: 'Bodoni MT Black' })
  })
})
