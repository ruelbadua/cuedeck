import { describe, expect, it } from 'vitest'
import { createSong, deleteSong, duplicateSong, findDuplicates, getSong, listSongs, restoreSong, saveSong } from '../src/main/songRepo'
import { parseSongInput } from '../src/shared/validate'
import { song, testDb } from './helpers'

const all = { query: '', trashed: false }

describe('song repository', () => {
  it('stores and reloads a song with sections, slides and backgrounds', () => {
    const db = testDb()
    const made = createSong(db, song())
    const got = getSong(db, made.id)!
    expect(got.title).toBe('Amazing Grace')
    expect(got.background).toBe('#14233f')
    expect(got.sections.map((s) => s.label)).toEqual(['Verse 1', 'Chorus'])
    expect(got.sections[1].slides.map((s) => [s.body, s.background])).toEqual([['My chains are gone', '#223344'], ['I\u2019ve been set free', null]])
  })
  it('save replaces slides atomically and updates metadata', () => {
    const db = testDb()
    const { id } = createSong(db, song())
    saveSong(db, id, song({ title: 'Renamed', sections: [{ id: 'x', kind: 'verse', label: 'Only', slides: [{ id: 'y', body: 'new', background: null, media: null, format: null }] }] }))
    const got = getSong(db, id)!
    expect(got.title).toBe('Renamed')
    expect(got.sections).toHaveLength(1)
    expect((db.prepare('SELECT COUNT(*) AS n FROM slides').get() as { n: number }).n).toBe(1)
  })
  it('a failed save leaves the old song intact', () => {
    const db = testDb()
    const { id } = createSong(db, song())
    expect(() => saveSong(db, id, song({ sections: [{ id: 'x', kind: 'verse', label: 'L', slides: [{ id: 'y', body: null as unknown as string, background: null, media: null, format: null }] }] }))).toThrow()
    expect(getSong(db, id)!.sections).toHaveLength(2)
  })
  it('searches title, author, tags and lyrics', () => {
    const db = testDb()
    createSong(db, song())
    createSong(db, song({ title: 'Other', author: 'Someone', tags: 'fast', sections: [{ id: 'q', kind: 'verse', label: 'V', slides: [{ id: 'r', body: 'Hallelujah 100% sure', background: null, media: null, format: null }] }] }))
    const find = (q: string) => listSongs(db, { query: q, trashed: false }).map((s) => s.title)
    expect(find('')).toEqual(['Amazing Grace', 'Other'])
    expect(find('newton')).toEqual(['Amazing Grace'])
    expect(find('hallelujah')).toEqual(['Other'])
    expect(find('chains')).toEqual(['Amazing Grace'])
    expect(find('100%')).toEqual(['Other'])
    expect(find('%')).toEqual(['Other'])
  })
  it('soft-deletes to trash and restores', () => {
    const db = testDb()
    const { id } = createSong(db, song())
    deleteSong(db, id)
    expect(listSongs(db, all)).toHaveLength(0)
    expect(listSongs(db, { query: '', trashed: true })).toHaveLength(1)
    expect(getSong(db, id)).not.toBeNull()
    restoreSong(db, id)
    expect(listSongs(db, all)).toHaveLength(1)
  })
  it('duplicates a song as an independent copy', () => {
    const db = testDb()
    const a = createSong(db, song({ originalImport: 'raw text' }))
    const b = duplicateSong(db, a.id)
    expect(b.id).not.toBe(a.id)
    expect(b.title).toBe('Amazing Grace (copy)')
    expect(b.originalImport).toBe('raw text')
    expect(b.sections[0].slides[0].body).toBe(a.sections[0].slides[0].body)
  })
  it('detects likely duplicates by title and by opening lyrics', () => {
    const db = testDb()
    const a = createSong(db, song())
    expect(findDuplicates(db, { title: 'amazing  GRACE!', firstSlide: '' }).map((m) => m.reason)).toEqual(['title'])
    expect(findDuplicates(db, { title: 'Different', firstSlide: 'Amazing grace, how sweet the sound\nthat saved a wretch like me' }).map((m) => m.reason)).toEqual(['lyrics'])
    expect(findDuplicates(db, { title: 'Amazing Grace', firstSlide: '', excludeId: a.id })).toEqual([])
  })
  it('cascades slides when a song row is truly removed', () => {
    const db = testDb()
    const { id } = createSong(db, song())
    db.prepare('DELETE FROM songs WHERE id = ?').run(id)
    expect((db.prepare('SELECT COUNT(*) AS n FROM slides').get() as { n: number }).n).toBe(0)
  })
})

describe('song key and stage chords', () => {
  it('stores the written key, the stage key and the stage display, and keeps them on duplicate', () => {
    const db = testDb()
    const made = createSong(db, song({ key: 'G', stageKey: 'A', chordMode: 'numbers' }))
    expect(getSong(db, made.id)).toMatchObject({ key: 'G', stageKey: 'A', chordMode: 'numbers' })
    saveSong(db, made.id, song({ key: 'Em' }))
    expect(getSong(db, made.id)).toMatchObject({ key: 'Em', stageKey: '', chordMode: 'letters' })
    const copy = duplicateSong(db, createSong(db, song({ title: 'Other', key: 'D', stageKey: 'E' })).id)
    expect(copy).toMatchObject({ key: 'D', stageKey: 'E' })
  })
  it('a song without them reads as not set, and damaged stored values are ignored', () => {
    const db = testDb()
    const made = createSong(db, song())
    expect(getSong(db, made.id)).toMatchObject({ key: '', stageKey: '', chordMode: 'letters' })
    db.prepare('UPDATE songs SET default_format_json = ? WHERE id = ?').run(JSON.stringify({ background: '#112233', key: 'Hello', stageKey: 5, chordMode: 'weird' }), made.id)
    expect(getSong(db, made.id)).toMatchObject({ key: '', stageKey: '', chordMode: 'letters', background: '#112233' })
  })
  it('validates keys and the stage display at the boundary', () => {
    expect(parseSongInput(song({ key: 'G', stageKey: 'Bb', chordMode: 'numbers' })).ok).toBe(true)
    expect(parseSongInput(song({ key: '', stageKey: '' })).ok).toBe(true)
    expect(parseSongInput(song({ key: 'H' })).ok).toBe(false)
    expect(parseSongInput(song({ stageKey: 'x'.repeat(10) })).ok).toBe(false)
    expect(parseSongInput(song({ chordMode: 'sideways' as never })).ok).toBe(false)
  })
})

describe('where the key and stage settings are kept', () => {
  it('keeps the key in its own column and the stage settings with the song defaults', () => {
    const db = testDb()
    const made = createSong(db, song({ key: 'G', stageKey: 'A', chordMode: 'numbers' }))
    expect((db.prepare('SELECT song_key FROM songs WHERE id = ?').get(made.id) as { song_key: string }).song_key).toBe('G')
    expect(getSong(db, made.id)).toMatchObject({ key: 'G', stageKey: 'A', chordMode: 'numbers' })
  })
  it('still reads a key that an older library kept in the song defaults', () => {
    const db = testDb()
    const made = createSong(db, song())
    db.prepare('UPDATE songs SET default_format_json = ? WHERE id = ?').run(JSON.stringify({ background: '#112233', key: 'Em', stageKey: 'Gm' }), made.id)
    expect(getSong(db, made.id)).toMatchObject({ key: 'Em', stageKey: 'Gm', background: '#112233' })
    db.prepare('UPDATE songs SET song_key = ? WHERE id = ?').run('D', made.id)
    expect(getSong(db, made.id)!.key).toBe('D') // the column wins once it is set
  })
})

describe('song validation', () => {
  it('accepts a good song and rejects bad input', () => {
    expect(parseSongInput(song()).ok).toBe(true)
    expect(parseSongInput(song({ title: '  ' })).ok).toBe(false)
    expect(parseSongInput(song({ background: 'blue' })).ok).toBe(false)
    expect(parseSongInput({ ...song(), sections: 'nope' }).ok).toBe(false)
    expect(parseSongInput(null).ok).toBe(false)
  })
})
