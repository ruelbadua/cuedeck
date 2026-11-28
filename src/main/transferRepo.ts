import { tx, type SqlDb } from './migrate'
import { createSong, findDuplicates, findSameSong, getSong } from './songRepo'
import { getPlaylist } from './playlistRepo'
import { toSongInput } from '@shared/nativeFormat'
import type {
  ExportItem, ImportItem, ImportResult, PlaylistExport, PlaylistImportPreview, PlaylistImportResult, PlaylistMeta, SongInput
} from '@shared/types'

export interface ParsedFile { name: string; song: SongInput; warnings: string[] }

/** Adds duplicate warnings to parsed songs. Nothing is written. */
export function previewSongImport(db: SqlDb, parsed: ParsedFile[]): ImportItem[] {
  return parsed.map((p) => ({
    name: p.name, song: p.song, warnings: p.warnings,
    duplicates: findDuplicates(db, { title: p.song.title, firstSlide: p.song.sections[0]?.slides[0]?.body ?? '' })
  }))
}

/** Always creates new songs. Existing songs are never overwritten. */
export function importSongs(db: SqlDb, songs: SongInput[]): ImportResult {
  const out: ImportResult = { created: 0, failed: [] }
  for (const s of songs) {
    try { createSong(db, s); out.created++ } catch (e) { out.failed.push({ title: s.title, error: (e as Error).message }) }
  }
  return out
}

/** Same as importSongs but lets the event loop breathe every few songs, so a large import cannot stall live output commands. */
export async function importSongsYielding(db: SqlDb, songs: SongInput[], every = 5): Promise<ImportResult> {
  const out: ImportResult = { created: 0, failed: [] }
  for (let i = 0; i < songs.length; i++) {
    try { createSong(db, songs[i]); out.created++ } catch (e) { out.failed.push({ title: songs[i].title, error: (e as Error).message }) }
    if (i % every === every - 1) await new Promise<void>((resolve) => setImmediate(resolve))
  }
  return out
}

export function songsForExport(db: SqlDb, ids: number[] | 'all'): SongInput[] {
  const list = ids === 'all'
    ? (db.prepare('SELECT id FROM songs WHERE deleted_at IS NULL ORDER BY title COLLATE NOCASE').all() as { id: number }[]).map((r) => Number(r.id))
    : ids
  const out: SongInput[] = []
  for (const id of list) {
    const s = getSong(db, id)
    if (s) out.push(toSongInput(s))
  }
  return out
}

export function playlistForExport(db: SqlDb, id: number): { meta: PlaylistMeta; items: ExportItem[]; skipped: number } {
  const p = getPlaylist(db, id)
  if (!p) throw new Error('That playlist no longer exists.')
  const items: ExportItem[] = []
  let skipped = 0
  for (const it of p.items) {
    if (it.type === 'song' && it.refId !== null) {
      const s = getSong(db, it.refId)
      if (s) items.push({ type: 'song', song: toSongInput(s), notes: it.notes })
      else skipped++
    } else if (it.custom) {
      items.push({ type: 'slide', title: it.custom.title, text: it.custom.text, background: it.custom.background, notes: it.notes })
    } else skipped++ // media items: the files are not inside playlist files
  }
  return { meta: { name: p.name, eventName: p.eventName, serviceDate: p.serviceDate, isTemplate: p.isTemplate }, items, skipped }
}

export function previewPlaylistImport(db: SqlDb, payload: PlaylistExport): PlaylistImportPreview {
  let matched = 0
  let fresh = 0
  let slides = 0
  for (const it of payload.items) {
    if (it.type === 'slide') slides++
    else if (findSameSong(db, it.song) !== null) matched++
    else fresh++
  }
  return { playlist: payload, slideItems: slides, songsMatched: matched, songsNew: fresh }
}

/**
 * Creates a NEW playlist. Songs that already exist (same title and opening slide) are reused;
 * others are added to the library. Nothing existing is changed or overwritten.
 */
export function importPlaylist(db: SqlDb, payload: PlaylistExport): PlaylistImportResult {
  let created = 0
  let reused = 0
  const refs: (number | null)[] = []
  for (const it of payload.items) {
    if (it.type === 'slide') { refs.push(null); continue }
    const existing = findSameSong(db, it.song)
    if (existing !== null) { refs.push(existing); reused++ } else { refs.push(createSong(db, it.song).id); created++ }
  }
  const taken = db.prepare('SELECT 1 AS x FROM playlists WHERE name = ? AND deleted_at IS NULL').get(payload.playlist.name)
  const name = taken ? `${payload.playlist.name} (imported)` : payload.playlist.name
  const id = tx(db, () => {
    const t = new Date().toISOString()
    const m = payload.playlist
    const r = db.prepare('INSERT INTO playlists(name, event_name, service_date, is_template, created_at, updated_at) VALUES (?,?,?,?,?,?)')
      .run(name, m.eventName, m.serviceDate, m.isTemplate ? 1 : 0, t, t)
    const pid = Number(r.lastInsertRowid)
    payload.items.forEach((it, i) => {
      if (it.type === 'song') {
        db.prepare("INSERT INTO playlist_items(playlist_id, position, item_type, ref_id, operator_notes) VALUES (?, ?, 'song', ?, ?)").run(pid, i, refs[i], it.notes)
      } else {
        db.prepare("INSERT INTO playlist_items(playlist_id, position, item_type, ref_text, operator_notes) VALUES (?, ?, 'slide', ?, ?)")
          .run(pid, i, JSON.stringify({ title: it.title, text: it.text, background: it.background }), it.notes)
      }
    })
    return pid
  })
  return { playlist: getPlaylist(db, id) as NonNullable<ReturnType<typeof getPlaylist>>, songsCreated: created, songsReused: reused }
}
