import { parseArrangements, type SongArrangement } from '@shared/arrangements'
import { hasMotion, isTextMotion, type TextMotion } from '@shared/textMotion'
import { isSlideColor } from '@shared/slideColors'
import { tx, type SqlDb } from './migrate'
import { parseKey, stripChords } from '@shared/chords'
import { parseFormatPatch, sanitizeFormat } from '@shared/format'
import { parseBackgroundMedia } from '@shared/media'
import type { BackgroundMedia, DuplicateMatch, DuplicateQuery, SongFull, SongInput, SongListQuery, SongSection, SongSummary, TextFormat } from '@shared/types'
import { isBgColor } from '@shared/format'

const now = () => new Date().toISOString()
const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`)
export const normalize = (s: string) =>
  stripChords(s).toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

interface SongRow {
  id: number; title: string; author: string | null; copyright: string | null; license_info: string | null
  ccli_number: string | null; language: string; tags: string; song_key: string | null; default_format_json: string
  original_import: string | null; created_at: string; updated_at: string
}

const DEFAULT_BG = '#14233f'

/** Stored JSON may be old or damaged: every field falls back to a safe default. */
function parseJson(json: string): Record<string, unknown> {
  try { const o = JSON.parse(json); return typeof o === 'object' && o !== null ? (o as Record<string, unknown>) : {} } catch { return {} }
}
type SongChords = { stageKey: string; chordMode: 'letters' | 'numbers' }
/** Stored keys are checked again on the way out, so a damaged value just means "not set". */
function songChords(o: Record<string, unknown>): SongChords & { jsonKey: string } {
  const k = (v: unknown) => (typeof v === 'string' && parseKey(v) ? v : '')
  return { jsonKey: k(o.key), stageKey: k(o.stageKey), chordMode: o.chordMode === 'numbers' ? 'numbers' : 'letters' }
}
// The key has its own column; the key the band plays in and how the stage shows chords live with the song's other defaults.
const chordFields = (s: SongInput) => ({ ...(s.stageKey ? { stageKey: s.stageKey } : {}), ...(s.chordMode === 'numbers' ? { chordMode: 'numbers' } : {}) })

function songDefaults(json: string): { background: string; backgroundMedia: BackgroundMedia | null; format: TextFormat; arrangements: SongArrangement[] } & SongChords & { jsonKey: string } {
  const o = parseJson(json)
  return {
    ...songChords(o),
    background: isBgColor(o.background) ? o.background : DEFAULT_BG,
    backgroundMedia: parseBackgroundMedia(o.media), format: sanitizeFormat(o.format), arrangements: parseArrangements(o.arrangements)
  }
}
function slideExtras(json: string): { background: string | null; media: BackgroundMedia | 'none' | null; format: Partial<TextFormat> | null; alt?: string; color?: string; motion?: TextMotion; notes?: string } {
  const o = parseJson(json)
  return {
    ...(isTextMotion(o.motion) && hasMotion(o.motion) ? { motion: o.motion } : {}),
    ...(typeof o.notes === 'string' && o.notes.trim() ? { notes: o.notes.slice(0, 2000) } : {}),
    ...(isSlideColor(o.color) ? { color: o.color } : {}),
    ...(typeof o.alt === 'string' && o.alt.trim() ? { alt: o.alt } : {}),
    media: o.media === 'none' ? 'none' : parseBackgroundMedia(o.media),
    background: isBgColor(o.background) ? o.background : null,
    format: o.format === undefined ? null : parseFormatPatch(o.format)
  }
}

export function listSongs(db: SqlDb, q: SongListQuery, limit = 1000): SongSummary[] {
  const like = `%${escapeLike(q.query.trim())}%`
  // Chords sit between the words, so a phrase from the lyrics can only be found after taking them out.
  const needle = normalize(q.query)
  const chordIds: number[] = []
  if (needle) {
    const withChords = db.prepare(`SELECT sl.song_id AS id, sl.body FROM slides sl JOIN songs s ON s.id = sl.song_id
      WHERE (s.deleted_at IS NOT NULL) = ? AND sl.body LIKE '%[%'`).all(q.trashed ? 1 : 0) as { id: number; body: string }[]
    for (const r of withChords) if (normalize(r.body).includes(needle) && !chordIds.includes(Number(r.id))) chordIds.push(Number(r.id))
  }
  const rows = db.prepare(`
    SELECT s.id, s.title, s.author, s.tags, s.updated_at,
           (SELECT COUNT(*) FROM slides sl WHERE sl.song_id = s.id) AS slide_count
    FROM songs s
    WHERE (s.deleted_at IS NOT NULL) = ?
      AND (? = '' OR s.title LIKE ? ESCAPE '\\' OR s.author LIKE ? ESCAPE '\\' OR s.tags LIKE ? ESCAPE '\\'
           OR EXISTS (SELECT 1 FROM slides sl WHERE sl.song_id = s.id AND sl.body LIKE ? ESCAPE '\\')
           ${chordIds.length ? `OR s.id IN (${chordIds.map(() => '?').join(',')})` : ''})
    ORDER BY s.title COLLATE NOCASE
    LIMIT ?`).all(q.trashed ? 1 : 0, q.query.trim(), like, like, like, like, ...chordIds, limit) as
    { id: number; title: string; author: string | null; tags: string; updated_at: string; slide_count: number }[]
  return rows.map((r) => ({
    id: Number(r.id), title: r.title, author: r.author ?? '', tags: r.tags,
    updatedAt: r.updated_at, slideCount: Number(r.slide_count)
  }))
}

export function getSong(db: SqlDb, id: number): SongFull | null {
  const s = db.prepare('SELECT * FROM songs WHERE id = ?').get(id) as SongRow | undefined
  if (!s) return null
  const secs = db.prepare('SELECT id, kind, label FROM song_sections WHERE song_id = ? ORDER BY position').all(id) as
    { id: number; kind: string; label: string }[]
  const slides = db.prepare(`
    SELECT sl.id, sl.section_id, sl.body, sl.format_json FROM slides sl
    JOIN song_sections sc ON sc.id = sl.section_id
    WHERE sl.song_id = ? ORDER BY sc.position, sl.position`).all(id) as
    { id: number; section_id: number; body: string; format_json: string }[]
  const sections: SongSection[] = secs.map((sec) => ({
    id: String(sec.id), kind: sec.kind, label: sec.label,
    slides: slides
      .filter((x) => Number(x.section_id) === Number(sec.id))
      .map((x) => ({ id: String(x.id), body: x.body, ...slideExtras(x.format_json) }))
  }))
  return {
    id: Number(s.id), title: s.title, author: s.author ?? '', copyright: s.copyright ?? '',
    licenseInfo: s.license_info ?? '', ccliNumber: s.ccli_number ?? '', language: s.language, tags: s.tags,
    ...(({ jsonKey, ...d }) => ({ ...d, key: s.song_key || jsonKey }))(songDefaults(s.default_format_json)), originalImport: s.original_import,
    createdAt: s.created_at, updatedAt: s.updated_at, sections
  }
}

function writeSections(db: SqlDb, songId: number, sections: SongSection[]): void {
  const insSec = db.prepare('INSERT INTO song_sections(song_id, kind, label, position) VALUES (?, ?, ?, ?)')
  const insSlide = db.prepare('INSERT INTO slides(song_id, section_id, position, body, format_json) VALUES (?, ?, ?, ?, ?)')
  sections.forEach((sec, si) => {
    const secId = Number(insSec.run(songId, sec.kind, sec.label, si).lastInsertRowid)
    sec.slides.forEach((sl, i) =>
      insSlide.run(songId, secId, i, sl.body, JSON.stringify({
        ...(sl.background ? { background: sl.background } : {}), ...(sl.format ? { format: sl.format } : {}), ...(sl.media ? { media: sl.media } : {}),
        ...(sl.alt?.trim() ? { alt: sl.alt } : {}), ...(isSlideColor(sl.color) ? { color: sl.color } : {}),
        ...(isTextMotion(sl.motion) && hasMotion(sl.motion) ? { motion: sl.motion } : {}), ...(sl.notes?.trim() ? { notes: sl.notes } : {})
      })))
  })
}

/** Creates a song and all its slides atomically. Returns the stored song. */
export function createSong(db: SqlDb, s: SongInput): SongFull {
  const id = tx(db, () => {
    const t = now()
    const r = db.prepare(`INSERT INTO songs(title, author, copyright, license_info, ccli_number, language, tags, song_key,
        default_format_json, original_import, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(s.title.trim(), s.author, s.copyright, s.licenseInfo, s.ccliNumber, s.language, s.tags, s.key ?? '',
        JSON.stringify({ background: s.background, media: s.backgroundMedia, format: s.format, ...chordFields(s), ...(s.arrangements?.length ? { arrangements: parseArrangements(s.arrangements) } : {}) }), s.originalImport, t, t)
    const songId = Number(r.lastInsertRowid)
    writeSections(db, songId, s.sections)
    return songId
  })
  return getSong(db, id) as SongFull
}

/** Replaces a song's metadata, sections and slides atomically. Throws if the song does not exist. */
export function saveSong(db: SqlDb, id: number, s: SongInput): string {
  return tx(db, () => {
    const t = now()
    const r = db.prepare(`UPDATE songs SET title=?, author=?, copyright=?, license_info=?, ccli_number=?, language=?,
        tags=?, song_key=?, default_format_json=?, updated_at=? WHERE id=?`)
      .run(s.title.trim(), s.author, s.copyright, s.licenseInfo, s.ccliNumber, s.language, s.tags, s.key ?? '',
        JSON.stringify({ background: s.background, media: s.backgroundMedia, format: s.format, ...chordFields(s), ...(s.arrangements?.length ? { arrangements: parseArrangements(s.arrangements) } : {}) }), t, id)
    if (Number(r.changes) !== 1) throw new Error('That song no longer exists.')
    db.prepare('DELETE FROM slides WHERE song_id = ?').run(id)
    db.prepare('DELETE FROM song_sections WHERE song_id = ?').run(id)
    writeSections(db, id, s.sections)
    return t
  })
}

export function duplicateSong(db: SqlDb, id: number): SongFull {
  const src = getSong(db, id)
  if (!src) throw new Error('That song no longer exists.')
  const { id: _id, createdAt: _c, updatedAt: _u, ...input } = src
  return createSong(db, { ...input, title: `${src.title} (copy)` })
}

/** Soft delete: the song moves to Trash and can be restored. Nothing is erased. */
export function deleteSong(db: SqlDb, id: number): void {
  db.prepare('UPDATE songs SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL').run(now(), id)
}
export function restoreSong(db: SqlDb, id: number): void {
  db.prepare('UPDATE songs SET deleted_at = NULL WHERE id = ?').run(id)
}

export function findDuplicates(db: SqlDb, q: DuplicateQuery): DuplicateMatch[] {
  const rows = db.prepare(`
    SELECT s.id, s.title,
      (SELECT sl.body FROM slides sl JOIN song_sections sc ON sc.id = sl.section_id
        WHERE sl.song_id = s.id ORDER BY sc.position, sl.position LIMIT 1) AS first_body
    FROM songs s WHERE s.deleted_at IS NULL`).all() as { id: number; title: string; first_body: string | null }[]
  const t = normalize(q.title)
  const f = normalize(q.firstSlide)
  const out: DuplicateMatch[] = []
  for (const r of rows) {
    if (q.excludeId !== undefined && Number(r.id) === q.excludeId) continue
    if (t && normalize(r.title) === t) out.push({ id: Number(r.id), title: r.title, reason: 'title' })
    else if (f.length >= 12 && r.first_body && normalize(r.first_body) === f) out.push({ id: Number(r.id), title: r.title, reason: 'lyrics' })
  }
  return out
}

/** The exact same song already in the library (same normalized title and opening slide), if any. */
export function findSameSong(db: SqlDb, s: { title: string; sections: SongSection[] }): number | null {
  const t = normalize(s.title)
  const first = normalize(s.sections[0]?.slides[0]?.body ?? '')
  const rows = db.prepare(`
    SELECT s.id, s.title,
      (SELECT sl.body FROM slides sl JOIN song_sections sc ON sc.id = sl.section_id
        WHERE sl.song_id = s.id ORDER BY sc.position, sl.position LIMIT 1) AS first_body
    FROM songs s WHERE s.deleted_at IS NULL`).all() as { id: number; title: string; first_body: string | null }[]
  const hit = rows.find((r) => normalize(r.title) === t && normalize(r.first_body ?? '') === first)
  return hit ? Number(hit.id) : null
}
