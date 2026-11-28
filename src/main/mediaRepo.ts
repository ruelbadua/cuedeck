import { parseMarkers, type MediaMarker } from '@shared/markers'
import type { SqlDb } from './migrate'
import { parseBackgroundMedia } from '@shared/media'
import type { MediaAsset, MediaCategory, MediaListQuery, MediaMeta, MediaType, MediaUsage } from '@shared/types'

interface Row {
  id: number; kind: string; display_name: string; relative_path: string; sha256: string | null; size_bytes: number | null
  width: number | null; height: number | null; duration_ms: number | null; thumbnail_path: string | null
  created_at: string; deleted_at: string | null; mime: string | null; probe_error: string | null; markers_json?: string | null
}

const toAsset = (r: Row): MediaAsset => ({
  id: Number(r.id), category: r.kind as MediaCategory, type: ((r.mime ?? 'image/').split('/')[0] as MediaType), mime: r.mime ?? '',
  name: r.display_name, fileName: r.relative_path, sha256: r.sha256 ?? '', sizeBytes: Number(r.size_bytes ?? 0),
  width: r.width === null ? null : Number(r.width), height: r.height === null ? null : Number(r.height),
  durationMs: r.duration_ms === null ? null : Number(r.duration_ms), hasThumbnail: !!r.thumbnail_path,
  probeError: r.probe_error, createdAt: r.created_at, deleted: r.deleted_at !== null,
  ...(r.markers_json ? { markers: parseMarkers(safeJson(r.markers_json)) } : {})
})
const esc = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`)

export function listAssets(db: SqlDb, q: MediaListQuery): MediaAsset[] {
  const like = `%${esc(q.query.trim())}%`
  const rows = db.prepare(`SELECT * FROM media_assets WHERE (deleted_at IS NOT NULL) = ?
      AND (? = '' OR display_name LIKE ? ESCAPE '\\')
      AND (? IS NULL OR mime LIKE ? ESCAPE '\\')
      AND (? IS NULL OR kind = ?)
      AND owner IS NULL
    ORDER BY created_at DESC, id DESC`)
    .all(q.trashed ? 1 : 0, q.query.trim(), like, q.type, q.type ? `${q.type}/%` : null, q.category, q.category) as Row[]
  return rows.map(toAsset)
}

export function getAsset(db: SqlDb, id: number): MediaAsset | null {
  const r = db.prepare('SELECT * FROM media_assets WHERE id = ?').get(id) as Row | undefined
  return r ? toAsset(r) : null
}
export function findBySha(db: SqlDb, sha: string): MediaAsset | null {
  const r = db.prepare('SELECT * FROM media_assets WHERE sha256 = ? ORDER BY id LIMIT 1').get(sha) as Row | undefined
  return r ? toAsset(r) : null
}

export function insertAsset(db: SqlDb, a: { category: MediaCategory; name: string; fileName: string; sha256: string; sizeBytes: number; mime: string }): MediaAsset {
  const r = db.prepare('INSERT INTO media_assets(kind, display_name, relative_path, sha256, size_bytes, mime) VALUES (?,?,?,?,?,?)')
    .run(a.category, a.name, a.fileName, a.sha256, a.sizeBytes, a.mime)
  return getAsset(db, Number(r.lastInsertRowid)) as MediaAsset
}

const touch = (db: SqlDb, sql: string, ...p: unknown[]): void => {
  if (Number(db.prepare(sql).run(...p).changes) !== 1) throw new Error('That media file no longer exists.')
}
export const renameAsset = (db: SqlDb, id: number, name: string): void => touch(db, 'UPDATE media_assets SET display_name = ? WHERE id = ?', name, id)
export const setCategory = (db: SqlDb, id: number, c: MediaCategory): void => touch(db, 'UPDATE media_assets SET kind = ? WHERE id = ?', c, id)
export const trashAsset = (db: SqlDb, id: number): void => touch(db, 'UPDATE media_assets SET deleted_at = ? WHERE id = ?', new Date().toISOString(), id)
export const restoreAsset = (db: SqlDb, id: number): void => touch(db, 'UPDATE media_assets SET deleted_at = NULL WHERE id = ?', id)

export function setMeta(db: SqlDb, id: number, m: Omit<MediaMeta, 'thumbnail'> & { thumbnailPath: string | null }): void {
  touch(db, 'UPDATE media_assets SET width = ?, height = ?, duration_ms = ?, thumbnail_path = ?, probe_error = ? WHERE id = ?',
    m.width, m.height, m.durationMs === null ? null : Math.round(m.durationMs), m.thumbnailPath, m.probeError, id)
}

export function replaceFileRow(db: SqlDb, id: number, f: { fileName: string; sha256: string; sizeBytes: number; mime: string }): void {
  touch(db, 'UPDATE media_assets SET relative_path = ?, sha256 = ?, size_bytes = ?, mime = ?, width = NULL, height = NULL, duration_ms = NULL, thumbnail_path = NULL, probe_error = NULL WHERE id = ?',
    f.fileName, f.sha256, f.sizeBytes, f.mime, id)
}

export function thumbnailPath(db: SqlDb, id: number): string | null {
  const r = db.prepare('SELECT thumbnail_path FROM media_assets WHERE id = ?').get(id) as { thumbnail_path: string | null } | undefined
  return r?.thumbnail_path ?? null
}

interface Ref { assetId: number; kind: 'song' | 'theme' | 'playlist'; name: string }

const mediaId = (json: string): number | null => {
  try { return parseBackgroundMedia((JSON.parse(json) as { media?: unknown }).media)?.assetId || null } catch { return null }
}

/** Everything in the library that points at a media file: song and slide backgrounds, themes, playlist media items. */
export function references(db: SqlDb): Ref[] {
  const out: Ref[] = []
  for (const r of db.prepare(`SELECT title, default_format_json AS j FROM songs WHERE default_format_json LIKE '%"media"%'`).all() as { title: string; j: string }[]) {
    const id = mediaId(r.j)
    if (id !== null) out.push({ assetId: id, kind: 'song', name: r.title })
  }
  for (const r of db.prepare(`SELECT DISTINCT s.title AS title, sl.format_json AS j FROM slides sl JOIN songs s ON s.id = sl.song_id WHERE sl.format_json LIKE '%"media"%'`).all() as { title: string; j: string }[]) {
    const id = mediaId(r.j)
    if (id !== null) out.push({ assetId: id, kind: 'song', name: r.title })
  }
  for (const r of db.prepare(`SELECT name, format_json AS j FROM themes WHERE format_json LIKE '%"media"%'`).all() as { name: string; j: string }[]) {
    const id = mediaId(r.j)
    if (id !== null) out.push({ assetId: id, kind: 'theme', name: r.name })
  }
  for (const r of db.prepare(`SELECT p.name AS name, i.ref_id AS id FROM playlist_items i JOIN playlists p ON p.id = i.playlist_id WHERE i.item_type = 'media' AND i.ref_id IS NOT NULL`).all() as { name: string; id: number }[]) {
    out.push({ assetId: Number(r.id), kind: 'playlist', name: r.name })
  }
  return out
}

export function usage(db: SqlDb, id: number): MediaUsage {
  const refs = references(db).filter((r) => r.assetId === id)
  const names = (k: Ref['kind']) => [...new Set(refs.filter((r) => r.kind === k).map((r) => r.name))]
  const u = { songs: names('song'), themes: names('theme'), playlists: names('playlist'), total: 0 }
  u.total = u.songs.length + u.themes.length + u.playlists.length
  return u
}

export function unusedAssets(db: SqlDb): MediaAsset[] {
  const used = new Set(references(db).map((r) => r.assetId))
  return (db.prepare('SELECT * FROM media_assets ORDER BY id').all() as Row[]).map(toAsset).filter((a) => !used.has(a.id))
}

/** Deletes rows and returns the file names (and thumbnails) that should now be removed from disk. */
export function purgeRows(db: SqlDb, ids: number[]): { files: string[]; thumbs: string[] } {
  const files: string[] = []
  const thumbs: string[] = []
  for (const id of ids) {
    const r = db.prepare('SELECT relative_path, thumbnail_path FROM media_assets WHERE id = ?').get(id) as { relative_path: string; thumbnail_path: string | null } | undefined
    if (!r) continue
    db.prepare('DELETE FROM media_assets WHERE id = ?').run(id)
    files.push(r.relative_path)
    if (r.thumbnail_path) thumbs.push(r.thumbnail_path)
  }
  return { files, thumbs }
}

/** Pictures of slides kept with imported presentations ('slides'), or back in the media library (null). */
export const setOwner = (db: SqlDb, id: number, owner: 'slides' | null): void => { db.prepare('UPDATE media_assets SET owner = ? WHERE id = ?').run(owner, id) }
export const ownerOf = (db: SqlDb, id: number): 'slides' | null => ((db.prepare('SELECT owner FROM media_assets WHERE id = ?').get(id) as { owner: string | null } | undefined)?.owner === 'slides' ? 'slides' : null)
/** Every stored file, the media library's and the slide pictures of imported presentations. */
export const allLiveAssets = (db: SqlDb): MediaAsset[] => (db.prepare('SELECT * FROM media_assets WHERE deleted_at IS NULL ORDER BY id').all() as Row[]).map(toAsset)

const safeJson = (s: string): unknown => { try { return JSON.parse(s) } catch { return null } }
/** Saves a file's markers (sorted, at most 50). */
export function setMarkers(db: SqlDb, id: number, markers: MediaMarker[]): void {
  const list = parseMarkers(markers)
  db.prepare('UPDATE media_assets SET markers_json = ? WHERE id = ?').run(list.length ? JSON.stringify(list) : null, id)
}
