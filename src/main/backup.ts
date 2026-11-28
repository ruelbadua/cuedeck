import { createHash } from 'crypto'
import { createReadStream, createWriteStream, promises as fs } from 'fs'
import { join } from 'path'
import { pipeline } from 'stream/promises'
import { Transform } from 'stream'
import type { SqlDb } from './migrate'
import { getSong, createSong, findSameSong } from './songRepo'
import { createPresentation, getPresentation, listPresentations, setPresentationGroup } from './presentationRepo'
import { createTheme, listThemes } from './themeRepo'
import { addItem, createPlaylist, getPlaylist, listPlaylists, setItemGroup, setPlaylistGroup, updateItem } from './playlistRepo'
import { allLiveAssets, findBySha, getAsset, insertAsset, listAssets, ownerOf, restoreAsset } from './mediaRepo'
import { assetPath, type MediaDirs } from './mediaFiles'
import { allUses, importUse } from './usageRepo'
import { getSermon, saveSermon } from './sermonRepo'
import { toSongInput } from '@shared/nativeFormat'
import {
  BACKUP_MAGIC, MAX_MANIFEST_BYTES, mapPresentationMedia, mapSongMedia, mapThemeMedia, parseBackupManifest, previewOf,
  type BackupManifest, type BackupMedia, type BackupModule, type BackupPlaylistItem, type BackupPreview, type BackupUsage, type RestoreResult
} from '@shared/backup'
import type { BibleOptions, PresentationInput, SongFull, SongInput } from '@shared/types'

const songForBackup = (s: SongFull): SongInput => ({
  ...toSongInput(s), backgroundMedia: s.backgroundMedia, sections: s.sections.map((sec) => ({ ...sec, slides: sec.slides.map((x) => ({ ...x })) }))
})
const presentationInput = (p: PresentationInput): PresentationInput => ({
  title: p.title, category: p.category, isTemplate: p.isTemplate, background: p.background, backgroundMedia: p.backgroundMedia, format: p.format, slides: p.slides
})
const extOfFile = (name: string): string => (/\.([a-z0-9]{1,5})$/i.exec(name)?.[1] ?? 'bin').toLowerCase()

// ---------- Making a backup ----------

export interface Collected { manifest: BackupManifest; files: { sha: string; fileName: string; size: number }[] }

export async function collectBackup(db: SqlDb, dirs: MediaDirs, modules: BackupModule[], now = new Date()): Promise<Collected> {
  const want = new Set(modules)
  const songs: SongInput[] = []
  const songIdx = new Map<number, number>()
  const presentations: PresentationInput[] = []
  const presIdx = new Map<number, number>()
  const presentationGroups: string[] = []
  const addSong = (id: number): number | null => {
    const have = songIdx.get(id)
    if (have !== undefined) return have
    const s = getSong(db, id)
    if (!s) return null
    songs.push(songForBackup(s))
    songIdx.set(id, songs.length - 1)
    return songs.length - 1
  }
  const addPres = (id: number): number | null => {
    const have = presIdx.get(id)
    if (have !== undefined) return have
    const p = getPresentation(db, id)
    if (!p || p.builtin) return null // built-in templates come with the app
    presentations.push(presentationInput(p))
    presentationGroups.push(String((db.prepare('SELECT group_name AS g FROM presentations WHERE id = ?').get(id) as { g: string } | undefined)?.g ?? ''))
    presIdx.set(id, presentations.length - 1)
    return presentations.length - 1
  }

  if (want.has('songs')) for (const r of db.prepare('SELECT id FROM songs WHERE deleted_at IS NULL ORDER BY title COLLATE NOCASE').all() as { id: number }[]) addSong(Number(r.id))
  if (want.has('presentations')) for (const p of listPresentations(db, { query: '', templates: false, trashed: false }).concat(listPresentations(db, { query: '', templates: true, trashed: false }))) addPres(p.id)

  const themes = want.has('themes') ? listThemes(db).filter((t) => !t.builtin).map((t) => ({ name: t.name, category: t.category, data: t.data })) : []

  const playlists: BackupManifest['playlists'] = []
  if (want.has('playlists')) {
    for (const sum of listPlaylists(db, false)) {
      const pl = getPlaylist(db, sum.id)
      if (!pl) continue
      const raw = db.prepare('SELECT id, item_type, ref_text, group_name FROM playlist_items WHERE playlist_id = ? ORDER BY position, id').all(sum.id) as { id: number; item_type: string; ref_text: string | null; group_name: string }[]
      const specOf = new Map(raw.map((r) => [Number(r.id), r.ref_text]))
      const items: BackupPlaylistItem[] = []
      const itemGroups: string[] = []
      const groupOf = new Map(raw.map((r) => [Number(r.id), String(r.group_name ?? '')]))
      for (const it of pl.items) {
        const before = items.length
        if (it.type === 'song' && it.refId !== null) {
          const i = addSong(it.refId)
          if (i !== null) items.push({ type: 'song', song: i, notes: it.notes, transpose: it.transpose })
        } else if (it.type === 'presentation' && it.refId !== null) {
          const i = addPres(it.refId)
          if (i !== null) items.push({ type: 'presentation', presentation: i, notes: it.notes })
        } else if (it.type === 'media' && it.refId !== null) {
          if (getAsset(db, it.refId)) items.push({ type: 'media', mediaId: it.refId, notes: it.notes })
        } else if (it.type === 'slide' && it.custom) {
          items.push({ type: 'slide', title: it.custom.title, text: it.custom.text, background: it.custom.background, media: it.custom.media ?? null, notes: it.notes })
        } else if (it.type === 'bible') {
          try {
            const spec = JSON.parse(specOf.get(it.id) ?? '') as { translation?: unknown; reference?: unknown; options?: unknown }
            if (typeof spec.translation === 'string' && typeof spec.reference === 'string' && spec.options && typeof spec.options === 'object') {
              items.push({ type: 'bible', translation: spec.translation, reference: spec.reference, options: spec.options as BibleOptions, notes: it.notes })
            }
          } catch { /* a damaged item is left out */ }
        }
        if (items.length > before) itemGroups.push(groupOf.get(it.id) ?? '')
      }
      const notes = getSermon(db, pl.id)
      playlists.push({ meta: { name: pl.name, eventName: pl.eventName, serviceDate: pl.serviceDate, isTemplate: pl.isTemplate }, items, group: sum.group, itemGroups, ...(notes.body.trim() ? { sermon: { title: notes.title, body: notes.body } } : {}) })
    }
  }

  // CCLI usage: a song still in the library travels with it (so the history follows it to the new computer); a deleted one keeps only its details.
  const usage: BackupUsage[] = []
  if (want.has('usage')) {
    for (const u of allUses(db)) {
      const alive = (db.prepare('SELECT deleted_at FROM songs WHERE id = ?').get(u.songId) as { deleted_at: string | null } | undefined)
      const song = alive && alive.deleted_at === null ? addSong(u.songId) : null
      usage.push({ song, day: u.day, at: u.at, title: u.title, author: u.author, copyright: u.copyright, ccliNumber: u.ccliNumber })
    }
  }

  // Which media files do the collected things use? With the Media module, every file goes in; otherwise only references.
  const used = new Set<number>()
  const note = (id: number): number => { used.add(id); return id }
  songs.forEach((s) => mapSongMedia(s, note))
  presentations.forEach((p) => mapPresentationMedia(p, note))
  themes.forEach((t) => mapThemeMedia(t.data, note))
  playlists.forEach((p) => p.items.forEach((it) => {
    if (it.type === 'media') used.add(it.mediaId)
    if (it.type === 'slide' && it.media && it.media.kind !== 'motion') used.add(it.media.assetId)
  }))
  // The whole library, plus the slide pictures that imported presentations need.
  const assets = want.has('media') ? [...listAssets(db, { query: '', type: null, category: null, trashed: false }), ...allLiveAssets(db).filter((a) => used.has(a.id) && ownerOf(db, a.id) === 'slides')] : [...used].map((id) => getAsset(db, id)).filter((a) => a !== null && !a.deleted)
  const media: BackupMedia[] = []
  const files: Collected['files'] = []
  const seen = new Set<string>()
  for (const a of assets) {
    if (!a) continue
    let size = 0
    let has = false
    if (want.has('media') && a.sha256) {
      try { size = (await fs.stat(assetPath(dirs, a.fileName))).size; has = true } catch { has = false }
    }
    media.push({ id: a.id, name: a.name, category: a.category, mime: a.mime, sha256: a.sha256, sizeBytes: has ? size : a.sizeBytes, ext: extOfFile(a.fileName), hasFile: has })
    if (has && !seen.has(a.sha256)) { seen.add(a.sha256); files.push({ sha: a.sha256, fileName: a.fileName, size }) }
  }
  return { manifest: { format: 'shepherd/backup', version: 1, createdAt: now.toISOString(), modules, media: media.filter((m) => /^[0-9a-f]{64}$/.test(m.sha256)), songs, presentations, presentationGroups, themes, playlists, usage }, files }
}

/** Writes to a temporary file first, so a failed backup never replaces a good one. Returns the size in bytes. */
export async function writeBackupFile(path: string, c: Collected, dirs: MediaDirs): Promise<number> {
  const tmp = `${path}.partial`
  const out = createWriteStream(tmp)
  const write = (chunk: Buffer | string): Promise<void> => new Promise((res, rej) => { out.write(chunk, (e) => (e ? rej(e) : res())) })
  try {
    const json = Buffer.from(JSON.stringify(c.manifest), 'utf8')
    await write(`${BACKUP_MAGIC}\nM ${json.length}\n`)
    await write(json)
    await write('\n')
    for (const f of c.files) {
      await write(`B ${f.sha} ${f.size}\n`)
      let sent = 0
      await new Promise<void>((resolve, reject) => {
        const rs = createReadStream(assetPath(dirs, f.fileName))
        rs.on('data', (chunk) => {
          sent += (chunk as Buffer).length
          if (!out.write(chunk)) { rs.pause(); out.once('drain', () => rs.resume()) }
        })
        rs.on('end', resolve)
        rs.on('error', reject)
      })
      if (sent !== f.size) throw new Error('A media file changed while the backup was being written. Try again.')
      await write('\n')
    }
    await new Promise<void>((resolve, reject) => { out.end(() => resolve()); out.on('error', reject) })
    await fs.rename(tmp, path)
    return (await fs.stat(path)).size
  } catch (e) {
    out.destroy()
    await fs.rm(tmp, { force: true })
    throw e
  }
}

// ---------- Reading a backup ----------

export interface BackupIndex { manifest: BackupManifest; blobs: Map<string, { start: number; size: number }> }

async function readLine(fh: fs.FileHandle, pos: number): Promise<{ line: string; next: number }> {
  const buf = Buffer.alloc(200)
  const { bytesRead } = await fh.read(buf, 0, 200, pos)
  const nl = buf.subarray(0, bytesRead).indexOf(10)
  if (nl < 0) throw new Error('This file is not a valid backup, or it is damaged.')
  return { line: buf.subarray(0, nl).toString('utf8'), next: pos + nl + 1 }
}

export async function readBackupIndex(path: string): Promise<BackupIndex> {
  const fh = await fs.open(path, 'r')
  try {
    const size = (await fh.stat()).size
    const head = await readLine(fh, 0)
    if (head.line !== BACKUP_MAGIC) throw new Error('This is not a CueDeck backup file.')
    const m = await readLine(fh, head.next)
    const len = /^M (\d+)$/.exec(m.line)
    if (!len || Number(len[1]) > MAX_MANIFEST_BYTES || m.next + Number(len[1]) > size) throw new Error('This backup is damaged.')
    const json = Buffer.alloc(Number(len[1]))
    await fh.read(json, 0, json.length, m.next)
    let raw: unknown
    try { raw = JSON.parse(json.toString('utf8')) } catch { throw new Error('This backup is damaged.') }
    const parsed = parseBackupManifest(raw)
    if (!parsed.ok) throw new Error(parsed.error)
    const blobs = new Map<string, { start: number; size: number }>()
    let pos = m.next + json.length + 1
    while (pos < size) {
      const h = await readLine(fh, pos)
      const b = /^B ([0-9a-f]{64}) (\d+)$/.exec(h.line)
      if (!b) throw new Error('This backup is damaged.')
      const n = Number(b[2])
      if (h.next + n > size) throw new Error('This backup is incomplete (the file was cut short).')
      blobs.set(b[1], { start: h.next, size: n })
      pos = h.next + n + 1
    }
    return { manifest: parsed.manifest, blobs }
  } finally { await fh.close() }
}

export const previewBackup = async (path: string): Promise<BackupPreview> => previewOf((await readBackupIndex(path)).manifest)

// ---------- Restoring ----------

/** Copies one stored file into the library, checking its content matches. Nothing is kept if it does not. */
async function restoreBlob(dirs: MediaDirs, path: string, at: { start: number; size: number }, sha: string, ext: string): Promise<{ fileName: string }> {
  const tmp = join(dirs.root, `.restore-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}.partial`)
  const hash = createHash('sha256')
  try {
    await pipeline(
      createReadStream(path, { start: at.start, end: at.start + at.size - 1 }),
      new Transform({ transform(chunk, _enc, cb) { hash.update(chunk); cb(null, chunk) } }),
      createWriteStream(tmp)
    )
    if (hash.digest('hex') !== sha) throw new Error('A media file in the backup is damaged.')
    const fileName = `${sha.slice(0, 16)}.${ext}`
    await fs.rename(tmp, assetPath(dirs, fileName))
    return { fileName }
  } catch (e) {
    await fs.rm(tmp, { force: true })
    throw e
  }
}

const stable = (p: PresentationInput): string => JSON.stringify({ ...presentationInput(p), slides: p.slides.map(({ id: _id, ...rest }) => rest) })

function findSamePresentation(db: SqlDb, p: PresentationInput): number | null {
  for (const r of db.prepare('SELECT id FROM presentations WHERE title = ? AND deleted_at IS NULL AND builtin = 0').all(p.title.trim()) as { id: number }[]) {
    const have = getPresentation(db, Number(r.id))
    if (have && stable(have) === stable(p)) return have.id
  }
  return null
}

export async function restoreBackup(db: SqlDb, dirs: MediaDirs, path: string, modules: BackupModule[]): Promise<RestoreResult> {
  const { manifest: m, blobs } = await readBackupIndex(path)
  const want = new Set(modules.filter((x) => m.modules.includes(x) || x === 'media'))
  const res: RestoreResult = {
    songs: { added: 0, existing: 0 }, presentations: { added: 0, existing: 0 }, themes: { added: 0, existing: 0 },
    playlists: { added: 0, existing: 0 }, usage: { added: 0, existing: 0, skipped: 0 }, media: { added: 0, existing: 0, missing: 0 }, warnings: []
  }

  // Which media does what we are restoring need? (Everything, when the Media module is selected.)
  const needed = new Set<number>()
  const note = (id: number): number => { needed.add(id); return id }
  if (want.has('songs') || want.has('playlists')) m.songs.forEach((s) => mapSongMedia(s, note))
  if (want.has('presentations') || want.has('playlists')) m.presentations.forEach((p) => mapPresentationMedia(p, note))
  if (want.has('themes')) m.themes.forEach((t) => mapThemeMedia(t.data, note))
  if (want.has('playlists')) m.playlists.forEach((p) => p.items.forEach((it) => { if (it.type === 'media') needed.add(it.mediaId); if (it.type === 'slide' && it.media && it.media.kind !== 'motion') needed.add(it.media.assetId) }))

  const ids = new Map<number, number>()
  for (const a of m.media) {
    if (!want.has('media') && !needed.has(a.id)) continue
    const have = findBySha(db, a.sha256)
    if (have) {
      if (have.deleted) restoreAsset(db, have.id)
      ids.set(a.id, have.id)
      res.media.existing++
      continue
    }
    const at = blobs.get(a.sha256)
    if (!a.hasFile || !at) { res.media.missing++; continue }
    try {
      const { fileName } = await restoreBlob(dirs, path, at, a.sha256, a.ext)
      ids.set(a.id, insertAsset(db, { category: a.category, name: a.name, fileName, sha256: a.sha256, sizeBytes: a.sizeBytes, mime: a.mime }).id)
      res.media.added++
    } catch (e) {
      res.media.missing++
      res.warnings.push(`“${a.name}” could not be restored: ${(e as Error).message}`)
    }
  }
  const mapper = (old: number): number | null => ids.get(old) ?? null
  let lost = 0
  const counting = (old: number): number | null => { const n = mapper(old); if (n === null) lost++; return n }
  if (res.media.missing) res.warnings.push(`${res.media.missing} media file${res.media.missing === 1 ? ' was' : 's were'} not in the backup and not in this library. Backgrounds that used them were left plain.`)

  const songIds = new Map<number, number>()
  const ensureSong = (i: number): number => {
    const have = songIds.get(i)
    if (have !== undefined) return have
    const s = mapSongMedia(m.songs[i], counting)
    const same = findSameSong(db, s)
    if (same !== null) { songIds.set(i, same); return same }
    const made = createSong(db, s).id
    songIds.set(i, made)
    res.songs.added++
    return made
  }
  const presIds = new Map<number, number>()
  const ensurePres = (i: number): number => {
    const have = presIds.get(i)
    if (have !== undefined) return have
    const p = mapPresentationMedia(m.presentations[i], counting)
    const same = findSamePresentation(db, p)
    if (same !== null) { presIds.set(i, same); return same }
    const made = createPresentation(db, p).id
    const g = m.presentationGroups?.[i]
    if (g) setPresentationGroup(db, made, g)
    presIds.set(i, made)
    res.presentations.added++
    return made
  }

  if (want.has('songs')) m.songs.forEach((_s, i) => { const before = res.songs.added; ensureSong(i); if (res.songs.added === before) res.songs.existing++ })
  if (want.has('presentations')) m.presentations.forEach((_p, i) => { const before = res.presentations.added; ensurePres(i); if (res.presentations.added === before) res.presentations.existing++ })

  if (want.has('themes')) {
    for (const t of m.themes) {
      const data = mapThemeMedia(t.data, counting)
      const same = (db.prepare('SELECT format_json FROM themes WHERE name = ? AND deleted_at IS NULL').get(t.name.trim()) as { format_json: string } | undefined)
      if (same && JSON.stringify(JSON.parse(same.format_json)) === JSON.stringify(data)) { res.themes.existing++; continue }
      let name = t.name.trim()
      for (let n = 1; db.prepare('SELECT 1 AS x FROM themes WHERE name = ?').get(name); n++) name = `${t.name.trim()} (restored${n > 1 ? ` ${n}` : ''})`
      createTheme(db, name, t.category, data)
      res.themes.added++
    }
  }

  if (want.has('playlists')) {
    const signature = (name: string, date: string | null, titles: string[]): string => JSON.stringify([name, date, titles])
    const existing = new Set<string>()
    for (const sum of listPlaylists(db, false)) {
      const pl = getPlaylist(db, sum.id)
      if (pl) existing.add(signature(pl.name, pl.serviceDate, pl.items.map((x) => `${x.type}:${x.title}`)))
    }
    for (const p of m.playlists) {
      const titleOf = (it: BackupPlaylistItem): string =>
        it.type === 'song' ? `song:${m.songs[it.song].title}` : it.type === 'presentation' ? `presentation:${m.presentations[it.presentation].title}` :
        it.type === 'slide' ? `slide:${it.title}` : it.type === 'media' ? `media:${m.media.find((x) => x.id === it.mediaId)?.name ?? ''}` : `bible:${it.reference}`
      if (existing.has(signature(p.meta.name, p.meta.serviceDate, p.items.map(titleOf)))) { res.playlists.existing++; continue }
      let name = p.meta.name
      for (let n = 1; db.prepare('SELECT 1 AS x FROM playlists WHERE name = ? AND deleted_at IS NULL').get(name); n++) name = `${p.meta.name} (restored${n > 1 ? ` ${n}` : ''})`
      const pl = createPlaylist(db, { ...p.meta, name })
      if (p.group) setPlaylistGroup(db, pl.id, p.group)
      if (p.sermon) saveSermon(db, pl.id, p.sermon.title, p.sermon.body)
      p.items.forEach((it, at) => {
        let after = null as ReturnType<typeof addItem> | null
        if (it.type === 'song') after = addItem(db, pl.id, { type: 'song', songId: ensureSong(it.song) })
        else if (it.type === 'presentation') after = addItem(db, pl.id, { type: 'presentation', presentationId: ensurePres(it.presentation) })
        else if (it.type === 'media') {
          const id = mapper(it.mediaId)
          if (id === null) { res.warnings.push(`A media item in “${name}” was left out: its file is not available.`); return }
          after = addItem(db, pl.id, { type: 'media', assetId: id })
        } else if (it.type === 'slide') after = addItem(db, pl.id, { type: 'slide', title: it.title, text: it.text, background: it.background, media: it.media && it.media.kind === 'motion' ? it.media : it.media && mapper(it.media.assetId) !== null ? { ...it.media, assetId: mapper(it.media.assetId) as number } : null })
        else after = addItem(db, pl.id, { type: 'bible', translation: it.translation, reference: it.reference, options: it.options })
        const added = after.items[after.items.length - 1]
        const patch: { notes?: string; transpose?: number } = {}
        if (it.notes) patch.notes = it.notes
        if (it.type === 'song' && it.transpose) patch.transpose = it.transpose
        if (Object.keys(patch).length) updateItem(db, pl.id, added.id, patch)
        const g = p.itemGroups?.[at]
        if (g) setItemGroup(db, pl.id, [added.id], g)
      })
      res.playlists.added++
    }
  }
  if (want.has('usage') && m.usage?.length) {
    // A song no longer in the library is matched by title (and CCLI number when there is one) to a song you have.
    const byTitle = (u: BackupUsage): number | null => {
      const r = db.prepare(`SELECT id FROM songs WHERE title = ? COLLATE NOCASE AND (? = '' OR ccli_number = ?) ORDER BY deleted_at IS NOT NULL, id LIMIT 1`).get(u.title, u.ccliNumber, u.ccliNumber) as { id: number } | undefined
      return r ? Number(r.id) : null
    }
    for (const u of m.usage) {
      const songId = u.song !== null ? ensureSong(u.song) : byTitle(u)
      if (songId === null) { res.usage.skipped++; continue }
      if (importUse(db, { songId, day: u.day, at: u.at, title: u.title, author: u.author, copyright: u.copyright, ccliNumber: u.ccliNumber })) res.usage.added++
      else res.usage.existing++
    }
    if (res.usage.skipped) res.warnings.push(`${res.usage.skipped} use${res.usage.skipped === 1 ? '' : 's'} of songs that are not in this library ${res.usage.skipped === 1 ? 'was' : 'were'} left out of the usage history.`)
  }
  if (lost > 0) res.warnings.push(`${lost} background${lost === 1 ? '' : 's'} used a media file that is not in this library and ${lost === 1 ? 'was' : 'were'} left plain.`)
  return res
}
