import { describe, expect, it } from 'vitest'
import { listRecent, recordActivity } from '../src/main/activityRepo'
import { addItem, createPlaylist, getPlaylist, listPlaylists, updateItem } from '../src/main/playlistRepo'
import { addSampleContent } from '../src/main/sampleRepo'
import { createSong, deleteSong, listSongs } from '../src/main/songRepo'
import { importPlaylist, importSongs, playlistForExport, previewPlaylistImport, previewSongImport, songsForExport } from '../src/main/transferRepo'
import { exportPlaylistNative, parsePlaylistNative } from '../src/shared/nativeFormat'
import { song, testDb } from './helpers'

const all = { query: '', trashed: false }

describe('song import and export', () => {
  it('flags likely duplicates in the preview and never overwrites', () => {
    const db = testDb()
    const mine = createSong(db, song())
    const items = previewSongImport(db, [
      { name: 'a.xml', song: song(), warnings: [] },
      { name: 'b.xml', song: song({ title: 'Brand New', sections: [{ id: 'x', kind: 'verse', label: 'V', slides: [{ id: 'y', body: 'Something entirely different here', background: null, media: null, format: null }] }] }), warnings: [] }
    ])
    expect(items[0].duplicates.map((d) => d.id)).toEqual([mine.id])
    expect(items[1].duplicates).toEqual([])
    const res = importSongs(db, [song(), song({ title: 'Brand New' })])
    expect(res.created).toBe(2)
    expect(listSongs(db, all)).toHaveLength(3) // the original is still there, untouched
  })
  it('reports failures per song and keeps going', () => {
    const db = testDb()
    const bad = song({ sections: [{ id: 'x', kind: 'verse', label: 'L', slides: [{ id: 'y', body: null as unknown as string, background: null, media: null, format: null }] }] })
    const res = importSongs(db, [bad, song({ title: 'Fine' })])
    expect(res.created).toBe(1)
    expect(res.failed).toHaveLength(1)
    expect(listSongs(db, all).map((s) => s.title)).toEqual(['Fine'])
  })
  it('exports selected or all non-deleted songs', () => {
    const db = testDb()
    const a = createSong(db, song({ title: 'A' }))
    const b = createSong(db, song({ title: 'B' }))
    createSong(db, song({ title: 'C' }))
    deleteSong(db, b.id)
    expect(songsForExport(db, 'all').map((s) => s.title)).toEqual(['A', 'C'])
    expect(songsForExport(db, [a.id, 9999]).map((s) => s.title)).toEqual(['A'])
  })
})

describe('playlist import and export', () => {
  const build = () => {
    const db = testDb()
    const s = createSong(db, song())
    const p = createPlaylist(db, { name: 'Sunday', eventName: 'Worship', serviceDate: '2026-11-01', isTemplate: false })
    addItem(db, p.id, { type: 'slide', title: 'Welcome', text: 'Hello', background: '#112233' })
    const item = addItem(db, p.id, { type: 'song', songId: s.id }).items[1]
    updateItem(db, p.id, item.id, { notes: 'Key of G' })
    return { db, p }
  }
  it('exports songs inline so the file is portable, with notes', () => {
    const { db, p } = build()
    const { meta, items } = playlistForExport(db, p.id)
    const back = parsePlaylistNative(exportPlaylistNative(meta, items))
    expect(back.items.map((i) => i.type)).toEqual(['slide', 'song'])
    expect(back.items[1].notes).toBe('Key of G')
  })
  it('imports into a clean library, creating songs and a new playlist', () => {
    const { db, p } = build()
    const { meta, items } = playlistForExport(db, p.id)
    const payload = parsePlaylistNative(exportPlaylistNative(meta, items))
    const fresh = testDb()
    const pre = previewPlaylistImport(fresh, payload)
    expect([pre.songsNew, pre.songsMatched, pre.slideItems]).toEqual([1, 0, 1])
    const res = importPlaylist(fresh, payload)
    expect([res.songsCreated, res.songsReused]).toEqual([1, 0])
    expect(res.playlist.items.map((i) => i.title)).toEqual(['Welcome', 'Amazing Grace'])
    expect(res.playlist.items[1].notes).toBe('Key of G')
    expect(res.playlist.items[1].slides.length).toBeGreaterThan(0)
  })
  it('reuses matching songs and renames instead of overwriting a playlist with the same name', () => {
    const { db, p } = build()
    const { meta, items } = playlistForExport(db, p.id)
    const payload = parsePlaylistNative(exportPlaylistNative(meta, items))
    expect(previewPlaylistImport(db, payload).songsMatched).toBe(1)
    const res = importPlaylist(db, payload)
    expect([res.songsCreated, res.songsReused]).toEqual([0, 1])
    expect(res.playlist.name).toBe('Sunday (imported)')
    expect(listSongs(db, all)).toHaveLength(1)
    expect(listPlaylists(db, false).map((x) => x.name).sort()).toEqual(['Sunday', 'Sunday (imported)'])
    expect(getPlaylist(db, p.id)!.items).toHaveLength(2) // original untouched
  })
})

describe('sample content', () => {
  it('adds songs, a demo service and a template, and is safe to run twice', () => {
    const db = testDb()
    const first = addSampleContent(db)
    expect(first.songsAdded).toBe(3)
    expect(first.playlistsAdded).toBe(2)
    const svc = listPlaylists(db, false).find((p) => !p.isTemplate)!
    expect(svc.itemCount).toBe(10)
    expect(getPlaylist(db, svc.id)!.items.filter((i) => i.type === 'song' && i.slides.length > 0)).toHaveLength(3)
    expect(listPlaylists(db, false).find((p) => p.isTemplate)!.itemCount).toBe(11)
    const second = addSampleContent(db)
    expect([second.songsAdded, second.playlistsAdded]).toEqual([0, 0])
    expect(listSongs(db, all)).toHaveLength(3)
  })
  it('does not overwrite or duplicate a song the user already has', () => {
    const db = testDb()
    createSong(db, song({ title: 'morning light' }))
    expect(addSampleContent(db).songsAdded).toBe(2)
  })
})

describe('recently used', () => {
  it('lists newest first, one entry per item, and hides deleted things', () => {
    const db = testDb()
    const a = createSong(db, song({ title: 'A' }))
    const b = createSong(db, song({ title: 'B' }))
    const p = createPlaylist(db, { name: 'P', eventName: '', serviceDate: null, isTemplate: false })
    recordActivity(db, 'song', a.id); recordActivity(db, 'song', b.id); recordActivity(db, 'playlist', p.id); recordActivity(db, 'song', a.id)
    expect(listRecent(db).map((r) => `${r.type}:${r.title}`)).toEqual(['song:A', 'playlist:P', 'song:B'])
    deleteSong(db, b.id)
    expect(listRecent(db).map((r) => r.title)).toEqual(['A', 'P'])
    expect(listRecent(db, 1)).toHaveLength(1)
  })
})

describe('large imports do not starve the event loop', () => {
  it('yields between batches and still imports everything', async () => {
    const { importSongsYielding } = await import('../src/main/transferRepo')
    const db = testDb()
    const songs = Array.from({ length: 23 }, (_, i) => song({ title: `Song ${i}` }))
    let ticks = 0
    const timer = setInterval(() => { ticks++ }, 0)
    const res = await importSongsYielding(db, songs, 5)
    clearInterval(timer)
    expect(res.created).toBe(23)
    expect(res.failed).toEqual([])
    expect(ticks).toBeGreaterThan(0) // other tasks got to run while the import was in progress
    expect(listSongs(db, all)).toHaveLength(23)
  })
})
