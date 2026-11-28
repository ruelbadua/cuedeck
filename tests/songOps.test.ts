import { describe, expect, it } from 'vitest'
import { applyBackground, deleteSection, deleteSlide, duplicateSlide, flatten, mergeWithNext, moveSection, moveSlide, splitSlide, updateSection } from '../src/shared/songOps'
import type { SongSection } from '../src/shared/types'

let n = 0
const id = () => `n${++n}`
const mk = (): SongSection[] => [
  { id: 's1', kind: 'verse', label: 'Verse 1', slides: [{ id: 'a', body: 'one\ntwo', background: null, media: null, format: null }, { id: 'b', body: 'three', background: null, media: null, format: null }] },
  { id: 's2', kind: 'chorus', label: 'Chorus', slides: [{ id: 'c', body: 'four', background: null, media: null, format: null }] }
]
const bodies = (s: SongSection[]) => flatten(s).map((f) => f.slide.body)

describe('song operations', () => {
  it('splits at the caret and refuses empty halves', () => {
    const out = splitSlide(mk(), 'a', 4, id)
    expect(bodies(out)).toEqual(['one', 'two', 'three', 'four'])
    expect(splitSlide(mk(), 'a', 0, id)).toEqual(mk())
  })
  it('merges with the next slide in the same section only', () => {
    expect(bodies(mergeWithNext(mk(), 'a'))).toEqual(['one\ntwo\nthree', 'four'])
    expect(mergeWithNext(mk(), 'b')).toEqual(mk())
  })
  it('moves slides within and across sections', () => {
    expect(bodies(moveSlide(mk(), 'b', -1))).toEqual(['three', 'one\ntwo', 'four'])
    const across = moveSlide(mk(), 'b', 1)
    expect(across[0].slides.map((x) => x.id)).toEqual(['a'])
    expect(across[1].slides.map((x) => x.id)).toEqual(['b', 'c'])
    expect(moveSlide(mk(), 'a', -1)).toEqual(mk())
  })
  it('removes a section when its last slide is deleted', () => {
    expect(deleteSlide(mk(), 'c').map((s) => s.id)).toEqual(['s1'])
    expect(deleteSlide(mk(), 'a')[0].slides).toHaveLength(1)
  })
  it('duplicates, renames, reorders and deletes sections', () => {
    expect(bodies(duplicateSlide(mk(), 'a', id))).toEqual(['one\ntwo', 'one\ntwo', 'three', 'four'])
    expect(updateSection(mk(), 's1', { label: 'Opening' })[0].label).toBe('Opening')
    expect(moveSection(mk(), 's2', -1).map((s) => s.id)).toEqual(['s2', 's1'])
    expect(deleteSection(mk(), 's1').map((s) => s.id)).toEqual(['s2'])
  })
})

describe('formatting survives structural edits', () => {
  it('keeps per-slide formatting when splitting and duplicating', () => {
    const s = mk()
    s[0].slides[0].format = { align: 'left' }
    const split = splitSlide(s, 'a', 4, id)
    expect(split[0].slides[0].format).toEqual({ align: 'left' })
    expect(split[0].slides[1].format).toEqual({ align: 'left' })
    expect(duplicateSlide(s, 'a', id)[0].slides[1].format).toEqual({ align: 'left' })
  })
})

describe('per-slide backgrounds', () => {
  it('copies a slide’s background to its section or the whole song, leaving text and format alone', () => {
    const s = mk()
    s[0].slides[0].background = '#aa0000'
    s[0].slides[0].media = { assetId: 4, kind: 'video', dim: 20, fit: 'cover' }
    s[0].slides[1].format = { align: 'left' }
    const sec = applyBackground(s, 'a', 'section')
    expect(sec[0].slides.every((x) => x.background === '#aa0000' && x.media !== null)).toBe(true)
    expect(sec[1].slides[0].background).toBeNull()
    expect(sec[0].slides[1].format).toEqual({ align: 'left' })
    expect(bodies(sec)).toEqual(bodies(s))
    const all = applyBackground(s, 'a', 'song')
    expect(all.flatMap((x) => x.slides).every((x) => x.background === '#aa0000')).toBe(true)
    expect(applyBackground(s, 'nope', 'song')).toEqual(s)
  })
})
