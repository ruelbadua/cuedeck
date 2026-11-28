import { parseSermonInput } from './sermonNotes'
/**
 * Backup files: one file that holds songs, presentations, themes, service orders and the media files they use.
 *
 * Layout (all text lines end with \n):
 *   SHEPHERD-BACKUP 1
 *   M <byte length>      then the manifest JSON
 *   B <sha256> <size>    then the file's bytes   (repeated, one per media file)
 *
 * The manifest is read first, so a backup can be previewed without reading the media. Media is matched by content (sha256),
 * so restoring on another computer, or twice, never adds a file the library already has.
 */
import { isBgColor, parseFormat } from './format'
import { CATEGORIES, parseBackgroundMedia } from './media'
import { parsePlaylistMeta, parsePresentationInput, parseSongInput } from './validate'
import type {
  BackgroundMedia, BibleOptions, MediaCategory, PlaylistMeta, PresentationInput, SongInput, ThemeData
} from './types'

export const BACKUP_MAGIC = 'SHEPHERD-BACKUP 1'
export const MAX_MANIFEST_BYTES = 64 * 1024 * 1024

import { cleanGroup } from './organize'
export type BackupModule = 'songs' | 'presentations' | 'themes' | 'playlists' | 'usage' | 'media'
export const BACKUP_MODULES: { id: BackupModule; label: string; hint: string }[] = [
  { id: 'songs', label: 'Songs', hint: 'Lyrics, chords, keys and formatting' },
  { id: 'presentations', label: 'Presentations', hint: 'Your own decks and templates' },
  { id: 'themes', label: 'Themes', hint: 'Your saved looks' },
  { id: 'playlists', label: 'Service orders', hint: 'Playlists, with the songs and slides they use' },
  { id: 'usage', label: 'CCLI usage history', hint: 'Which songs were used on which days' },
  { id: 'media', label: 'Media files', hint: 'Images, videos and audio (can be large)' }
]
export const isBackupModule = (x: unknown): x is BackupModule => BACKUP_MODULES.some((m) => m.id === x)

export interface BackupMedia {
  id: number // the id it had on the computer that made the backup
  name: string
  category: MediaCategory
  mime: string
  sha256: string
  sizeBytes: number
  ext: string
  hasFile: boolean // false when the backup holds only the reference, not the file
}

export type BackupPlaylistItem =
  | { type: 'song'; song: number; notes: string; transpose: number } // song = index into manifest.songs
  | { type: 'presentation'; presentation: number; notes: string }
  | { type: 'media'; mediaId: number; notes: string }
  | { type: 'slide'; title: string; text: string; background: string; media: BackgroundMedia | null; notes: string }
  | { type: 'bible'; translation: string; reference: string; options: BibleOptions; notes: string }

export interface BackupManifest {
  format: 'shepherd/backup'
  version: 1
  createdAt: string
  modules: BackupModule[]
  media: BackupMedia[]
  songs: SongInput[]
  presentations: PresentationInput[]
  themes: { name: string; category: string; data: ThemeData }[]
  playlists: { meta: PlaylistMeta; items: BackupPlaylistItem[]; group?: string; itemGroups?: string[]; sermon?: { title: string; body: string } }[]
  /** Group name of each presentation, in the same order as `presentations` ('' = not grouped). Missing in older backups. */
  presentationGroups?: string[]
  /** Song usage for CCLI reports. `song` is an index into `songs`, or null for a song that is no longer in the library. Missing in older backups. */
  usage?: BackupUsage[]
}

export interface BackupUsage { song: number | null; day: string; at: string; title: string; author: string; copyright: string; ccliNumber: string }

// ---------- Moving media references between libraries ----------

/** Gives the new id for an old one, or null when that file is not available here. */
export type MediaMapper = (oldId: number) => number | null

const bg = (m: BackgroundMedia | null, f: MediaMapper): BackgroundMedia | null => {
  if (!m) return null
  if (m.kind === 'motion') return m // built in: nothing to carry or map
  const id = f(m.assetId)
  return id === null ? null : { ...m, assetId: id }
}
const slideBg = (m: BackgroundMedia | 'none' | null, f: MediaMapper): BackgroundMedia | 'none' | null => (m === 'none' || m === null ? m : bg(m, f))

/** Applies `f` to every media reference in a song. Also used with a recording function to list what a song uses. */
export function mapSongMedia(s: SongInput, f: MediaMapper): SongInput {
  return {
    ...s,
    backgroundMedia: bg(s.backgroundMedia, f),
    sections: s.sections.map((sec) => ({ ...sec, slides: sec.slides.map((x) => ({ ...x, media: slideBg(x.media, f) })) }))
  }
}

export function mapPresentationMedia(p: PresentationInput, f: MediaMapper): PresentationInput {
  return {
    ...p,
    backgroundMedia: bg(p.backgroundMedia, f),
    slides: p.slides.map((s) => ({
      ...s,
      media: slideBg(s.media, f),
      elements: s.elements.map((e) => (e.kind === 'image' && e.assetId !== null ? { ...e, assetId: f(e.assetId) } : e)),
      playback: s.playback ? (f(s.playback.id) === null ? null : { ...s.playback, id: f(s.playback.id) as number }) : null
    }))
  }
}

export const mapThemeMedia = (d: ThemeData, f: MediaMapper): ThemeData => ({ ...d, media: bg(d.media, f) })

// ---------- Reading a manifest from an untrusted file ----------

type Parsed = { ok: true; manifest: BackupManifest } | { ok: false; error: string }
const bad = (error: string): Parsed => ({ ok: false, error })
const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const isStr = (x: unknown, max: number): x is string => typeof x === 'string' && x.length <= max
const isInt = (x: unknown, lo: number, hi: number): x is number => typeof x === 'number' && Number.isInteger(x) && x >= lo && x <= hi
const HEX = /^#[0-9a-fA-F]{6}$/

export function parseBackupManifest(raw: unknown): Parsed {
  if (!isObj(raw) || raw.format !== 'shepherd/backup') return bad('This is not a CueDeck backup file.')
  if (raw.version !== 1) return bad('This backup was made by a newer version of the app. Update the app and try again.')
  if (!Array.isArray(raw.modules) || !raw.modules.every(isBackupModule)) return bad('The backup is damaged (modules).')
  if (!isStr(raw.createdAt, 40)) return bad('The backup is damaged (date).')

  const media: BackupMedia[] = []
  if (!Array.isArray(raw.media) || raw.media.length > 50000) return bad('The backup is damaged (media).')
  for (const m of raw.media as unknown[]) {
    if (!isObj(m) || !isInt(m.id, 1, Number.MAX_SAFE_INTEGER) || !isStr(m.name, 200) || !(CATEGORIES as readonly string[]).includes(m.category as string) ||
      !isStr(m.mime, 100) || typeof m.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(m.sha256) || !isInt(m.sizeBytes, 0, 4 * 1024 ** 3) ||
      typeof m.ext !== 'string' || !/^[a-z0-9]{1,5}$/.test(m.ext) || typeof m.hasFile !== 'boolean') return bad('The backup is damaged (a media entry).')
    media.push({ id: m.id, name: m.name, category: m.category as MediaCategory, mime: m.mime, sha256: m.sha256, sizeBytes: m.sizeBytes, ext: m.ext, hasFile: m.hasFile })
  }

  if (!Array.isArray(raw.songs) || raw.songs.length > 50000) return bad('The backup is damaged (songs).')
  const songs: SongInput[] = []
  for (const s of raw.songs as unknown[]) {
    const r = parseSongInput(s)
    if (!r.ok) return bad(`A song in the backup is not valid: ${r.error}`)
    songs.push(r.song)
  }

  if (!Array.isArray(raw.presentations) || raw.presentations.length > 20000) return bad('The backup is damaged (presentations).')
  const presentations: PresentationInput[] = []
  for (const p of raw.presentations as unknown[]) {
    const r = parsePresentationInput(p)
    if (!r.ok) return bad(`A presentation in the backup is not valid: ${r.error}`)
    presentations.push(r.value)
  }

  if (!Array.isArray(raw.themes) || raw.themes.length > 5000) return bad('The backup is damaged (themes).')
  const themes: BackupManifest['themes'] = []
  for (const t of raw.themes as unknown[]) {
    if (!isObj(t) || !isStr(t.name, 80) || !t.name.trim() || !isStr(t.category, 60) || !isObj(t.data)) return bad('A theme in the backup is not valid.')
    const d = t.data
    if (typeof d.background !== 'string' || !HEX.test(d.background) || parseFormat(d.format) === null || (d.media !== null && parseBackgroundMedia(d.media) === null)) return bad('A theme in the backup is not valid.')
    themes.push({ name: t.name, category: t.category, data: { background: d.background, media: d.media as BackgroundMedia | null, format: parseFormat(d.format)! } })
  }

  if (!Array.isArray(raw.playlists) || raw.playlists.length > 20000) return bad('The backup is damaged (service orders).')
  const playlists: BackupManifest['playlists'] = []
  for (const p of raw.playlists as unknown[]) {
    if (!isObj(p) || !Array.isArray(p.items) || p.items.length > 500) return bad('A service order in the backup is not valid.')
    const meta = parsePlaylistMeta(p.meta)
    if (!meta.ok) return bad(`A service order in the backup is not valid: ${meta.error}`)
    const items: BackupPlaylistItem[] = []
    const itemGroups: string[] = []
    const rawGroups = Array.isArray(p.itemGroups) ? p.itemGroups : []
    let at = -1
    for (const it of p.items as unknown[]) {
      at++
      const before = items.length
      if (!isObj(it) || !isStr(it.notes, 2000)) return bad('A service order item in the backup is not valid.')
      const notes = it.notes
      if (it.type === 'song' && isInt(it.song, 0, songs.length - 1) && isInt(it.transpose, -11, 11)) items.push({ type: 'song', song: it.song, notes, transpose: it.transpose })
      else if (it.type === 'presentation' && isInt(it.presentation, 0, presentations.length - 1)) items.push({ type: 'presentation', presentation: it.presentation, notes })
      else if (it.type === 'media' && isInt(it.mediaId, 1, Number.MAX_SAFE_INTEGER)) items.push({ type: 'media', mediaId: it.mediaId, notes })
      else if (it.type === 'slide' && isStr(it.title, 200) && isStr(it.text, 20000) && isBgColor(it.background) && (it.media === null || parseBackgroundMedia(it.media) !== null)) {
        items.push({ type: 'slide', title: it.title, text: it.text, background: it.background as string, media: it.media as BackgroundMedia | null, notes })
      } else if (it.type === 'bible' && isStr(it.translation, 40) && isStr(it.reference, 120) && isObj(it.options)) {
        items.push({ type: 'bible', translation: it.translation, reference: it.reference, options: it.options as unknown as BibleOptions, notes })
      } else return bad('A service order item in the backup is not valid.')
      if (items.length > before) itemGroups.push(cleanGroup(rawGroups[at]))
    }
    const sermon = parseSermonInput(p.sermon)
    playlists.push({ meta: meta.value, items, group: cleanGroup(p.group), itemGroups, ...(sermon && sermon.body.trim() ? { sermon } : {}) })
  }
  const usage: BackupUsage[] = []
  if (raw.usage !== undefined) {
    if (!Array.isArray(raw.usage) || raw.usage.length > 500000) return bad('The backup is damaged (usage history).')
    for (const u of raw.usage as unknown[]) {
      if (!isObj(u) || !(u.song === null || isInt(u.song, 0, songs.length - 1)) || typeof u.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(u.day) || !isStr(u.at, 40) ||
        !isStr(u.title, 200) || !u.title.trim() || !isStr(u.author, 500) || !isStr(u.copyright, 500) || !isStr(u.ccliNumber, 40)) return bad('The backup is damaged (a usage entry).')
      usage.push({ song: u.song as number | null, day: u.day, at: u.at, title: u.title, author: u.author, copyright: u.copyright, ccliNumber: u.ccliNumber })
    }
  }
  return { ok: true, manifest: { format: 'shepherd/backup', version: 1, createdAt: raw.createdAt, modules: raw.modules as BackupModule[], media, songs, presentations, themes, playlists, usage, presentationGroups: presentations.map((_p, i) => cleanGroup(Array.isArray(raw.presentationGroups) ? raw.presentationGroups[i] : '')) } }
}

/** What a backup holds, for the preview before restoring. */
export interface BackupPreview {
  createdAt: string
  modules: BackupModule[]
  songs: number
  presentations: number
  themes: number
  playlists: number
  usage: number
  media: number
  mediaWithFiles: number
  mediaBytes: number
}
export interface BackupResult {
  location: string
  bytes: number
  counts: { songs: number; presentations: number; themes: number; playlists: number; media: number }
}
export interface RestoreResult {
  songs: { added: number; existing: number }
  presentations: { added: number; existing: number }
  themes: { added: number; existing: number }
  playlists: { added: number; existing: number }
  usage: { added: number; existing: number; skipped: number }
  media: { added: number; existing: number; missing: number }
  warnings: string[]
}

export const previewOf = (m: BackupManifest): BackupPreview => ({
  createdAt: m.createdAt, modules: m.modules, songs: m.songs.length, presentations: m.presentations.length, themes: m.themes.length,
  playlists: m.playlists.length, usage: m.usage?.length ?? 0, media: m.media.length, mediaWithFiles: m.media.filter((x) => x.hasFile).length,
  mediaBytes: m.media.filter((x) => x.hasFile).reduce((n, x) => n + x.sizeBytes, 0)
})
