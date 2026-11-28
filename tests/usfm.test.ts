import { describe, expect, it } from 'vitest'
import { parseBibleFile, parseUsfm } from '../src/shared/bibleImport'

const JHN = String.raw`\id JHN - Sample English Bible
\h John
\toc1 The Good News According to John
\mt1 John
\c 3
\s1 Jesus and Nicodemus
\p
\v 16 \wj For God so \w loved|lemma="agapao"\w* the world,\wj* that he gave his one and only Son,\f + \fr 3:16 \ft Or “only begotten”.\f*
\q1 that whoever believes in him
\q2 should not perish.
\v 17 For God didn’t send his Son\x - \xo 3:17 \xt Luke 9:56\x* into the world to judge.
\s1 A heading between verses
\p
\v 18-19 Combined verses are kept under the first number.
`
const GEN = String.raw`\id GEN
\c 1
\p \v 1 In the beginning God created the heavens and the earth.
\v 2 \add And\add* the earth was formless.`

describe('USFM', () => {
  it('reads verses and leaves out notes, cross references, headings and word attributes', () => {
    const b = parseUsfm(JHN)
    const v = (c: number, n: number) => b.verses.find((x) => x.book === 43 && x.chapter === c && x.verse === n)?.text
    expect(v(3, 16)).toBe('For God so loved the world, that he gave his one and only Son, that whoever believes in him should not perish.')
    expect(v(3, 17)).toBe('For God didn’t send his Son into the world to judge.')
    expect(v(3, 18)).toBe('Combined verses are kept under the first number.')
    expect(b.verses.map((x) => x.text).join(' ')).not.toMatch(/Nicodemus|heading|lemma|Luke 9|begotten|\\/)
    expect(b.needsMeta).toBe(true)
  })
  it('reads several books at once, in canon order', () => {
    const b = parseUsfm(`${JHN}\n${GEN}`)
    expect(b.verses[0]).toEqual({ book: 1, chapter: 1, verse: 1, text: 'In the beginning God created the heavens and the earth.' })
    expect(b.verses[1].text).toBe('And the earth was formless.')
    expect(new Set(b.verses.map((x) => x.book))).toEqual(new Set([1, 43]))
  })
  it('is chosen by file extension, skips books outside the canon and refuses other text', () => {
    expect(parseBibleFile('43JHNWEB.usfm', JHN).verses.length).toBe(3)
    const extra = parseUsfm(`${GEN}\n\\id TOB\n\\c 1\n\\v 1 Tobit text.`)
    expect(extra.warnings.join(' ')).toContain('not one of the 66 books')
    expect(() => parseUsfm('just some words')).toThrow()
    expect(() => parseUsfm('\\c 1\n\\v 1 no book line')).toThrow(/\\id/)
  })
})
