import { parsePlaylistMeta, parseSongInput } from './validate'
import type { ExportItem, PlaylistExport, PlaylistMeta, SongFull, SongInput } from './types'

export const SONGS_FORMAT = 'worship-presenter/songs'
export const PLAYLIST_FORMAT = 'worship-presenter/playlist'
export const FORMAT_VERSION = 1

export function toSongInput(s: SongInput | SongFull): SongInput {
  return {
    title: s.title, author: s.author, copyright: s.copyright, licenseInfo: s.licenseInfo, ccliNumber: s.ccliNumber,
    language: s.language, tags: s.tags, background: s.background, backgroundMedia: null, format: s.format, originalImport: s.originalImport,
    ...(s.key ? { key: s.key } : {}), ...(s.stageKey ? { stageKey: s.stageKey } : {}), ...(s.chordMode ? { chordMode: s.chordMode } : {}),
    // Media files are not part of song files (their ids only mean something in this library), so backgrounds are dropped.
    sections: s.sections.map((sec) => ({ ...sec, slides: sec.slides.map((x) => ({ ...x, media: null })) }))
  }
}

/** Versioned, lossless song export (keeps formatting, original pasted text, section names). */
export function exportSongsNative(songs: (SongInput | SongFull)[], now = new Date()): string {
  return JSON.stringify({ format: SONGS_FORMAT, version: FORMAT_VERSION, exportedAt: now.toISOString(), songs: songs.map(toSongInput) }, null, 2)
}

function readJson(text: string, expected: string): Record<string, unknown> {
  let o: unknown
  try { o = JSON.parse(text) } catch { throw new Error('This file is not valid JSON, or it is damaged.') }
  if (typeof o !== 'object' || o === null || (o as Record<string, unknown>).format !== expected) {
    throw new Error('This is not a CueDeck file of the expected type.')
  }
  const v = (o as Record<string, unknown>).version
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1) throw new Error('This file has no valid version number.')
  if (v > FORMAT_VERSION) throw new Error(`This file was made by a newer version of CueDeck (format ${v}). Update the app to open it.`)
  return o as Record<string, unknown>
}

export function parseSongsNative(text: string): SongInput[] {
  const o = readJson(text, SONGS_FORMAT)
  if (!Array.isArray(o.songs) || o.songs.length > 5000) throw new Error('The file has no valid song list.')
  return o.songs.map((s, i) => {
    const p = parseSongInput(s)
    if (!p.ok) throw new Error(`Song ${i + 1}: ${p.error}`)
    return p.song
  })
}

export function exportPlaylistNative(meta: PlaylistMeta, items: ExportItem[], now = new Date()): string {
  const payload: PlaylistExport = { format: PLAYLIST_FORMAT, version: FORMAT_VERSION, exportedAt: now.toISOString(), playlist: meta, items }
  return JSON.stringify(payload, null, 2)
}

export function validatePlaylistExport(o: unknown): PlaylistExport {
  const r = o as Record<string, unknown>
  const meta = parsePlaylistMeta(r.playlist)
  if (!meta.ok) throw new Error(meta.error)
  if (!Array.isArray(r.items) || r.items.length > 500) throw new Error('The file has no valid item list.')
  const items: ExportItem[] = r.items.map((it: unknown, i) => {
    const x = it as Record<string, unknown>
    const notes = typeof x?.notes === 'string' && x.notes.length <= 2000 ? x.notes : ''
    if (x?.type === 'song') {
      const p = parseSongInput(x.song)
      if (!p.ok) throw new Error(`Item ${i + 1}: ${p.error}`)
      return { type: 'song', song: p.song, notes }
    }
    if (x?.type === 'slide' && typeof x.title === 'string' && x.title.length <= 120 && typeof x.text === 'string' && x.text.length <= 5000
        && typeof x.background === 'string' && /^#[0-9a-fA-F]{6}$/.test(x.background)) {
      return { type: 'slide', title: x.title, text: x.text, background: x.background, notes }
    }
    throw new Error(`Item ${i + 1} is not valid.`)
  })
  return { format: PLAYLIST_FORMAT, version: FORMAT_VERSION, exportedAt: typeof r.exportedAt === 'string' ? r.exportedAt : '', playlist: meta.value, items }
}

export function parsePlaylistNative(text: string): PlaylistExport {
  return validatePlaylistExport(readJson(text, PLAYLIST_FORMAT))
}

/** A safe file name (Windows rules) without extension. */
export function safeFileName(title: string): string {
  const s = title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').replace(/[. ]+$/g, '').trim().slice(0, 80)
  const base = s || 'song'
  return /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(base) ? `_${base}` : base
}
