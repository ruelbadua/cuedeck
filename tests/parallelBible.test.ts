import { describe, expect, it } from 'vitest'
import { importBible } from '../src/main/bibleRepo'
import { addItem, createPlaylist } from '../src/main/playlistRepo'
import { DEFAULT_BIBLE_OPTIONS } from '../src/shared/bibleDefaults'
import { parseNativeBible } from '../src/shared/bibleImport'
import { SAMPLE_BIBLE } from '../src/shared/bibleSample'
import { attachParallel, buildScriptureSlides } from '../src/shared/scripture'
import { combinedSlide } from '../src/shared/verseSelect'
import { parseBibleOptions } from '../src/shared/validate'
import type { BibleVerse } from '../src/shared/types'
import { testDb } from './helpers'

const v = (verse: number, text: string, alt?: string): BibleVerse => ({ book: 43, chapter: 3, verse, text, ...(alt ? { alt } : {}) })
const two = { ...DEFAULT_BIBLE_OPTIONS, parallel: 'WEB' }

describe('two translations together', () => {
  it('matches verses by reference', () => {
    const out = attachParallel([v(16, 'a'), v(17, 'b')], [v(17, 'B'), { ...v(16, 'X'), chapter: 4 }])
    expect(out.map((x) => x.alt)).toEqual([undefined, 'B'])
  })
  it('puts the second translation in its own box beside the first, same verses, both in the reference', () => {
    const verses = [v(16, 'For God so loved the world.', 'Car Dieu a tant aimé le monde.'), v(17, 'For God sent not his Son.', 'Dieu n’a pas envoyé son Fils.')]
    const [s] = buildScriptureSlides(verses, 'KJV', two)
    const [a, ref, b] = s.elements!
    expect(a.text).toBe('16 For God so loved the world.\n17 For God sent not his Son.')
    expect(b.text).toBe('16 Car Dieu a tant aimé le monde.\n17 Dieu n’a pas envoyé son Fils.')
    expect(b.id.endsWith('-alt')).toBe(true)
    expect(ref.text).toBe('John 3:16–17 (KJV · WEB)')
    expect(a.y).toBe(b.y); expect(a.x + a.w).toBeLessThan(b.x) // side by side, not overlapping
    expect(a.format?.fontScale).toBe(b.format?.fontScale)
    const [st] = buildScriptureSlides(verses, 'KJV', { ...two, parallelLayout: 'stacked' })
    expect(st.elements![0].x).toBe(st.elements![2].x); expect(st.elements![0].y + st.elements![0].h).toBeLessThan(st.elements![2].y)
  })
  it('never splits a long verse, so both sides stay in step; without a second text it is a normal slide', () => {
    const long = 'word '.repeat(120).trim()
    expect(buildScriptureSlides([v(1, long, long)], 'KJV', two)).toHaveLength(1)
    expect(buildScriptureSlides([v(1, long)], 'KJV', two).length).toBeGreaterThan(1)
    expect(buildScriptureSlides([v(1, 'short', 'kurz')], 'KJV', DEFAULT_BIBLE_OPTIONS)[0].elements).toHaveLength(2)
  })
  it('combined picked verses flow in both boxes, and with the reference hidden the second box is still the second translation', () => {
    const s = combinedSlide([v(16, 'One.', 'Un.'), v(18, 'Two.', 'Deux.')], 'KJV', { ...two, showReference: false }, 'John 3:16, 18')
    expect(s.elements!.map((e) => e.text)).toEqual(['16 One. 18 Two.', '16 Un. 18 Deux.'])
    expect(s.text).toBe('16 One. 18 Two.\n\n16 Un. 18 Deux.')
  })
  it('saved options keep the second translation; a service item shows both', async () => {
    expect(parseBibleOptions({ ...two, parallelLayout: 'stacked' })).toMatchObject({ parallel: 'WEB', parallelLayout: 'stacked' })
    expect(parseBibleOptions({ ...two, parallel: 'bad name' })).toBeNull()
    const db = testDb()
    const p = parseNativeBible(JSON.stringify(SAMPLE_BIBLE))
    await importBible(db, p.meta, p.verses)
    await importBible(db, { ...p.meta, abbreviation: 'UPPER', name: 'Shouting version' }, p.verses.map((x) => ({ ...x, text: x.text.toUpperCase() })))
    const pl = createPlaylist(db, { name: 'Svc', eventName: '', serviceDate: null, isTemplate: false })
    const item = addItem(db, pl.id, { type: 'bible', translation: 'KJVS', reference: 'Psalm 23:1', options: { ...DEFAULT_BIBLE_OPTIONS, parallel: 'UPPER' } }).items[0]
    const els = item.slides[0].elements!
    expect(els[2].text).toBe(els[0].text.toUpperCase())
    expect(els[1].text).toBe('Psalm 23:1 (KJVS · UPPER)')
    // The second translation removed: the item still shows the first.
    db.prepare("DELETE FROM bible_translations WHERE abbreviation = 'UPPER'").run()
    const again = addItem(db, pl.id, { type: 'bible', translation: 'KJVS', reference: 'Psalm 23:1', options: { ...DEFAULT_BIBLE_OPTIONS, parallel: 'UPPER' } }).items[1]
    expect(again.missing).toBe(false)
    expect(again.slides[0].elements).toHaveLength(2)
  })
})
