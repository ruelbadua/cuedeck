import { describe, expect, it } from 'vitest'
import { addItem, createPlaylist, duplicatePlaylist, getPlaylist, updateItem } from '../src/main/playlistRepo'
import { createSong, getSong } from '../src/main/songRepo'
import { parseItemPatch } from '../src/shared/validate'
import { song, testDb } from './helpers'
import type { SongInput } from '../src/shared/types'

const meta = { name: 'Sunday', eventName: '', serviceDate: null, isTemplate: false }
const chordSong = (): SongInput => song({
  key: 'G',
  sections: [{ id: 'a', kind: 'verse', label: 'Verse 1', slides: [{ id: 'a1', body: '[G]Amazing [C]grace [D/F#]how', background: null, media: null, format: null }] }]
})

describe('transpose for one service', () => {
  it('moves the chords and key for that service item and leaves the library song alone', () => {
    const db = testDb()
    const s = createSong(db, chordSong())
    const p = createPlaylist(db, meta)
    const withItem = addItem(db, p.id, { type: 'song', songId: s.id })
    const item = withItem.items[0]
    expect(item.transpose).toBe(0)
    expect(item.baseKey).toBe('G')
    const moved = updateItem(db, p.id, item.id, { transpose: 2 }).items[0]
    expect(moved.transpose).toBe(2)
    expect(moved.slides[0].chords).toBe('[A]Amazing [D]grace [E/G#]how')
    expect(moved.slides[0].chordKey).toBe('A')
    expect(moved.slides[0].text).toBe('Amazing grace how') // the words are never changed
    expect(moved.subtitle).toContain('key A')
    // the saved song is untouched
    expect(getSong(db, s.id)!.key).toBe('G')
    expect(getSong(db, s.id)!.sections[0].slides[0].body).toBe('[G]Amazing [C]grace [D/F#]how')
  })
  it('uses flats for flat keys, and the same song can be played in two keys', () => {
    const db = testDb()
    const s = createSong(db, chordSong())
    const p = createPlaylist(db, meta)
    addItem(db, p.id, { type: 'song', songId: s.id })
    const two = addItem(db, p.id, { type: 'song', songId: s.id })
    const [a, b] = two.items
    const after = updateItem(db, p.id, b.id, { transpose: 3 })
    expect(after.items[0].slides[0].chords).toBe('[G]Amazing [C]grace [D/F#]how')
    expect(after.items[1].slides[0].chords).toBe('[Bb]Amazing [Eb]grace [F/A]how')
    expect(after.items[1].slides[0].chordKey).toBe('Bb')
    void a
  })
  it('can be put back to the original key, and is copied with the playlist', () => {
    const db = testDb()
    const s = createSong(db, chordSong())
    const p = createPlaylist(db, meta)
    const item = addItem(db, p.id, { type: 'song', songId: s.id }).items[0]
    updateItem(db, p.id, item.id, { transpose: -2 })
    const copy = duplicatePlaylist(db, p.id)
    expect(copy.items[0].transpose).toBe(-2)
    const back = updateItem(db, p.id, item.id, { transpose: 0 }).items[0]
    expect(back.transpose).toBe(0)
    expect(back.slides[0].chords).toBe('[G]Amazing [C]grace [D/F#]how')
    expect(getPlaylist(db, p.id)!.items[0].subtitle).not.toContain('service')
  })
  it('ignores transpose on items that are not songs and validates the request', () => {
    const db = testDb()
    const p = createPlaylist(db, meta)
    const item = addItem(db, p.id, { type: 'slide', title: 'Welcome', text: 'Hi', background: '#112233' }).items[0]
    expect(updateItem(db, p.id, item.id, { transpose: 3 }).items[0].transpose).toBe(0)
    expect(parseItemPatch({ transpose: 4 }).ok).toBe(true)
    expect(parseItemPatch({ transpose: 12 }).ok).toBe(false)
    expect(parseItemPatch({ transpose: 1.5 }).ok).toBe(false)
  })
})
