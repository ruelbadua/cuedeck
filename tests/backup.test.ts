import { getSermon, saveSermon } from '../src/main/sermonRepo'
import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, promises as fs, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { createHash } from 'crypto'
import { collectBackup, previewBackup, readBackupIndex, restoreBackup, writeBackupFile } from '../src/main/backup'
import { ensureDirs, type MediaDirs } from '../src/main/mediaFiles'
import { insertAsset, listAssets } from '../src/main/mediaRepo'
import { addItem, createPlaylist, getPlaylist, listPlaylists, setItemGroup, setPlaylistGroup, updateItem } from '../src/main/playlistRepo'
import { createPresentation, getPresentation, listPresentations, setPresentationGroup } from '../src/main/presentationRepo'
import { createSong, getSong, listSongs } from '../src/main/songRepo'
import { createTheme, listThemes } from '../src/main/themeRepo'
import { DEFAULT_FORMAT } from '../src/shared/format'
import { newElement, newPresSlide } from '../src/shared/slideElements'
import { BACKUP_MAGIC, parseBackupManifest } from '../src/shared/backup'
import type { SqlDb } from '../src/main/migrate'
import { song, testDb } from './helpers'

const dirsToClean: string[] = []
afterEach(() => { while (dirsToClean.length) rmSync(dirsToClean.pop()!, { recursive: true, force: true }) })

async function world(): Promise<{ db: SqlDb; dirs: MediaDirs; tmp: string }> {
  const tmp = mkdtempSync(join(tmpdir(), 'shep-'))
  dirsToClean.push(tmp)
  return { db: testDb(), dirs: await ensureDirs(join(tmp, 'media')), tmp }
}
async function addMedia(db: SqlDb, dirs: MediaDirs, name: string, bytes: Buffer): Promise<number> {
  const sha = createHash('sha256').update(bytes).digest('hex')
  const fileName = `${sha.slice(0, 16)}.png`
  await fs.writeFile(join(dirs.root, fileName), bytes)
  return insertAsset(db, { category: 'image', name, fileName, sha256: sha, sizeBytes: bytes.length, mime: 'image/png' }).id
}

let n = 0
const nid = () => `b${++n}`

async function filled() {
  const w = await world()
  const bgId = await addMedia(w.db, w.dirs, 'Sunrise', Buffer.from('fake image one'))
  const logoId = await addMedia(w.db, w.dirs, 'Logo', Buffer.from('fake image two'))
  const s = createSong(w.db, song({
    key: 'G', backgroundMedia: { assetId: bgId, kind: 'image', dim: 30, fit: 'cover' },
    sections: [{ id: 'a', kind: 'verse', label: 'Verse 1', slides: [{ id: 'a1', body: '[G]Amazing grace', background: null, media: null, format: null }] }]
  }))
  const img = { ...newElement('image', nid), assetId: logoId }
  const pres = createPresentation(w.db, {
    title: 'Sermon', category: 'sermon', isTemplate: false, background: '#101820', backgroundMedia: null, format: { ...DEFAULT_FORMAT },
    slides: [{ ...newPresSlide('title', nid, 'Hello'), elements: [img] }]
  })
  createTheme(w.db, 'Warm', 'Custom', { background: '#221100', media: { assetId: bgId, kind: 'image', dim: 10, fit: 'cover' }, format: { ...DEFAULT_FORMAT } })
  const p = createPlaylist(w.db, { name: 'Sunday', eventName: 'Morning', serviceDate: '2026-11-22', isTemplate: false })
  const a = addItem(w.db, p.id, { type: 'song', songId: s.id }).items[0]
  updateItem(w.db, p.id, a.id, { transpose: 2, notes: 'Key up' })
  addItem(w.db, p.id, { type: 'presentation', presentationId: pres.id })
  addItem(w.db, p.id, { type: 'media', assetId: logoId })
  addItem(w.db, p.id, { type: 'slide', title: 'Welcome', text: 'Hi', background: '#112233', media: { assetId: bgId, kind: 'image', dim: 0, fit: 'cover' } })
  return { ...w, bgId, logoId }
}
const all = ['songs', 'presentations', 'themes', 'playlists', 'media'] as const

describe('backup and restore', () => {
  it('moves everything, media files included, to a fresh library and remaps every reference', async () => {
    const a = await filled()
    const c = await collectBackup(a.db, a.dirs, [...all])
    const file = join(a.tmp, 'full.shepbackup')
    const bytes = await writeBackupFile(file, c, a.dirs)
    expect(bytes).toBeGreaterThan(0)
    const pv = await previewBackup(file)
    expect(pv).toMatchObject({ songs: 1, presentations: 1, themes: 1, playlists: 1, media: 2, mediaWithFiles: 2 })

    const b = await world()
    await addMedia(b.db, b.dirs, 'Something else first', Buffer.from('different so ids do not line up')) // ids must be remapped, not copied
    const r = await restoreBackup(b.db, b.dirs, file, [...all])
    expect(r).toMatchObject({ songs: { added: 1 }, presentations: { added: 1 }, themes: { added: 1 }, playlists: { added: 1 }, media: { added: 2, missing: 0 } })
    expect(r.warnings).toEqual([])

    const media = listAssets(b.db, { query: '', type: null, category: null, trashed: false })
    const sunrise = media.find((m) => m.name === 'Sunrise')!
    const logo = media.find((m) => m.name === 'Logo')!
    expect(await fs.readFile(join(b.dirs.root, sunrise.fileName), 'utf8')).toBe('fake image one')

    const sid = listSongs(b.db, { query: '', trashed: false })[0].id
    expect(getSong(b.db, sid)!.backgroundMedia).toMatchObject({ assetId: sunrise.id, dim: 30 })
    expect(getSong(b.db, sid)!.key).toBe('G')
    const pres = getPresentation(b.db, listPresentations(b.db, { query: '', templates: false, trashed: false }).find((x) => x.title === 'Sermon')!.id)!
    expect(pres.slides[0].elements.find((e) => e.kind === 'image')!.assetId).toBe(logo.id)
    expect(listThemes(b.db).find((t) => t.name === 'Warm')!.data.media!.assetId).toBe(sunrise.id)

    const pl = getPlaylist(b.db, listPlaylists(b.db, false)[0].id)!
    expect(pl.name).toBe('Sunday')
    expect(pl.items.map((i) => i.type)).toEqual(['song', 'presentation', 'media', 'slide'])
    expect(pl.items[0].transpose).toBe(2)
    expect(pl.items[0].notes).toBe('Key up')
    expect(pl.items[2].refId).toBe(logo.id)
    expect(pl.items[3].custom!.media!.assetId).toBe(sunrise.id)
  })

  it('keeps service, item and presentation groups through a backup and restore', async () => {
    const a = await filled()
    const pl0 = listPlaylists(a.db, false)[0]
    setPlaylistGroup(a.db, pl0.id, 'Sundays')
    const full = getPlaylist(a.db, pl0.id)!
    setItemGroup(a.db, pl0.id, [full.items[0].id, full.items[3].id], 'Worship')
    saveSermon(a.db, pl0.id, 'Hope that holds', '# Point one\n---\n# Point two')
    setPresentationGroup(a.db, listPresentations(a.db, { query: '', templates: false, trashed: false }).find((x) => x.title === 'Sermon')!.id, 'Messages')
    const file = join(a.tmp, 'g.shepbackup')
    await writeBackupFile(file, await collectBackup(a.db, a.dirs, [...all]), a.dirs)
    const b = await world()
    await restoreBackup(b.db, b.dirs, file, [...all])
    const sum = listPlaylists(b.db, false)[0]
    expect(sum.group).toBe('Sundays')
    expect(getSermon(b.db, sum.id)).toMatchObject({ title: 'Hope that holds', body: '# Point one\n---\n# Point two' }) // sermon notes travel with the service
    expect(getPlaylist(b.db, sum.id)!.items.map((i) => i.group ?? '')).toEqual(['Worship', '', '', 'Worship'])
    expect(listPresentations(b.db, { query: '', templates: false, trashed: false }).find((x) => x.title === 'Sermon')!.group).toBe('Messages')
  })

  it('catches duplicates: restoring again adds nothing', async () => {
    const a = await filled()
    const file = join(a.tmp, 'full.shepbackup')
    await writeBackupFile(file, await collectBackup(a.db, a.dirs, [...all]), a.dirs)
    const b = await world()
    await restoreBackup(b.db, b.dirs, file, [...all])
    const again = await restoreBackup(b.db, b.dirs, file, [...all])
    expect(again).toMatchObject({ songs: { added: 0, existing: 1 }, presentations: { added: 0, existing: 1 }, themes: { added: 0, existing: 1 }, playlists: { added: 0, existing: 1 }, media: { added: 0, existing: 2 } })
    expect(listSongs(b.db, { query: '', trashed: false })).toHaveLength(1)
    expect(listPlaylists(b.db, false)).toHaveLength(1)
    expect(listAssets(b.db, { query: '', type: null, category: null, trashed: false })).toHaveLength(2)
    // restoring into the library it came from changes nothing either
    const same = await restoreBackup(a.db, a.dirs, file, [...all])
    expect(same.songs.added + same.presentations.added + same.themes.added + same.playlists.added + same.media.added).toBe(0)
  })

  it('backs up one module at a time, and brings along what a service order needs', async () => {
    const a = await filled()
    const songsOnly = await collectBackup(a.db, a.dirs, ['songs'])
    expect(songsOnly.manifest.songs).toHaveLength(1)
    expect(songsOnly.manifest.presentations).toHaveLength(0)
    expect(songsOnly.files).toHaveLength(0) // references only, no files
    expect(songsOnly.manifest.media.every((m) => !m.hasFile)).toBe(true)
    const plOnly = await collectBackup(a.db, a.dirs, ['playlists'])
    expect(plOnly.manifest.songs).toHaveLength(1) // the songs and presentation the service uses come with it
    expect(plOnly.manifest.presentations).toHaveLength(1)
    expect(plOnly.manifest.playlists).toHaveLength(1)
  })

  it('leaves a background plain, and says so, when its file is in neither the backup nor the library', async () => {
    const a = await filled()
    const file = join(a.tmp, 'songs.shepbackup')
    await writeBackupFile(file, await collectBackup(a.db, a.dirs, ['songs']), a.dirs)
    const b = await world()
    const r = await restoreBackup(b.db, b.dirs, file, ['songs'])
    expect(r.songs.added).toBe(1)
    expect(getSong(b.db, listSongs(b.db, { query: '', trashed: false })[0].id)!.backgroundMedia).toBeNull()
    expect(r.warnings.join(' ')).toMatch(/not in the backup/)
    // when the same picture already exists here, it is reused
    const b2 = await world()
    const existing = await addMedia(b2.db, b2.dirs, 'Sunrise (mine)', Buffer.from('fake image one'))
    await restoreBackup(b2.db, b2.dirs, file, ['songs'])
    expect(getSong(b2.db, listSongs(b2.db, { query: '', trashed: false })[0].id)!.backgroundMedia!.assetId).toBe(existing)
  })

  it('keeps a different service order that has the same name, and renames instead of overwriting', async () => {
    const a = await filled()
    const file = join(a.tmp, 'full.shepbackup')
    await writeBackupFile(file, await collectBackup(a.db, a.dirs, [...all]), a.dirs)
    const b = await world()
    createPlaylist(b.db, { name: 'Sunday', eventName: '', serviceDate: null, isTemplate: false })
    const r = await restoreBackup(b.db, b.dirs, file, ['playlists'])
    expect(r.playlists.added).toBe(1)
    expect(listPlaylists(b.db, false).map((p) => p.name).sort()).toEqual(['Sunday', 'Sunday (restored)'])
  })

  it('refuses damaged, truncated, or foreign files without changing the library', async () => {
    const a = await filled()
    const file = join(a.tmp, 'full.shepbackup')
    await writeBackupFile(file, await collectBackup(a.db, a.dirs, [...all]), a.dirs)
    const data = await fs.readFile(file)
    const cut = join(a.tmp, 'cut.shepbackup')
    await fs.writeFile(cut, data.subarray(0, data.length - 5))
    await expect(readBackupIndex(cut)).rejects.toThrow(/cut short|damaged/)
    const foreign = join(a.tmp, 'x.shepbackup')
    await fs.writeFile(foreign, 'hello world\n')
    await expect(readBackupIndex(foreign)).rejects.toThrow(/not a CueDeck backup/)
    // a media file whose bytes were changed is not restored
    const bad = Buffer.from(data)
    const at = bad.indexOf(Buffer.from('fake image one'))
    bad[at] = 0x58
    const tampered = join(a.tmp, 'tampered.shepbackup')
    await fs.writeFile(tampered, bad)
    const b = await world()
    const r = await restoreBackup(b.db, b.dirs, tampered, [...all])
    expect(r.media.added).toBe(1)
    expect(r.warnings.join(' ')).toMatch(/damaged/)
    expect((await fs.readdir(b.dirs.root)).filter((f) => f.endsWith('.partial'))).toEqual([])
  })

  it('rejects manifests that are the wrong shape', () => {
    expect(parseBackupManifest({}).ok).toBe(false)
    expect(parseBackupManifest({ format: 'shepherd/backup', version: 9 }).ok).toBe(false)
    expect(BACKUP_MAGIC).toBe('SHEPHERD-BACKUP 1')
  })
})

describe('CCLI usage history in backups', () => {
  it('carries usage to another computer, linked to the songs, matching deleted songs by title, never doubling', async () => {
    const { recordSongUse, usageReport } = await import('../src/main/usageRepo')
    const { deleteSong } = await import('../src/main/songRepo')
    const a = await world()
    const kept = createSong(a.db, song({ title: 'Kept', ccliNumber: '11' }))
    const gone = createSong(a.db, song({ title: 'Gone', ccliNumber: '22' }))
    const unknown = createSong(a.db, song({ title: 'Nobody has this', ccliNumber: '' }))
    recordSongUse(a.db, kept.id, '2026-10-04')
    recordSongUse(a.db, kept.id, '2026-10-11')
    recordSongUse(a.db, gone.id, '2026-10-04')
    recordSongUse(a.db, unknown.id, '2026-10-04')
    deleteSong(a.db, gone.id)
    deleteSong(a.db, unknown.id)
    const c = await collectBackup(a.db, a.dirs, ['usage'])
    expect(c.manifest.songs.map((s) => s.title)).toEqual(['Kept']) // deleted songs are not brought back as songs
    expect(c.manifest.usage).toHaveLength(4)
    const file = join(a.tmp, 'u.shepbackup')
    await writeBackupFile(file, c, a.dirs)
    expect((await previewBackup(file)).usage).toBe(4)

    const b = await world()
    createSong(b.db, song({ title: 'gone', ccliNumber: '22' })) // the other computer has the deleted song
    const r = await restoreBackup(b.db, b.dirs, file, ['usage'])
    expect(r.usage).toEqual({ added: 3, existing: 0, skipped: 1 })
    expect(r.warnings.join(' ')).toMatch(/1 use of songs that are not in this library/)
    const rep = usageReport(b.db, '2026-10-01', '2026-10-31')
    expect(rep.rows.map((x) => [x.title, x.uses])).toEqual([['Kept', 2], ['Gone', 1]])
    const again = await restoreBackup(b.db, b.dirs, file, ['usage'])
    expect(again.usage.added).toBe(0)
    expect(usageReport(b.db, '2026-10-01', '2026-10-31').totalUses).toBe(3)
  })
  it('reads older backups without usage, and rejects a damaged usage entry', () => {
    const base = { format: 'shepherd/backup', version: 1, createdAt: '2026-01-01T00:00:00Z', modules: ['usage'], media: [], songs: [], presentations: [], themes: [], playlists: [] }
    const old = parseBackupManifest(base)
    expect(old.ok && old.manifest.usage).toEqual([])
    expect(parseBackupManifest({ ...base, usage: [{ song: 3, day: '2026-01-01', at: '', title: 'X', author: '', copyright: '', ccliNumber: '' }] }).ok).toBe(false)
    expect(parseBackupManifest({ ...base, usage: [{ song: null, day: 'Sunday', at: '', title: 'X', author: '', copyright: '', ccliNumber: '' }] }).ok).toBe(false)
  })
})
