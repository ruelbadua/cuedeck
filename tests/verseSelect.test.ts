import { describe, expect, it } from 'vitest'
import { bookTag, chapterSlides, combinedSlide, fitScale, clickVerse, filterBooks, NO_SELECTION, selectionSlides, testamentCounts, verseList, versesInLabel } from '../src/shared/verseSelect'
import { DEFAULT_BIBLE_SETTINGS } from '../src/shared/bibleDefaults'
import { isSlide } from '../src/shared/validate'
import type { BibleVerse } from '../src/shared/types'

const plain = { ctrl: false, shift: false }
const ctrl = { ctrl: true, shift: false }
const shift = { ctrl: false, shift: true }

describe('Click = send, Ctrl+Click = multi, Shift+Click = range', () => {
  it('a plain click picks that verse alone and sends it', () => {
    expect(clickVerse({ verses: [3, 4], anchor: 3 }, 17, plain)).toEqual({ verses: [17], anchor: 17, send: true })
  })
  it('Ctrl+Click adds and removes verses without sending', () => {
    let s = clickVerse(NO_SELECTION, 16, plain)
    s = clickVerse(s, 18, ctrl)
    expect(s).toEqual({ verses: [16, 18], anchor: 18, send: false })
    s = clickVerse(s, 16, ctrl)
    expect(s.verses).toEqual([18])
  })
  it('Shift+Click selects the range from the last click, either direction; Ctrl+Shift adds it', () => {
    let s = clickVerse(NO_SELECTION, 16, plain)
    expect(clickVerse(s, 19, shift)).toEqual({ verses: [16, 17, 18, 19], anchor: 16, send: false })
    expect(clickVerse(s, 13, shift).verses).toEqual([13, 14, 15, 16])
    s = clickVerse(clickVerse(s, 2, ctrl), 4, { ctrl: true, shift: true })
    expect(s.verses).toEqual([2, 3, 4, 16])
    expect(clickVerse(NO_SELECTION, 5, shift)).toEqual({ verses: [5], anchor: 5, send: false }) // no anchor yet: just picks it
  })
  it('writes picked verses compactly', () => {
    expect(verseList([20, 16, 17, 18])).toBe('16–18, 20')
    expect(verseList([3])).toBe('3')
  })
})

describe('books column', () => {
  it('filters by testament and by what is typed', () => {
    expect(filterBooks([], 'new', 'jo')).toEqual([43, 62, 63, 64])
    expect(filterBooks([], 'all', 'jo').slice(0, 3)).toEqual([6, 18, 29]) // Joshua, Job, Joel
    expect(filterBooks([], 'all', '1 jn')).toEqual([62])
    expect(filterBooks([], 'all', '43')).toEqual([43])
    expect(filterBooks([40, 43, 45], 'old', '')).toEqual([])
    expect(testamentCounts([])).toEqual({ all: 66, old: 39, new: 27 })
    expect(testamentCounts([1, 2, 43])).toEqual({ all: 3, old: 2, new: 1 })
  })
  it('tags books in capitals', () => {
    expect([bookTag(43), bookTag(62), bookTag(1)]).toEqual(['JOHN', '1JOHN', 'GEN'])
  })
})

const v = (verse: number, text: string): BibleVerse => ({ book: 43, chapter: 3, verse, text })
const chapter = [v(16, 'For God so loved the world'), v(17, 'For God sent not his Son into the world to condemn the world'), v(18, 'He that believeth on him is not condemned')]

describe('scripture slides from the browser', () => {
  it('makes one slide per verse for a whole chapter, so Next walks verse by verse', () => {
    const c = chapterSlides(chapter, 'KJV', { ...DEFAULT_BIBLE_SETTINGS.options, versesPerSlide: 3 }, 'John 3')
    expect(c.slides).toHaveLength(3)
    expect(c.slides[1].label).toBe('John 3:17 (KJV)')
    expect(c.verseOf[c.first[17]]).toEqual([17])
    expect(c.slides.every((s) => isSlide({ ...s, format: s.format }))).toBe(true)
    expect(new Set(c.slides.map((s) => s.id)).size).toBe(3)
  })
  it('groups picked verses with the operator settings and knows which verses each slide shows', () => {
    const split = selectionSlides(chapter, 'KJV', { ...DEFAULT_BIBLE_SETTINGS.options, combinePicked: false, versesPerSlide: 1 }, 'John 3:16–18')
    expect(split.slides).toHaveLength(3)
    expect(split.verseOf[split.slides[2].id]).toEqual([18])
  })
  it('puts picked verses together on one slide by default, as one paragraph, with the exact reference', () => {
    const s = selectionSlides([chapter[0], chapter[2]], 'KJV', DEFAULT_BIBLE_SETTINGS.options, 'John 3:16, 18')
    expect(s.slides).toHaveLength(1)
    expect(s.verseOf[s.slides[0].id]).toEqual([16, 18])
    const els = s.slides[0].elements!
    expect(els[0].text).toBe('16 For God so loved the world 18 He that believeth on him is not condemned')
    expect(els[1].text).toBe('John 3:16, 18 (KJV)')
    expect(isSlide(s.slides[0])).toBe(true)
  })
  it('shrinks long combined passages to fit, never below 30%, never above the chosen size', () => {
    expect(fitScale(60, 0, 1.25, 100)).toBe(100)
    const long = fitScale(900, 0, 1.25, 100)
    expect(long).toBeLessThan(70)
    expect(long).toBeGreaterThanOrEqual(30)
    expect(fitScale(100000, 0, 1.25, 100)).toBe(30)
    expect(fitScale(1500, 0, 1.25, 100)).toBeLessThan(fitScale(900, 0, 1.25, 100))
    const verses = Array.from({ length: 12 }, (_, i) => v(i + 1, 'And the Word was made flesh, and dwelt among us, full of grace and truth.'))
    const one = combinedSlide(verses, 'KJV', DEFAULT_BIBLE_SETTINGS.options, 'John 3:1–12')
    expect(one.elements![0].format!.fontScale).toBeLessThan(80)
  })
  it('reads verses back from a slide reference', () => {
    expect(versesInLabel('John 3:16–18 (KJV)')).toEqual([16, 17, 18])
    expect(versesInLabel('Jn 3:16')).toEqual([16])
    expect(versesInLabel('nonsense')).toEqual([])
  })
})
