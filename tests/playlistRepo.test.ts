import { createRequire } from 'module'
import { readFileSync } from 'fs'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import { migrate, type SqlDb } from '../src/main/migrate'
import { addItem, createPlaylist, deletePlaylist, duplicatePlaylist, getPlaylist, listPlaylists, moveItem, removeItem, restorePlaylist, setActive, updateItem, updatePlaylist } from '../src/main/playlistRepo'
import { createSong, deleteSong } from '../src/main/songRepo'
import { parseItemPatch, parseNewItem, parsePlaylistMeta } from '../src/shared/validate'
import { song, testDb } from './helpers'

const meta = { name: 'Sunday service', eventName: 'Morning worship', serviceDate: '2026-11-01', isTemplate: false }
const slideItem = (title: string) => ({ type: 'slide' as const, title, text: `${title} text`, background: '#112233' })
const titles = (p: ReturnType<typeof getPlaylist>) => p!.items.map((i) => i.title)

describe('playlist repository', () => {
  it('creates a playlist and adds songs and text slides in order', () => {
    const db = testDb()
    const s = createSong(db, song())
    const p = createPlaylist(db, meta)
    addItem(db, p.id, slideItem('Welcome'))
    addItem(db, p.id, { type: 'song', songId: s.id })
    const got = addItem(db, p.id, slideItem('Closing prayer'))
    expect(titles(got)).toEqual(['Welcome', 'Amazing Grace', 'Closing prayer'])
    const songItem = got.items[1]
    expect(songItem.slides).toHaveLength(3)
    expect(songItem.slides[0].id.startsWith(`${songItem.id}:`)).toBe(true)
    expect(songItem.slides[1].background).toBe('#223344')
    expect(songItem.slides[0].label).toBe('Verse 1')
  })
  it('gives a song\'s slides their stage chords in the key the band plays, but keeps chords out of the words', () => {
    const db = testDb()
    const sung = createSong(db, song({
      key: 'G', stageKey: 'A',
      sections: [{ id: 'a', kind: 'verse', label: 'Verse 1', slides: [
        { id: 'a1', body: '[G]Amazing [C]grace', background: null, media: null, format: null },
        { id: 'a2', body: 'Plain words', background: null, media: null, format: null }] }]
    }))
    const pl = createPlaylist(db, meta)
    addItem(db, pl.id, { type: 'song', songId: sung.id } as never)
    const slides = getPlaylist(db, pl.id)!.items[0].slides
    expect(slides[0].text).toBe('Amazing grace') // the audience's words have no chords
    expect(slides[0]).toMatchObject({ chords: '[A]Amazing [D]grace', chordKey: 'A' })
    expect(slides[1]).not.toHaveProperty('chords')
  })
  it('applies the stage key and this service\'s transpose together, and passes on a song that wants numbers', () => {
    const db = testDb()
    const sung = createSong(db, song({
      key: 'G', stageKey: 'A', chordMode: 'numbers',
      sections: [{ id: 'a', kind: 'verse', label: 'Verse 1', slides: [{ id: 'a1', body: '[G]Amazing [C]grace', background: null, media: null, format: null }] }]
    }))
    const pl = createPlaylist(db, meta)
    addItem(db, pl.id, { type: 'song', songId: sung.id } as never)
    const item = getPlaylist(db, pl.id)!.items[0]
    updateItem(db, pl.id, item.id, { transpose: 1 })
    const moved = getPlaylist(db, pl.id)!.items[0]
    expect(moved.transpose).toBe(1)
    expect(moved.slides[0]).toMatchObject({ text: 'Amazing grace', chords: '[Bb]Amazing [Eb]grace', chordKey: 'Bb', chordMode: 'numbers' })
  })
  it('lets the same song appear twice with distinct slide ids', () => {
    const db = testDb()
    const s = createSong(db, song())
    const p = createPlaylist(db, meta)
    addItem(db, p.id, { type: 'song', songId: s.id })
    const got = addItem(db, p.id, { type: 'song', songId: s.id })
    const ids = got.items.flatMap((i) => i.slides.map((x) => x.id))
    expect(new Set(ids).size).toBe(ids.length)
  })
  it('inserts at a position and reorders', () => {
    const db = testDb()
    const p = createPlaylist(db, meta)
    for (const t of ['A', 'B', 'C']) addItem(db, p.id, slideItem(t))
    expect(titles(addItem(db, p.id, slideItem('X'), 1))).toEqual(['A', 'X', 'B', 'C'])
    const first = getPlaylist(db, p.id)!.items[0].id
    expect(titles(moveItem(db, p.id, first, 3))).toEqual(['X', 'B', 'C', 'A'])
    const last = getPlaylist(db, p.id)!.items[3].id
    expect(titles(moveItem(db, p.id, last, 0))).toEqual(['A', 'X', 'B', 'C'])
    expect(titles(moveItem(db, p.id, last, 99))).toEqual(['X', 'B', 'C', 'A'])
  })
  it('removing an item keeps the song in the library', () => {
    const db = testDb()
    const s = createSong(db, song())
    const p = createPlaylist(db, meta)
    const item = addItem(db, p.id, { type: 'song', songId: s.id }).items[0]
    expect(removeItem(db, p.id, item.id).items).toHaveLength(0)
    expect((db.prepare('SELECT COUNT(*) AS n FROM songs').get() as { n: number }).n).toBe(1)
  })
  it('stores operator notes and edits custom slides without touching other items', () => {
    const db = testDb()
    const p = createPlaylist(db, meta)
    addItem(db, p.id, slideItem('Welcome'))
    const id = addItem(db, p.id, slideItem('Prayer')).items[1].id
    const got = updateItem(db, p.id, id, { notes: 'Cue the pastor', slide: { title: 'Prayer', text: 'Let us pray', background: '#000000' } })
    expect(got.items[1].notes).toBe('Cue the pastor')
    expect(got.items[1].slides[0].text).toBe('Let us pray')
    expect(got.items[0].slides[0].text).toBe('Welcome text')
    expect(() => updateItem(db, p.id, 9999, { notes: 'x' })).toThrow()
  })
  it('remembers the active item and clears it when that item is removed', () => {
    const db = testDb()
    const p = createPlaylist(db, meta)
    const items = addItem(db, p.id, slideItem('B'), 0) && addItem(db, p.id, slideItem('C')).items
    setActive(db, p.id, items[1].id)
    expect(getPlaylist(db, p.id)!.activeItemId).toBe(items[1].id)
    removeItem(db, p.id, items[1].id)
    expect(getPlaylist(db, p.id)!.activeItemId).toBeNull()
    setActive(db, p.id, 424242)
    expect(getPlaylist(db, p.id)!.activeItemId).toBeNull()
  })
  it('duplicates a service, saves a template, and makes a service from it', () => {
    const db = testDb()
    const s = createSong(db, song())
    const p = createPlaylist(db, meta)
    addItem(db, p.id, { type: 'song', songId: s.id })
    const noted = addItem(db, p.id, slideItem('Offering'))
    updateItem(db, p.id, noted.items[1].id, { notes: 'Ushers' })
    const copy = duplicatePlaylist(db, p.id)
    expect(copy.name).toBe('Sunday service (copy)')
    expect(titles(copy)).toEqual(['Amazing Grace', 'Offering'])
    expect(copy.items[1].notes).toBe('Ushers')
    expect(copy.activeItemId).toBeNull()
    const tpl = duplicatePlaylist(db, p.id, { name: 'Standard order', asTemplate: true })
    expect(tpl.isTemplate).toBe(true)
    expect(tpl.serviceDate).toBeNull()
    const fromTpl = duplicatePlaylist(db, tpl.id, { name: 'Nov 8', asTemplate: false })
    expect(fromTpl.isTemplate).toBe(false)
    expect(titles(fromTpl)).toEqual(['Amazing Grace', 'Offering'])
    removeItem(db, copy.id, copy.items[0].id)
    expect(getPlaylist(db, p.id)!.items).toHaveLength(2) // original untouched
  })
  it('updates metadata, lists services before templates, and soft-deletes', () => {
    const db = testDb()
    const a = createPlaylist(db, meta)
    createPlaylist(db, { ...meta, name: 'Template', serviceDate: null, isTemplate: true })
    updatePlaylist(db, a.id, { ...meta, name: 'Renamed', eventName: '' })
    expect(listPlaylists(db, false).map((p) => p.name)).toEqual(['Renamed', 'Template'])
    deletePlaylist(db, a.id)
    expect(listPlaylists(db, false).map((p) => p.name)).toEqual(['Template'])
    expect(listPlaylists(db, true).map((p) => p.name)).toEqual(['Renamed'])
    restorePlaylist(db, a.id)
    expect(listPlaylists(db, true)).toHaveLength(0)
  })
  it('keeps playing songs that were deleted, and flags songs that are gone', () => {
    const db = testDb()
    const s = createSong(db, song())
    const p = createPlaylist(db, meta)
    addItem(db, p.id, { type: 'song', songId: s.id })
    deleteSong(db, s.id)
    let it = getPlaylist(db, p.id)!.items[0]
    expect(it.inTrash).toBe(true)
    expect(it.slides.length).toBeGreaterThan(0)
    db.prepare('DELETE FROM songs WHERE id = ?').run(s.id)
    it = getPlaylist(db, p.id)!.items[0]
    expect(it.missing).toBe(true)
    expect(it.slides).toEqual([])
  })
  it('rejects adding a missing song or item to a missing playlist', () => {
    const db = testDb()
    const p = createPlaylist(db, meta)
    expect(() => addItem(db, p.id, { type: 'song', songId: 999 })).toThrow()
    expect(() => addItem(db, 999, slideItem('x'))).toThrow()
  })
})

describe('migration 002', () => {
  it('preserves existing playlist items while widening the item types', () => {
    const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite')
    const db = new DatabaseSync(':memory:') as SqlDb
    db.exec('PRAGMA foreign_keys = ON')
    const dir = join(__dirname, '..', 'migrations')
    const sql = (f: string) => readFileSync(join(dir, f), 'utf8')
    migrate(db, [{ version: 1, name: '001_init', sql: sql('001_init.sql') }])
    db.exec("INSERT INTO playlists(name) VALUES ('Old'); INSERT INTO playlist_items(playlist_id, position, item_type, ref_id, operator_notes) VALUES (1, 0, 'song', 7, 'keep me')")
    expect(migrate(db, [{ version: 1, name: '001_init', sql: sql('001_init.sql') }, { version: 2, name: '002_playlists', sql: sql('002_playlists.sql') }])).toEqual([2])
    const row = db.prepare('SELECT operator_notes, ref_id FROM playlist_items').get() as { operator_notes: string; ref_id: number }
    expect([row.operator_notes, Number(row.ref_id)]).toEqual(['keep me', 7])
    db.exec("INSERT INTO playlist_items(playlist_id, position, item_type) VALUES (1, 1, 'slide')")
    expect(() => db.exec("INSERT INTO playlist_items(playlist_id, position, item_type) VALUES (1, 2, 'bogus')")).toThrow()
  })
})

describe('playlist validation', () => {
  it('validates metadata, items and patches', () => {
    expect(parsePlaylistMeta(meta).ok).toBe(true)
    expect(parsePlaylistMeta({ ...meta, name: ' ' }).ok).toBe(false)
    expect(parsePlaylistMeta({ ...meta, serviceDate: 'tomorrow' }).ok).toBe(false)
    expect(parsePlaylistMeta({ ...meta, serviceDate: null }).ok).toBe(true)
    expect(parseNewItem({ type: 'song', songId: 3 }).ok).toBe(true)
    expect(parseNewItem({ type: 'song', songId: -1 }).ok).toBe(false)
    expect(parseNewItem(slideItem('Hi')).ok).toBe(true)
    expect(parseNewItem({ ...slideItem(' '), title: ' ' }).ok).toBe(false)
    expect(parseNewItem({ type: 'bible' }).ok).toBe(false)
    expect(parseItemPatch({ notes: 'ok' }).ok).toBe(true)
    expect(parseItemPatch({ notes: 'x'.repeat(2001) }).ok).toBe(false)
    expect(parseItemPatch({ slide: { title: 'a', text: 'b', background: 'red' } }).ok).toBe(false)
  })
})
