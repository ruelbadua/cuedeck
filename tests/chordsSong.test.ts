import { describe, expect, it } from 'vitest'
import { createSong, findDuplicates, getSong, listSongs, saveSong } from '../src/main/songRepo'
import { parseSongInput } from '../src/shared/validate'
import { initialLive, reduceLive } from '../src/shared/liveReducer'
import { buildStageFeed, BUILTIN_LAYOUTS } from '../src/shared/stage'
import { buildStagePayload } from '../src/shared/stagePayload'
import { initialOverlay } from '../src/shared/overlays'
import { parseStageFeed } from '../src/shared/validate'
import { song, testDb } from './helpers'
import type { Slide, SongInput } from '../src/shared/types'

const withChords = (): SongInput => song({
  key: 'G',
  sections: [{ id: 'a', kind: 'verse', label: 'Verse 1', slides: [{ id: 'a1', body: '[G]Amazing grace how [C]sweet the [G]sound', background: null, media: null, format: null }] }]
})

describe('song key and chords in the library', () => {
  it('saves and reloads the key', () => {
    const db = testDb()
    const made = createSong(db, withChords())
    expect(getSong(db, made.id)!.key).toBe('G')
    saveSong(db, made.id, { ...withChords(), key: 'Bb' })
    expect(getSong(db, made.id)!.key).toBe('Bb')
  })
  it('only accepts a real key', () => {
    expect(parseSongInput(song({ key: 'Em' })).ok).toBe(true)
    expect(parseSongInput(song({ key: '' })).ok).toBe(true)
    expect(parseSongInput(song({ key: 'H' })).ok).toBe(false)
  })
  it('finds a phrase from the lyrics even with chords between the words, and spots duplicates', () => {
    const db = testDb()
    createSong(db, withChords())
    expect(listSongs(db, { query: 'grace how sweet', trashed: false }).map((s) => s.title)).toEqual(['Amazing Grace'])
    expect(listSongs(db, { query: 'nothing here', trashed: false })).toEqual([])
    expect(findDuplicates(db, { title: 'Other', firstSlide: 'Amazing grace how sweet the sound' }).map((d) => d.reason)).toEqual(['lyrics'])
  })
})

describe('chords on the stage display', () => {
  const slide: Slide = { id: 's1', text: 'Amazing grace how sweet the sound', background: '#000000', group: 'Amazing Grace', chords: '[G]Amazing grace how [C]sweet the [G]sound', chordKey: 'G' }
  it('never reach the audience slide', () => {
    const s = reduceLive(initialLive, { type: 'goLive', slide })
    expect(s.current?.chords).toBeUndefined()
    expect(s.current?.chordKey).toBeUndefined()
    expect(s.current?.text).toBe('Amazing grace how sweet the sound')
  })
  it('come out as chords above the words, with a numbers version for tablets', () => {
    const live = reduceLive(initialLive, { type: 'goLive', slide })
    const feed = buildStageFeed(live, [slide])
    expect(feed.chords).toContain('[C]')
    expect(feed.key).toBe('G')
    const layout = BUILTIN_LAYOUTS.find((l) => l.id === 'builtin:chords')!
    const item = buildStagePayload(feed, layout, initialOverlay, [], 0).items.find((i) => i.kind === 'chords')!
    expect(item.mono).toBe(true)
    expect(item.text.split('\n')[0]).toMatch(/^G\s+C\s+G$/)
    expect(item.text.split('\n')[1]).toBe('Amazing grace how sweet the sound')
    expect(item.alt!.split('\n')[0]).toMatch(/^1\s+4\s+1$/)
  })
  it('shows plain lyrics when a slide has no chords, and older feeds still load', () => {
    const plain: Slide = { id: 'p', text: 'Just words', background: '#000000' }
    const feed = buildStageFeed(reduceLive(initialLive, { type: 'goLive', slide: plain }), [plain])
    const layout = BUILTIN_LAYOUTS.find((l) => l.id === 'builtin:chords')!
    const item = buildStagePayload(feed, layout, initialOverlay, [], 0).items.find((i) => i.kind === 'chords')!
    expect(item.text).toBe('Just words')
    expect(item.mono).toBeFalsy() // plain words are not drawn in the fixed-width chord font
    const old = { hasLive: false, title: '', section: '', current: '', next: '', nextSection: '', nextItem: '', position: '', black: false, frozen: false, textCleared: false }
    expect(parseStageFeed(old)).toMatchObject({ chords: '', key: '', notes: '' })
  })
})
