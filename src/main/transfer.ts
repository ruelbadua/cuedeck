import { dialog, type BrowserWindow } from 'electron'
import { promises as fs } from 'fs'
import { basename, extname, join } from 'path'
import type { SqlDb } from './migrate'
import { exportPlaylistNative, exportSongsNative, parsePlaylistNative, parseSongsNative, safeFileName } from '@shared/nativeFormat'
import { DEFAULT_FORMAT } from '@shared/format'
import { buildSections, parseLyrics } from '@shared/lyrics'
import { parseOpenLyrics, toOpenLyrics } from '@shared/openlyrics'
import { parsePro7 } from '@shared/pro7'
import { isSongSelectText, parsePro6, parseSongSelectText, parseSongSelectUsr } from '@shared/foreignSongs'
import type { ImportPreview, PlaylistImportPreview, SongInput, TransferOutcome } from '@shared/types'
import { playlistForExport, previewPlaylistImport, previewSongImport, songsForExport, type ParsedFile } from './transferRepo'

const MAX_FILE_BYTES = 5 * 1024 * 1024
const MAX_FILES = 200

async function readLimitedBytes(path: string): Promise<Buffer> {
  const st = await fs.stat(path)
  if (st.size > MAX_FILE_BYTES) throw new Error('The file is larger than 5 MB.')
  return fs.readFile(path)
}
const readLimited = async (path: string): Promise<string> => (await readLimitedBytes(path)).toString('utf8')

function songFromText(name: string, text: string, maxLines: number): SongInput {
  let n = 0
  const sections = buildSections(parseLyrics(text, maxLines), () => `imp-${++n}`)
  if (!sections.some((s) => s.slides.some((x) => x.body.trim()))) throw new Error('The file has no lyrics.')
  return {
    title: name.slice(0, 200), author: '', copyright: '', licenseInfo: '', ccliNumber: '', language: 'en', tags: '',
    background: '#14233f', backgroundMedia: null, format: { ...DEFAULT_FORMAT }, originalImport: text.length <= 200000 ? text : null, sections
  }
}

/** Shows the open dialog, reads and parses the chosen files, and returns a preview. Nothing is saved yet. */
export async function previewSongFiles(db: SqlDb, win: BrowserWindow, maxLines: number): Promise<ImportPreview | null> {
  const r = await dialog.showOpenDialog(win, {
    title: 'Import songs', properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'Song files (OpenLyrics, CueDeck, plain text, SongSelect, ProPresenter 6 and 7)', extensions: ['xml', 'json', 'txt', 'usr', 'pro6', 'pro'] },
      { name: 'All files', extensions: ['*'] }
    ]
  })
  if (r.canceled || r.filePaths.length === 0) return null
  const parsed: ParsedFile[] = []
  const errors: string[] = []
  if (r.filePaths.length > MAX_FILES) errors.push(`Only the first ${MAX_FILES} files were read.`)
  for (const path of r.filePaths.slice(0, MAX_FILES)) {
    const file = basename(path)
    try {
      const ext = extname(path).toLowerCase()
      if (ext === '.pro') {
        const { song, warnings } = parsePro7(new Uint8Array(await readLimitedBytes(path)), basename(path, extname(path)), maxLines)
        parsed.push({ name: file, song, warnings: ['From ProPresenter 7. Only the words come across, not the slide design.', ...warnings] })
        continue
      }
      const text = await readLimited(path)
      if (ext === '.xml') {
        const { song, warnings } = parseOpenLyrics(text, maxLines)
        parsed.push({ name: file, song, warnings })
      } else if (ext === '.json') {
        for (const song of parseSongsNative(text)) parsed.push({ name: file, song, warnings: [] })
      } else if (ext === '.txt' && isSongSelectText(text)) {
        const { song, warnings } = parseSongSelectText(text, maxLines)
        parsed.push({ name: file, song, warnings: ['From SongSelect.', ...warnings] })
      } else if (ext === '.txt') {
        parsed.push({ name: file, song: songFromText(basename(path, extname(path)), text, maxLines), warnings: ['Title taken from the file name. Check it before importing.'] })
      } else if (ext === '.usr') {
        const { song, warnings } = parseSongSelectUsr(text, maxLines)
        parsed.push({ name: file, song, warnings: ['From SongSelect (.usr).', ...warnings] })
      } else if (ext === '.pro6') {
        const { song, warnings } = parsePro6(text, basename(path, extname(path)), maxLines)
        parsed.push({ name: file, song, warnings: ['From ProPresenter 6. Only the words come across, not the slide design.', ...warnings] })
      } else errors.push(`${file}: unsupported file type (use .xml, .json, .txt, .usr, .pro6 or .pro).`)
    } catch (e) {
      errors.push(`${file}: ${(e as Error).message}`)
    }
  }
  return { items: previewSongImport(db, parsed), errors }
}

async function uniquePath(dir: string, base: string, ext: string): Promise<string> {
  for (let i = 1; ; i++) {
    const p = join(dir, i === 1 ? `${base}${ext}` : `${base} (${i})${ext}`)
    try { await fs.access(p) } catch { return p } // does not exist yet: safe to use, never overwrites
  }
}

export async function exportSongFiles(
  db: SqlDb, win: BrowserWindow, ids: number[] | 'all', format: 'native' | 'openlyrics'
): Promise<TransferOutcome | null> {
  const songs = songsForExport(db, ids)
  if (songs.length === 0) throw new Error('There are no songs to export.')
  if (format === 'native') {
    const r = await dialog.showSaveDialog(win, {
      title: 'Export songs', defaultPath: songs.length === 1 ? `${safeFileName(songs[0].title)}.songs.json` : 'CueDeck songs.json',
      filters: [{ name: 'CueDeck songs', extensions: ['json'] }]
    })
    if (r.canceled || !r.filePath) return null
    await fs.writeFile(r.filePath, exportSongsNative(songs), 'utf8')
    return { count: songs.length, location: r.filePath }
  }
  if (songs.length === 1) {
    const r = await dialog.showSaveDialog(win, {
      title: 'Export as OpenLyrics', defaultPath: `${safeFileName(songs[0].title)}.xml`, filters: [{ name: 'OpenLyrics', extensions: ['xml'] }]
    })
    if (r.canceled || !r.filePath) return null
    await fs.writeFile(r.filePath, toOpenLyrics(songs[0]), 'utf8')
    return { count: 1, location: r.filePath }
  }
  const d = await dialog.showOpenDialog(win, { title: 'Choose a folder for the OpenLyrics files', properties: ['openDirectory', 'createDirectory'] })
  if (d.canceled || d.filePaths.length === 0) return null
  for (const s of songs) await fs.writeFile(await uniquePath(d.filePaths[0], safeFileName(s.title), '.xml'), toOpenLyrics(s), 'utf8')
  return { count: songs.length, location: d.filePaths[0] }
}

export async function exportPlaylistFile(db: SqlDb, win: BrowserWindow, id: number): Promise<TransferOutcome | null> {
  const { meta, items, skipped } = playlistForExport(db, id)
  const r = await dialog.showSaveDialog(win, {
    title: 'Export playlist', defaultPath: `${safeFileName(meta.name)}.playlist.json`,
    filters: [{ name: 'CueDeck playlist', extensions: ['json'] }]
  })
  if (r.canceled || !r.filePath) return null
  await fs.writeFile(r.filePath, exportPlaylistNative(meta, items), 'utf8')
  return { count: items.length, location: r.filePath, skipped }
}

export async function previewPlaylistFile(db: SqlDb, win: BrowserWindow): Promise<PlaylistImportPreview | null> {
  const r = await dialog.showOpenDialog(win, { title: 'Import playlist', properties: ['openFile'], filters: [{ name: 'CueDeck playlist', extensions: ['json'] }] })
  if (r.canceled || r.filePaths.length === 0) return null
  return previewPlaylistImport(db, parsePlaylistNative(await readLimited(r.filePaths[0])))
}
