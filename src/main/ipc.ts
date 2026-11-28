import { BrowserWindow, app, dialog, ipcMain, shell } from 'electron'
import { promises as fs } from 'fs'
import { existsSync } from 'node:fs'
import { basename, extname, isAbsolute, join } from 'path'
import { parseCommand, parseItemPatch, parseNewItem, parsePlaylistMeta, parseSongInput } from '@shared/validate'
import type { DuplicateQuery, SongListQuery } from '@shared/types'
import type { SqlDb } from './migrate'
import * as songs from './songRepo'
import * as lists from './playlistRepo'
import * as transfer from './transfer'
import { chooseFolder, listFolder } from './localFiles'
import { installCatalogBible } from './bibleCatalog'
import { isMarkers } from '@shared/markers'
import { gpuEnabled, hardware, sample, setGpuEnabled } from './perfMonitor'
import { normalizeUiPrefs } from '@shared/uiPrefs'
import { createPictureDeck, importPptx, importSlidePictures, readDeckFile } from './pptxImport'
import { availableRenderer, findSoffice, renderWithLibreOffice, renderWithPowerPoint } from './slideRender'
import { parsePptxOptions, type PptxImportOptions, type PptxImportResult, type PptxStartResult, type SlideRenderer } from '@shared/importSlides'
import type { ImportedDeck } from '@shared/pptx'
import { PexelsError, type PexelsService } from './pexels'
import { PEXELS_API_PAGE, isPexelsUrl, isPlausibleKey, parseSearchRequest, type PexelsReply } from '@shared/pexels'
import { importFile } from './mediaFiles'
import { collectBackup, previewBackup, restoreBackup, writeBackupFile } from './backup'
import { isBackupModule, type BackupModule } from '@shared/backup'
import { importPlaylist, importSongsYielding } from './transferRepo'
import { addSampleContent } from './sampleRepo'
import { identifyDisplays } from './identify'
import type { MediaController } from './mediaController'
import type { OverlayController } from './overlayController'
import type { AudioController } from './audioController'
import type { MacroRunner } from './macroRunner'
import type { NetworkManager } from './network'
import type { ChatService } from './chatService'
import type { SecretMap, SecretStore } from './secrets'
import type { PtzController } from './ptz'
import type { FontLibrary } from './fontLibrary'
import type { ViewerChat } from './viewerChat'
import { parsePtzCommand } from '@shared/ptz'
import type { StreamController } from './streamController'
import type { RecordController } from './recordController'
import type { CheckItem } from '@shared/selfCheck'
import { findFfmpeg, listAudioDevices } from './ffmpegLocator'
import { parseAudioPlayerReport, parseAudioRequest } from '@shared/audioBin'
import { isDestinationId, isValidStreamKey } from '@shared/stream'
import { parseOutline } from '@shared/remote'
import { EMPTY_FEED } from '@shared/stage'
import type { StageFeed } from '@shared/types'
import { assetPath, findMissing, importFiles, previewUnused, purgeAssets, replaceFile, saveMeta, type Converter, type MediaDirs } from './mediaFiles'
import * as mediaRepo from './mediaRepo'
import * as themeRepo from './themeRepo'
import * as bible from './bibleRepo'
import * as pres from './presentationRepo'
import { addSampleBible, cancelBibleImport, commitBibleImport, previewBibleFile } from './bibleFiles'
import { parseReference } from '@shared/bibleRef'
import { parseOverlayCommand, parsePresentationInput, parseStageFeed } from '@shared/validate'
import type { BibleImportMeta, PresentationListQuery } from '@shared/types'
import { CATEGORIES, CONVERTIBLE, MEDIA_EXTENSIONS } from '@shared/media'
import { convertForLibrary } from './mediaConvert'
import { parseMediaCommand, parseMediaReport } from '@shared/mediaReducer'
import { parseThemeData } from '@shared/themes'
import type { MediaCategory, MediaListQuery, MediaMeta } from '@shared/types'
import { listRecent, recordActivity } from './activityRepo'
import { validatePlaylistExport } from '@shared/nativeFormat'
import type { LiveEngine } from './liveEngine'
import type { SettingsStore } from './settings'
import type { WindowManager } from './windows'
import { systemFonts } from './systemFonts'
import { controlWeb, setOperatorWebSound, snapshotWeb } from './webControl'
import { parseWebControl } from '@shared/webControl'

export function registerIpc(
  engine: LiveEngine, settings: SettingsStore, windows: WindowManager, db: SqlDb, ctx: {
    dirs: MediaDirs; media: MediaController; overlay: OverlayController
    audio: AudioController; chat: ChatService; macros: MacroRunner; network: NetworkManager; secrets: SecretStore; extraKeys: SecretMap; ptz: PtzController; fonts: FontLibrary; viewerChat: { chat: ViewerChat; key: SecretStore }
    pexels: { service: PexelsService; key: SecretStore }
    stream: { controller: StreamController; start(): Promise<void>; stop(): void }
    record: { controller: RecordController; start(): Promise<void>; stop(): void; defaultFolder(): string }
    selfCheck(): Promise<{ items: CheckItem[]; report: string }>
    onFeed(f: StageFeed): void
    onRehearsalChanged?(on: boolean): void
  }
): void {
  const { dirs, media, overlay, audio, macros, network, secrets, extraKeys, ptz, stream, record } = ctx
  let feed: StageFeed = EMPTY_FEED
  // Read-only channels: operator and audience windows may call these.
  ipcMain.handle('live:get', (e) => (windows.isOperator(e.sender) ? engine.get() : engine.output()))
  ipcMain.handle('settings:get', () => settings.all())
  ipcMain.handle('displays:list', () => windows.listDisplays())
  ipcMain.handle('system:fonts', () => systemFonts())
  ipcMain.handle('audience:status', () => windows.status())

  // Mutating channels: only the operator window may call these, and all input is validated.
  const operatorOnly = (e: Electron.IpcMainInvokeEvent): void => {
    if (!windows.isOperator(e.sender)) throw new Error('Not permitted')
  }
  // Remote control of a live web page (Canva, Google Slides, YouTube…) on the audience screens.
  ipcMain.handle('web:control', async (e, raw: unknown) => {
    operatorOnly(e)
    const c = parseWebControl(raw)
    if (!c) throw new Error('Invalid web page control.')
    return controlWeb(windows.outputWindows(), c)
  })
  ipcMain.handle('web:snapshot', async (e, width: unknown) => { operatorOnly(e); return snapshotWeb(windows.outputWindows(), width === 1600 ? 1600 : 960) })
  ipcMain.handle('web:previewSound', async (e, on: unknown) => { operatorOnly(e); await setOperatorWebSound(windows.getOperator(), on === true) })
  ipcMain.handle('live:dispatch', (e, raw: unknown) => {
    operatorOnly(e)
    const cmd = parseCommand(raw)
    if (!cmd) throw new Error('Invalid live command')
    const state = engine.dispatch(cmd)
    // A full-screen video never lingers behind a new slide. Audio (a music bed) keeps playing.
    if (!state.rehearsal && (cmd.type === 'goLive' || cmd.type === 'clearAll') && media.get().asset?.kind === 'video') media.dispatch({ type: 'stop' })
    return state
  })
  // Rehearsal: the operator works as normal, but the audience, stage and browser screens stop following.
  ipcMain.handle('live:rehearsal', (e, on: unknown) => {
    operatorOnly(e)
    if (typeof on !== 'boolean') throw new Error('Invalid request')
    const state = engine.setRehearsal(on)
    ctx.onRehearsalChanged?.(on)
    return state
  })
  ipcMain.handle('settings:set', (e, key: unknown, value: unknown) => {
    operatorOnly(e)
    if (typeof key !== 'string') throw new Error('Invalid setting key')
    return settings.set(key, value)
  })
  ipcMain.handle('audience:open', (e) => { operatorOnly(e); return windows.openAudience() })
  ipcMain.handle('audience:setFullscreen', (e, on: unknown) => {
    operatorOnly(e)
    if (typeof on !== 'boolean') throw new Error('Invalid request')
    return windows.setFullscreenPreference(on)
  })
  // Esc on the audience screen leaves full screen (it never closes the screen or changes what is shown).
  ipcMain.handle('audience:requestWindowed', (e) => {
    if (!windows.isAudience(e.sender)) throw new Error('Not permitted')
    return windows.setFullscreenPreference(false)
  })
  ipcMain.handle('displays:identify', (e) => { operatorOnly(e); identifyDisplays() })
  ipcMain.handle('audience:close', (e) => { operatorOnly(e); return windows.closeAudience() })

  // ---- Songs ----
  const id = (v: unknown): number => {
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 1) throw new Error('Invalid song id')
    return v
  }
  ipcMain.handle('songs:list', (_e, q: SongListQuery) => {
    if (typeof q?.query !== 'string' || q.query.length > 200 || typeof q.trashed !== 'boolean') throw new Error('Invalid query')
    return songs.listSongs(db, q)
  })
  ipcMain.handle('songs:get', (_e, v: unknown) => songs.getSong(db, id(v)))
  ipcMain.handle('songs:duplicates', (_e, q: DuplicateQuery) => {
    if (typeof q?.title !== 'string' || typeof q?.firstSlide !== 'string') throw new Error('Invalid query')
    return songs.findDuplicates(db, { title: q.title.slice(0, 200), firstSlide: q.firstSlide.slice(0, 5000), excludeId: q.excludeId })
  })
  ipcMain.handle('songs:create', (e, raw: unknown) => {
    operatorOnly(e)
    const p = parseSongInput(raw)
    if (!p.ok) throw new Error(p.error)
    return songs.createSong(db, p.song)
  })
  ipcMain.handle('songs:save', (e, songId: unknown, raw: unknown) => {
    operatorOnly(e)
    const p = parseSongInput(raw)
    if (!p.ok) throw new Error(p.error)
    return songs.saveSong(db, id(songId), p.song)
  })
  ipcMain.handle('songs:duplicate', (e, v: unknown) => { operatorOnly(e); return songs.duplicateSong(db, id(v)) })
  ipcMain.handle('songs:delete', (e, v: unknown) => { operatorOnly(e); songs.deleteSong(db, id(v)) })
  ipcMain.handle('songs:restore', (e, v: unknown) => { operatorOnly(e); songs.restoreSong(db, id(v)) })

  // ---- Playlists ----
  const pid = id
  const idList = (raw: unknown): number[] => {
    if (!Array.isArray(raw) || raw.length > 5000) throw new Error('Invalid list')
    return raw.map((x) => id(x))
  }
  const unwrap = <T,>(r: { ok: true; value: T } | { ok: false; error: string }): T => {
    if (!r.ok) throw new Error(r.error)
    return r.value
  }
  ipcMain.handle('playlists:list', (_e, trashed: unknown) => lists.listPlaylists(db, trashed === true))
  ipcMain.handle('playlists:get', (_e, v: unknown) => lists.getPlaylist(db, pid(v)))
  ipcMain.handle('playlists:create', (e, raw: unknown) => { operatorOnly(e); return lists.createPlaylist(db, unwrap(parsePlaylistMeta(raw))) })
  ipcMain.handle('playlists:update', (e, v: unknown, raw: unknown) => { operatorOnly(e); return lists.updatePlaylist(db, pid(v), unwrap(parsePlaylistMeta(raw))) })
  ipcMain.handle('playlists:duplicate', (e, v: unknown, o: { name?: unknown; asTemplate?: unknown } | undefined) => {
    operatorOnly(e)
    const name = typeof o?.name === 'string' && o.name.trim() && o.name.length <= 120 ? o.name.trim() : undefined
    return lists.duplicatePlaylist(db, pid(v), { name, asTemplate: typeof o?.asTemplate === 'boolean' ? o.asTemplate : undefined })
  })
  ipcMain.handle('playlists:delete', (e, v: unknown) => { operatorOnly(e); lists.deletePlaylist(db, pid(v)) })
  ipcMain.handle('playlists:restore', (e, v: unknown) => { operatorOnly(e); lists.restorePlaylist(db, pid(v)) })
  ipcMain.handle('playlists:addItem', (e, v: unknown, raw: unknown, at: unknown) => {
    operatorOnly(e)
    return lists.addItem(db, pid(v), unwrap(parseNewItem(raw)), typeof at === 'number' && Number.isInteger(at) ? at : undefined)
  })
  ipcMain.handle('playlists:removeItem', (e, v: unknown, item: unknown) => { operatorOnly(e); return lists.removeItem(db, pid(v), id(item)) })
  ipcMain.handle('playlists:moveItem', (e, v: unknown, item: unknown, to: unknown) => {
    operatorOnly(e)
    if (typeof to !== 'number' || !Number.isInteger(to)) throw new Error('Invalid position')
    return lists.moveItem(db, pid(v), id(item), to)
  })
  ipcMain.handle('playlists:updateItem', (e, v: unknown, item: unknown, raw: unknown) => {
    operatorOnly(e)
    return lists.updateItem(db, pid(v), id(item), unwrap(parseItemPatch(raw)))
  })
  ipcMain.handle('playlists:setGroup', (e, v: unknown, g: unknown) => { operatorOnly(e); lists.setPlaylistGroup(db, pid(v), g) })
  ipcMain.handle('playlists:reorder', (e, raw: unknown) => { operatorOnly(e); lists.reorderPlaylists(db, idList(raw)) })
  ipcMain.handle('playlists:arrange', (e, v: unknown, order: unknown, groups: unknown) => {
    operatorOnly(e)
    if (typeof groups !== 'object' || groups === null || Array.isArray(groups) || Object.keys(groups).length > 1000) throw new Error('Invalid groups')
    return lists.arrangeItems(db, pid(v), idList(order), groups as Record<string, unknown>)
  })
  ipcMain.handle('playlists:setItemGroup', (e, v: unknown, items: unknown, g: unknown) => { operatorOnly(e); return lists.setItemGroup(db, pid(v), idList(items), g) })
  ipcMain.handle('playlists:setActive', (e, v: unknown, item: unknown) => {
    operatorOnly(e)
    lists.setActive(db, pid(v), item === null ? null : id(item))
  })

  // ---- Import / export, sample content, recent items ----
  const win = (): Electron.BrowserWindow => {
    const w = windows.getOperator()
    if (!w) throw new Error('The main window is not available.')
    return w
  }
  ipcMain.handle('transfer:previewSongs', (e) => { operatorOnly(e); return transfer.previewSongFiles(db, win(), settings.get('songMaxLines')) })
  ipcMain.handle('transfer:exportSongs', (e, ids: unknown, format: unknown) => {
    operatorOnly(e)
    const list = ids === 'all' ? 'all' : Array.isArray(ids) && ids.length <= 5000 && ids.every((n) => Number.isInteger(n) && n > 0) ? (ids as number[]) : null
    if (list === null || (format !== 'native' && format !== 'openlyrics')) throw new Error('Invalid export request')
    return transfer.exportSongFiles(db, win(), list, format)
  })
  // Backups: one file with songs, presentations, themes, service orders and media. A restore only ever reads the file the person just chose.
  const backupModules = (raw: unknown): BackupModule[] => {
    if (!Array.isArray(raw) || raw.length === 0 || raw.length > 6 || !raw.every(isBackupModule)) throw new Error('Choose what to include.')
    return [...new Set(raw)]
  }
  let pendingBackup: string | null = null
  ipcMain.handle('backup:create', async (e, raw: unknown) => {
    operatorOnly(e)
    const modules = backupModules(raw)
    const r = await dialog.showSaveDialog(win(), {
      title: 'Save backup', defaultPath: `CueDeck backup ${new Date().toISOString().slice(0, 10)}.shepbackup`,
      filters: [{ name: 'CueDeck backup', extensions: ['shepbackup'] }]
    })
    if (r.canceled || !r.filePath) return null
    const c = await collectBackup(db, dirs, modules)
    const bytes = await writeBackupFile(r.filePath, c, dirs)
    const m = c.manifest
    return { location: r.filePath, bytes, counts: { songs: m.songs.length, presentations: m.presentations.length, themes: m.themes.length, playlists: m.playlists.length, media: c.files.length } }
  })
  ipcMain.handle('backup:preview', async (e) => {
    operatorOnly(e)
    const r = await dialog.showOpenDialog(win(), { title: 'Choose a backup', properties: ['openFile'], filters: [{ name: 'CueDeck backup', extensions: ['shepbackup'] }] })
    if (r.canceled || r.filePaths.length === 0) return null
    const preview = await previewBackup(r.filePaths[0])
    pendingBackup = r.filePaths[0]
    return preview
  })
  ipcMain.handle('backup:restore', async (e, raw: unknown) => {
    operatorOnly(e)
    if (!pendingBackup) throw new Error('Choose a backup file first.')
    const modules = backupModules(raw)
    return restoreBackup(db, dirs, pendingBackup, modules)
  })
  ipcMain.handle('transfer:previewPlaylist', (e) => { operatorOnly(e); return transfer.previewPlaylistFile(db, win()) })
  ipcMain.handle('transfer:commitPlaylist', (e, raw: unknown) => { operatorOnly(e); return importPlaylist(db, validatePlaylistExport(raw)) })
  ipcMain.handle('transfer:exportPlaylist', (e, v: unknown) => { operatorOnly(e); return transfer.exportPlaylistFile(db, win(), pid(v)) })
  ipcMain.handle('songs:importMany', async (e, raw: unknown) => {
    operatorOnly(e)
    if (!Array.isArray(raw) || raw.length > 500) throw new Error('Invalid import request')
    // Yields to the event loop between batches so live commands are never held up by a big import.
    return importSongsYielding(db, raw.map((s) => unwrapSong(parseSongInput(s))))
  })
  ipcMain.handle('sample:add', (e) => { operatorOnly(e); return addSampleContent(db) })
  ipcMain.handle('activity:record', (e, type: unknown, v: unknown) => {
    operatorOnly(e)
    if (type !== 'song' && type !== 'playlist') throw new Error('Invalid activity')
    recordActivity(db, type, id(v))
  })
  ipcMain.handle('activity:list', () => listRecent(db))

  // ---- Media library ----
  const ids = (v: unknown, max = 1000): number[] => {
    if (!Array.isArray(v) || v.length > max || !v.every((n) => Number.isInteger(n) && n > 0)) throw new Error('Invalid request')
    return v as number[]
  }
  ipcMain.handle('media:list', (_e, q: MediaListQuery) => {
    const types = [null, 'image', 'video', 'audio']
    if (typeof q?.query !== 'string' || q.query.length > 200 || typeof q.trashed !== 'boolean' || !types.includes(q.type) || (q.category !== null && !(CATEGORIES as readonly string[]).includes(q.category))) {
      throw new Error('Invalid query')
    }
    return mediaRepo.listAssets(db, q)
  })
  ipcMain.handle('media:importDialog', async (e) => {
    operatorOnly(e)
    const r = await dialog.showOpenDialog(win(), {
      title: 'Import media', properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Images, video and audio', extensions: [...Object.keys(MEDIA_EXTENSIONS), ...Object.keys(CONVERTIBLE)] }, { name: 'All files', extensions: ['*'] }]
    })
    return r.canceled || r.filePaths.length === 0 ? null : importFiles(db, dirs, r.filePaths, converter())
  })
  // MOV, MKV, AVI, WMA… are converted to MP4 / M4A on import with ffmpeg (the same one streaming uses), with progress for the operator.
  const convertTmp = join(app.getPath('temp'), 'shepherd-convert')
  const converter = (): Converter | undefined => {
    const ff = findFfmpeg(settings.get('stream').ffmpegPath)
    if (!ff) return undefined
    return async (src) => {
      const name = basename(src)
      let last = -1
      const send = (p: number) => { const pct = Math.round(p * 100); if (pct !== last) { last = pct; windows.sendOperator('media:convertProgress', { name, pct }) } }
      send(0)
      try { return await convertForLibrary(ff, src, convertTmp, send) } finally { windows.sendOperator('media:convertProgress', null) }
    }
  }
  // Converts a file already in the library that the screens cannot play (for example an HEVC video): the same file id, now an MP4.
  ipcMain.handle('media:convert', async (e, v: unknown) => {
    operatorOnly(e)
    const a = mediaRepo.getAsset(db, id(v))
    if (!a || a.type === 'image') throw new Error('Only videos and sound files can be converted.')
    const conv = converter()
    if (!conv) throw new Error('Converting needs ffmpeg. Put ffmpeg.exe next to CueDeck or set its place in Settings > Streaming.')
    const out = await conv(assetPath(dirs, a.fileName))
    try { return await replaceFile(db, dirs, a.id, out) } finally { await fs.rm(out, { force: true }) }
  })
  // Folders on this computer shown in the media library (This computer). Only folders added with the dialog can be listed.
  const localFolders = (): string[] => normalizeUiPrefs(settings.get('ui')).media.folders
  // Settings > Performance: the computer's hardware, live measurements, and the graphics card switch (used after a restart).
  ipcMain.handle('perf:hardware', () => hardware())
  ipcMain.handle('perf:sample', () => sample())
  ipcMain.handle('perf:setGpu', (e, on: unknown) => { operatorOnly(e); if (typeof on !== 'boolean') throw new Error('Invalid request'); setGpuEnabled(on); return gpuEnabled() })
  ipcMain.handle('perf:restart', (e) => { operatorOnly(e); app.relaunch(); app.quit() })
  ipcMain.handle('local:addFolder', (e) => { operatorOnly(e); return chooseFolder(win()) })
  ipcMain.handle('local:list', (e, path: unknown) => {
    operatorOnly(e)
    if (typeof path !== 'string' || path.length > 1000 || !isAbsolute(path)) throw new Error('Invalid request')
    return listFolder(localFolders(), path)
  })
  ipcMain.handle('media:importPaths', (e, paths: unknown) => {
    operatorOnly(e)
    if (!Array.isArray(paths) || paths.length > 500 || !paths.every((p) => typeof p === 'string' && p.length < 1000 && isAbsolute(p))) throw new Error('Invalid request')
    return importFiles(db, dirs, paths as string[], converter()) // every file is checked by its contents, not its name
  })
  ipcMain.handle('media:setMeta', (e, v: unknown, m: MediaMeta) => {
    operatorOnly(e)
    const n = (x: unknown) => x === null || (typeof x === 'number' && Number.isFinite(x) && x >= 0 && x < 1e10)
    if (!m || !n(m.width) || !n(m.height) || !n(m.durationMs) || (m.thumbnail !== null && typeof m.thumbnail !== 'string') || (m.probeError !== null && (typeof m.probeError !== 'string' || m.probeError.length > 300))) {
      throw new Error('Invalid media details')
    }
    return saveMeta(db, dirs, id(v), m)
  })
  ipcMain.handle('media:update', (e, v: unknown, patch: { name?: unknown; category?: unknown }) => {
    operatorOnly(e)
    const mid = id(v)
    if (patch?.name !== undefined) {
      if (typeof patch.name !== 'string' || !patch.name.trim() || patch.name.length > 120) throw new Error('Enter a name up to 120 characters.')
      mediaRepo.renameAsset(db, mid, patch.name.trim())
    }
    if (patch?.category !== undefined) {
      if (typeof patch.category !== 'string' || !(CATEGORIES as readonly string[]).includes(patch.category)) throw new Error('Invalid category')
      mediaRepo.setCategory(db, mid, patch.category as MediaCategory)
    }
    return mediaRepo.getAsset(db, mid)
  })
  ipcMain.handle('media:trash', (e, v: unknown) => { operatorOnly(e); mediaRepo.trashAsset(db, id(v)) })
  ipcMain.handle('media:restore', (e, v: unknown) => { operatorOnly(e); mediaRepo.restoreAsset(db, id(v)) })
  ipcMain.handle('media:usage', (_e, v: unknown) => mediaRepo.usage(db, id(v)))
  ipcMain.handle('media:checkMissing', () => findMissing(dirs, mediaRepo.allLiveAssets(db)))
  ipcMain.handle('media:replace', async (e, v: unknown) => {
    operatorOnly(e)
    const r = await dialog.showOpenDialog(win(), { title: 'Choose the replacement file', properties: ['openFile'], filters: [{ name: 'Media files', extensions: Object.keys(MEDIA_EXTENSIONS) }] })
    return r.canceled || r.filePaths.length === 0 ? null : replaceFile(db, dirs, id(v), r.filePaths[0])
  })
  ipcMain.handle('media:setMarkers', (e, v: unknown, markers: unknown) => {
    operatorOnly(e)
    if (!isMarkers(markers)) throw new Error('Invalid markers.')
    const a = mediaRepo.getAsset(db, id(v))
    if (!a || a.type === 'image') throw new Error('Markers are for videos and sound files.')
    mediaRepo.setMarkers(db, a.id, markers)
    return mediaRepo.getAsset(db, a.id)
  })
  ipcMain.handle('media:unused', () => previewUnused(db))
  ipcMain.handle('media:purge', (e, list: unknown) => {
    operatorOnly(e)
    const unused = new Set(previewUnused(db).map((a) => a.id)) // only files nothing uses can be removed
    return purgeAssets(db, dirs, ids(list).filter((n) => unused.has(n)))
  })
  // Importing slides: PowerPoint and PDF files, and photos shown as a slideshow. The file chosen in the dialog is the only one ever read.
  let pendingSlides: { path: string; kind: 'pptx' | 'pdf' } | null = null
  const slidesTmp = join(app.getPath('temp'), 'shepherd-import')
  const MAX_PDF = 150 * 1024 * 1024
  ipcMain.handle('slides:choose', async (e) => {
    operatorOnly(e)
    const r = await dialog.showOpenDialog(win(), { title: 'Choose a PowerPoint or PDF file', properties: ['openFile'], filters: [{ name: 'PowerPoint or PDF', extensions: ['pptx', 'pdf', 'ppt'] }] })
    if (r.canceled || r.filePaths.length === 0) return null
    const path = r.filePaths[0]
    const ext = extname(path).toLowerCase()
    const name = basename(path, extname(path))
    if (ext === '.pptx') { pendingSlides = { path, kind: 'pptx' }; return { kind: 'pptx', name } }
    if (ext === '.pdf') { pendingSlides = { path, kind: 'pdf' }; return { kind: 'pdf', name } }
    pendingSlides = null
    return { kind: 'ppt', name } // the old binary format cannot be read
  })
  // A PowerPoint is drawn as exact pictures when PowerPoint (Windows) or LibreOffice is installed; otherwise rebuilt as boxes.
  let pendingDeck: { deck: ImportedDeck; options: PptxImportOptions } | null = null
  ipcMain.handle('slides:renderer', () => availableRenderer())
  ipcMain.handle('slides:pptx', async (e, raw: unknown): Promise<PptxStartResult> => {
    operatorOnly(e)
    if (pendingSlides?.kind !== 'pptx') throw new Error('Choose a PowerPoint file first.')
    const o = parsePptxOptions(raw)
    const path = pendingSlides.path
    const editable = async (renderer: SlideRenderer, note?: string): Promise<PptxStartResult> => {
      const r = await importPptx(db, dirs, path, slidesTmp, ctx.fonts, o)
      return { done: true, renderer, ...r, warnings: note ? [note, ...r.warnings] : r.warnings }
    }
    if (o.look === 'editable') return editable('none')
    const renderer = await availableRenderer()
    if (renderer === 'none') return editable('none', 'For an exact copy of every slide, install Microsoft PowerPoint or the free LibreOffice (libreoffice.org) and import again. These slides were rebuilt from the file, so some designs may differ.')
    const { deck } = await readDeckFile(path)
    const job = join(slidesTmp, `render-${Date.now().toString(36)}`)
    let powerPointProblem = ''
    if (renderer === 'powerpoint') {
      try {
        const pics = await renderWithPowerPoint(path, job, Math.min(Math.max(settings.get('outputWidth'), 1280), 3840))
        return { done: true, renderer, ...(await importSlidePictures(db, dirs, deck, pics, o)) }
      } catch (err) { powerPointProblem = (err as Error).message } finally { await fs.rm(job, { recursive: true, force: true }) }
    }
    const soffice = findSoffice()
    if (!soffice) return editable('none', `${powerPointProblem} The slides were rebuilt from the file instead, so some designs may differ.`.trim())
    try {
      const pdf = await renderWithLibreOffice(soffice, path, job)
      const kept = join(slidesTmp, `${job.split(/[\\/]/).pop()}.pdf`)
      await fs.rename(pdf, kept)
      pendingSlides = { path: kept, kind: 'pdf' }
      pendingDeck = { deck, options: o }
      return { done: false, renderer: 'libreoffice', title: deck.title, slides: deck.slides.length }
    } catch (err) {
      return editable('none', `${(err as Error).message} The slides were rebuilt from the file instead, so some designs may differ.`)
    } finally { await fs.rm(job, { recursive: true, force: true }) }
  })
  // The pictures the screen drew from LibreOffice's PDF become the presentation, with the deck's names, notes and timings.
  ipcMain.handle('slides:pptxFinish', async (e, raw: unknown): Promise<PptxImportResult> => {
    operatorOnly(e)
    const p = pendingDeck
    if (!p || !Array.isArray(raw) || !raw.every((n) => Number.isInteger(n) && n > 0) || raw.length > 600) throw new Error('Import the PowerPoint file again.')
    const pdf = pendingSlides?.kind === 'pdf' ? pendingSlides.path : null
    pendingDeck = null; pendingSlides = null
    if (pdf?.startsWith(slidesTmp)) await fs.rm(pdf, { force: true })
    return createPictureDeck(db, p.deck, raw as number[], p.options)
  })
  ipcMain.handle('slides:pdfData', async (e) => {
    operatorOnly(e)
    if (pendingSlides?.kind !== 'pdf') throw new Error('Choose a PDF file first.')
    const st = await fs.stat(pendingSlides.path)
    if (st.size > MAX_PDF) throw new Error('This PDF is larger than the app will open (150 MB).')
    return new Uint8Array(await fs.readFile(pendingSlides.path))
  })
  // A page the screen has drawn from a PDF. Only JPEG and PNG pictures are accepted, checked by their first bytes.
  ipcMain.handle('slides:savePicture', async (e, raw: unknown) => {
    operatorOnly(e)
    const r = raw as { name?: unknown; bytes?: unknown } | null
    const bytes = r && (r.bytes instanceof Uint8Array ? r.bytes : null)
    if (!r || typeof r.name !== 'string' || !bytes || bytes.length < 8 || bytes.length > 40 * 1024 * 1024) throw new Error('That picture could not be saved.')
    const png = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
    const jpg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
    if (!png && !jpg) throw new Error('That is not a picture the app can use.')
    await fs.mkdir(slidesTmp, { recursive: true })
    const tmp = join(slidesTmp, `${r.name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').trim().slice(0, 80) || 'Page'}.${png ? 'png' : 'jpg'}`)
    try {
      await fs.writeFile(tmp, bytes)
      const imp = await importFile(db, dirs, tmp, true) // a page of a PDF or slide: kept with its presentation, not in the media library
      return { asset: mediaRepo.getAsset(db, imp.asset.id), duplicate: imp.duplicateOf !== null }
    } finally { await fs.rm(tmp, { force: true }) }
  })
  ipcMain.handle('slides:pictures', async (e) => {
    operatorOnly(e)
    const r = await dialog.showOpenDialog(win(), { title: 'Choose photos for a slideshow', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Pictures', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp'] }] })
    if (r.canceled || r.filePaths.length === 0) return null
    const paths = [...r.filePaths].sort((a, b) => basename(a).localeCompare(basename(b), undefined, { numeric: true, sensitivity: 'base' })).slice(0, 300)
    const assets = []
    const problems: string[] = []
    for (const path of paths) {
      try { const imp = await importFile(db, dirs, path); assets.push({ ...mediaRepo.getAsset(db, imp.asset.id)!, nameForSlide: basename(path, extname(path)) }) } catch (err) { problems.push(`${basename(path)}: ${(err as Error).message}`) }
    }
    return { assets, problems }
  })
  // Pexels stock photos and videos. The key stays in the main process; the screen only learns whether one is saved.
  const pexelsStatus = () => ({ hasKey: ctx.pexels.key.has(), keyCanBeStored: ctx.pexels.key.persistent })
  const said = (e: unknown): string => (e instanceof PexelsError ? e.message : (e as Error).message || 'Something went wrong.')
  ipcMain.handle('pexels:status', () => pexelsStatus())
  ipcMain.handle('pexels:setKey', (e, key: unknown) => {
    operatorOnly(e)
    if (key === null) ctx.pexels.key.clear()
    else if (isPlausibleKey(key)) ctx.pexels.key.set(key.trim())
    else throw new Error('That does not look like a Pexels key. Copy it from your Pexels account page.')
    return pexelsStatus()
  })
  ipcMain.handle('pexels:search', async (e, raw: unknown): Promise<PexelsReply<unknown>> => {
    operatorOnly(e)
    const req = parseSearchRequest(raw)
    if (!req) return { ok: false, error: 'Type what to look for (up to 100 letters).' }
    try { return { ok: true, value: await ctx.pexels.service.search(req) } } catch (err) { return { ok: false, error: said(err) } }
  })
  ipcMain.handle('pexels:save', async (e, raw: unknown): Promise<PexelsReply<unknown>> => {
    operatorOnly(e)
    const r = raw as { kind?: unknown; id?: unknown } | null
    if (!r || (r.kind !== 'photo' && r.kind !== 'video') || !Number.isInteger(r.id)) return { ok: false, error: 'Choose a picture or video first.' }
    try {
      const got = await ctx.pexels.service.download(r.kind, r.id as number)
      try {
        const imp = await importFile(db, dirs, got.path)
        if (!imp.duplicateOf) mediaRepo.setCategory(db, imp.asset.id, 'background') // so it shows under Backgrounds
        return { ok: true, value: { asset: mediaRepo.getAsset(db, imp.asset.id), duplicate: imp.duplicateOf !== null } }
      } finally { await fs.rm(got.path, { force: true }) }
    } catch (err) { return { ok: false, error: said(err) } }
  })
  ipcMain.handle('pexels:openPage', (e, url: unknown) => {
    operatorOnly(e)
    // Only pexels.com pages: the credit link on a result, and the page where a key is requested.
    if (url !== PEXELS_API_PAGE && !isPexelsUrl(url)) throw new Error('Not permitted')
    return shell.openExternal(url as string)
  })
  ipcMain.handle('media:openFolder', (e) => { operatorOnly(e); return shell.openPath(dirs.root) })

  // ---- Playback (video and audio) ----
  ipcMain.handle('media:state', () => media.get())
  ipcMain.handle('media:cmd', (e, raw: unknown) => {
    operatorOnly(e)
    const c = parseMediaCommand(raw)
    if (!c) throw new Error('Invalid media command')
    if (c.type === 'load' && !mediaRepo.getAsset(db, c.asset.id)) throw new Error('That media file no longer exists.')
    // Rehearsing: a video or sound would play on the audience screen, so loading and playing are held back.
    if (engine.get().rehearsal && (c.type === 'load' || c.type === 'play')) return media.get()
    return media.dispatch(c)
  })
  ipcMain.handle('media:report', (e, raw: unknown) => {
    if (!windows.isAudience(e.sender)) throw new Error('Not permitted')
    const r = parseMediaReport(raw)
    if (r) media.report(r)
  })
  ipcMain.handle('media:audienceReady', (e) => {
    if (!windows.isAudience(e.sender)) throw new Error('Not permitted')
    return media.onAudienceReload()
  })

  // ---- Themes ----
  ipcMain.handle('themes:list', () => themeRepo.listThemes(db))
  ipcMain.handle('themes:get', (_e, v: unknown) => themeRepo.getTheme(db, id(v)))
  const themeArgs = (name: unknown, category: unknown, data: unknown) => {
    const d = parseThemeData(data)
    if (typeof name !== 'string' || name.length > 80 || typeof category !== 'string' || category.length > 40 || !d) throw new Error('Invalid theme')
    return { name, category, d }
  }
  ipcMain.handle('themes:create', (e, name: unknown, category: unknown, data: unknown) => {
    operatorOnly(e)
    const a = themeArgs(name, category, data)
    return themeRepo.createTheme(db, a.name, a.category, a.d)
  })
  ipcMain.handle('themes:update', (e, v: unknown, name: unknown, category: unknown, data: unknown) => {
    operatorOnly(e)
    const a = themeArgs(name, category, data)
    return themeRepo.updateTheme(db, id(v), a.name, a.category, a.d)
  })
  ipcMain.handle('themes:duplicate', (e, v: unknown) => { operatorOnly(e); return themeRepo.duplicateTheme(db, id(v)) })
  ipcMain.handle('themes:delete', (e, v: unknown) => { operatorOnly(e); themeRepo.deleteTheme(db, id(v)) })

  // ---- Bible ----
  const abbr = (v: unknown): string => {
    if (typeof v !== 'string' || !/^[A-Za-z0-9._-]{1,12}$/.test(v)) throw new Error('Invalid translation')
    return v
  }
  ipcMain.handle('bible:translations', () => bible.listTranslations(db))
  ipcMain.handle('bible:preview', (e) => { operatorOnly(e); return previewBibleFile(win()) })
  ipcMain.handle('bible:commit', (e, token: unknown, meta: BibleImportMeta, confirmed: unknown) => {
    operatorOnly(e)
    if (typeof token !== 'string' || !meta || typeof meta !== 'object') throw new Error('Invalid request')
    const m: BibleImportMeta = {
      abbreviation: String(meta.abbreviation ?? '').trim(), name: String(meta.name ?? '').trim(), language: String(meta.language ?? '').trim(),
      copyright: String(meta.copyright ?? '').trim(), license: String(meta.license ?? '').trim()
    }
    return commitBibleImport(db, token, m, confirmed === true)
  })
  ipcMain.handle('bible:cancel', (e) => { operatorOnly(e); cancelBibleImport() })
  // One-click public-domain Bibles (see shared/bibleCatalog): downloaded from one fixed source, with progress for the operator.
  ipcMain.handle('bible:install', async (e, v: unknown) => {
    operatorOnly(e)
    if (typeof v !== 'string' || v.length > 40) throw new Error('Invalid request')
    let last = -1
    try {
      return await installCatalogBible(db, v, (p) => { const pct = Math.round(p * 100); if (pct !== last) { last = pct; windows.sendOperator('bible:installProgress', { id: v, pct }) } })
    } finally { windows.sendOperator('bible:installProgress', null) }
  })
  ipcMain.handle('bible:sample', (e) => { operatorOnly(e); return addSampleBible(db) })
  ipcMain.handle('bible:delete', (e, v: unknown) => { operatorOnly(e); bible.deleteTranslation(db, id(v)) })
  ipcMain.handle('bible:passage', (_e, a: unknown, text: unknown) => {
    if (typeof text !== 'string' || text.length > 100) return { ok: false, error: 'Type a book and chapter, like “John 3:16”.' }
    const r = parseReference(text)
    if (!r.ok) return r
    return { ok: true, passage: bible.getPassage(db, abbr(a), r.ref) }
  })
  ipcMain.handle('bible:chapters', (_e, a: unknown, book: unknown) => {
    if (typeof book !== 'number' || !Number.isInteger(book) || book < 1 || book > 66) throw new Error('Invalid book')
    return bible.chapterCounts(db, abbr(a), book)
  })
  ipcMain.handle('bible:books', (_e, a: unknown) => bible.booksIn(db, abbr(a)))
  ipcMain.handle('bible:search', (_e, a: unknown, q: unknown) => {
    if (typeof q !== 'string' || q.length > 100) throw new Error('Invalid search')
    return bible.searchVerses(db, abbr(a), q)
  })

  // ---- Presentations ----
  ipcMain.handle('presentations:list', (_e, q: PresentationListQuery) => {
    if (typeof q?.query !== 'string' || q.query.length > 200 || typeof q.templates !== 'boolean' || typeof q.trashed !== 'boolean') throw new Error('Invalid query')
    return pres.listPresentations(db, q)
  })
  ipcMain.handle('presentations:setGroup', (e, v: unknown, g: unknown) => { operatorOnly(e); pres.setPresentationGroup(db, id(v), g) })
  ipcMain.handle('presentations:reorder', (e, raw: unknown) => { operatorOnly(e); pres.reorderPresentations(db, idList(raw)) })
  ipcMain.handle('presentations:get', (_e, v: unknown) => pres.getPresentation(db, id(v)))
  ipcMain.handle('presentations:create', (e, raw: unknown) => {
    operatorOnly(e)
    const p = parsePresentationInput(raw)
    if (!p.ok) throw new Error(p.error)
    return pres.createPresentation(db, p.value)
  })
  ipcMain.handle('presentations:save', (e, v: unknown, raw: unknown) => {
    operatorOnly(e)
    const p = parsePresentationInput(raw)
    if (!p.ok) throw new Error(p.error)
    return pres.savePresentation(db, id(v), p.value)
  })
  ipcMain.handle('presentations:duplicate', (e, v: unknown, o: { title?: unknown; asTemplate?: unknown } | undefined) => {
    operatorOnly(e)
    const title = typeof o?.title === 'string' && o.title.trim() && o.title.length <= 120 ? o.title.trim() : undefined
    return pres.duplicatePresentation(db, id(v), { title, asTemplate: typeof o?.asTemplate === 'boolean' ? o.asTemplate : undefined })
  })
  ipcMain.handle('presentations:delete', (e, v: unknown) => { operatorOnly(e); pres.deletePresentation(db, id(v)) })
  ipcMain.handle('presentations:restore', (e, v: unknown) => { operatorOnly(e); pres.restorePresentation(db, id(v)) })

  // ---- Overlays (timers, messages, props) ----
  ipcMain.handle('overlay:state', () => overlay.get())
  ipcMain.handle('overlay:cmd', (e, raw: unknown) => {
    operatorOnly(e)
    const c = parseOverlayCommand(raw)
    if (!c) throw new Error('Invalid overlay command')
    return overlay.dispatch(c)
  })

  // ---- Stage display ----
  ipcMain.handle('output2:open', (e) => { operatorOnly(e); return windows.openOutput2() })
  ipcMain.handle('output2:close', (e) => { operatorOnly(e); return windows.closeOutput2() })
  ipcMain.handle('output2:status', () => windows.output2Status())
  ipcMain.handle('output2:setFullscreen', (e, on: unknown) => {
    operatorOnly(e)
    if (typeof on !== 'boolean') throw new Error('Invalid request')
    return windows.setOutput2Fullscreen(on)
  })
  // Esc on the second screen leaves full screen (it never closes it or changes what is shown).
  ipcMain.handle('output2:requestWindowed', (e) => {
    if (!windows.isOutput2(e.sender)) throw new Error('Not permitted')
    return windows.setOutput2Fullscreen(false)
  })
  ipcMain.handle('stage:open', (e) => { operatorOnly(e); return windows.openStage() })
  ipcMain.handle('stage:close', (e) => { operatorOnly(e); return windows.closeStage() })
  ipcMain.handle('stage:status', () => windows.stageStatus())
  ipcMain.handle('stage:setFullscreen', (e, on: unknown) => {
    operatorOnly(e)
    if (typeof on !== 'boolean') throw new Error('Invalid request')
    return windows.setStageFullscreen(on)
  })
  // Esc on the stage screen leaves full screen only; it never changes what the audience sees.
  ipcMain.handle('stage:requestWindowed', (e) => {
    if (!windows.isStage(e.sender)) throw new Error('Not permitted')
    return windows.setStageFullscreen(false)
  })
  ipcMain.handle('stage:setFeed', (e, raw: unknown) => {
    operatorOnly(e)
    const f = parseStageFeed(raw)
    if (!f) throw new Error('Invalid stage information')
    feed = f
    ctx.onFeed(f)
    windows.sendToStage('stage:feed', f)
  })
  ipcMain.handle('stage:getFeed', () => feed)

  // ---- Macros and looks (their definitions are saved through settings:set; these run them) ----
  ipcMain.handle('macros:run', (e, macroId: unknown) => {
    operatorOnly(e)
    if (typeof macroId !== 'string' || macroId.length === 0 || macroId.length > 64) throw new Error('Invalid macro')
    return macros.run(macroId)
  })
  ipcMain.handle('macros:cancel', (e) => { operatorOnly(e); macros.cancelAll() })
  ipcMain.handle('macros:applyLook', (e, lookId: unknown) => {
    operatorOnly(e)
    if (typeof lookId !== 'string' || lookId.length === 0 || lookId.length > 64) throw new Error('Invalid look')
    return macros.runActions([{ type: 'look', lookId }])
  })

  // ---- Audio bin ----
  ipcMain.handle('audio:state', () => audio.get())
  ipcMain.handle('audio:request', (e, raw: unknown) => {
    operatorOnly(e)
    const r = parseAudioRequest(raw)
    if (!r) throw new Error('Invalid audio request')
    return audio.request(r)
  })
  ipcMain.handle('audio:report', (e, raw: unknown) => {
    operatorOnly(e) // only the player in the operator window reports
    const r = parseAudioPlayerReport(raw)
    if (!r) throw new Error('Invalid audio report')
    audio.fromPlayer(r)
  })

  // ---- Streaming ----
  // Viewer chat: the key goes in, never out.
  ipcMain.handle('viewerChat:state', () => ctx.viewerChat.chat.state())
  ipcMain.handle('viewerChat:clear', (e) => { operatorOnly(e); ctx.viewerChat.chat.clear() })
  ipcMain.handle('viewerChat:keyInfo', () => ({ hasKey: ctx.viewerChat.key.has(), persistent: ctx.viewerChat.key.persistent }))
  ipcMain.handle('viewerChat:setKey', (e, key: unknown) => {
    operatorOnly(e)
    if (key === null || key === '') ctx.viewerChat.key.clear()
    else if (typeof key === 'string' && /^[A-Za-z0-9_-]{20,80}$/.test(key.trim())) ctx.viewerChat.key.set(key.trim())
    else throw new Error('That does not look like a YouTube API key (it starts with AIza and has about 39 letters and numbers).')
    ctx.viewerChat.chat.apply()
    return { hasKey: ctx.viewerChat.key.has(), persistent: ctx.viewerChat.key.persistent }
  })
  ipcMain.handle('fonts:list', () => ctx.fonts.list())
  ipcMain.handle('ptz:command', async (e, raw: unknown) => {
    operatorOnly(e)
    const cmd = parsePtzCommand(raw)
    if (!cmd) throw new Error('Invalid camera movement')
    await ptz.run(cmd)
  })
  ipcMain.handle('stream:status', () => stream.controller.get())
  ipcMain.handle('stream:start', async (e) => { operatorOnly(e); await stream.start() })
  ipcMain.handle('stream:stop', (e) => { operatorOnly(e); stream.stop() })
  // The key goes in, never out: the window only learns whether one is saved.
  ipcMain.handle('stream:keyInfo', () => ({ hasKey: secrets.has(), persistent: secrets.persistent }))
  ipcMain.handle('stream:setKey', (e, key: unknown) => {
    operatorOnly(e)
    if (key === null || key === '') secrets.clear()
    else if (isValidStreamKey(key)) secrets.set(key)
    else throw new Error('A stream key cannot contain spaces or quotes.')
    return { hasKey: secrets.has(), persistent: secrets.persistent }
  })
  // Keys of the extra destinations: the same rule, in only.
  ipcMain.handle('stream:extraKeys', () => extraKeys.saved())
  ipcMain.handle('stream:setExtraKey', (e, id: unknown, key: unknown) => {
    operatorOnly(e)
    if (!isDestinationId(id)) throw new Error('Invalid destination')
    if (key === null || key === '') extraKeys.set(id, null)
    else if (isValidStreamKey(key)) extraKeys.set(id, key)
    else throw new Error('A stream key cannot contain spaces or quotes.')
    return extraKeys.saved()
  })
  ipcMain.handle('stream:ffmpeg', () => { const p = findFfmpeg(settings.get('stream').ffmpegPath); return { found: p !== null, path: p } })
  ipcMain.handle('stream:audioDevices', async (e) => {
    operatorOnly(e)
    const p = findFfmpeg(settings.get('stream').ffmpegPath)
    return p ? listAudioDevices(p) : []
  })

  // ---- Slide list for the phone remote (published by the operator window) ----
  ipcMain.handle('remote:setOutline', (e, raw: unknown) => {
    operatorOnly(e)
    const slides = parseOutline(raw)
    if (!slides) throw new Error('Invalid slide list')
    network.setOutline(slides)
  })

  // ---- System check (takes about 15 seconds: it encodes a few seconds of test picture) ----
  ipcMain.handle('selfCheck:run', (e) => { operatorOnly(e); return ctx.selfCheck() })

  // ---- Recording ----
  ipcMain.handle('record:status', () => record.controller.get())
  ipcMain.handle('record:start', async (e) => { operatorOnly(e); await record.start() })
  ipcMain.handle('record:stop', (e) => { operatorOnly(e); record.stop() })
  ipcMain.handle('record:defaultFolder', () => record.defaultFolder())
  // Reveals only the file CueDeck itself recorded; the window cannot ask for any other path.
  ipcMain.handle('record:reveal', (e) => {
    operatorOnly(e)
    const file = record.controller.get().file
    if (!file || !existsSync(file)) throw new Error('There is no recording to show yet.')
    shell.showItemInFolder(file)
  })
  ipcMain.handle('record:chooseFolder', async (e) => {
    operatorOnly(e)
    const owner = BrowserWindow.fromWebContents(e.sender)
    const r = await (owner ? dialog.showOpenDialog(owner, { properties: ['openDirectory', 'createDirectory'], defaultPath: record.defaultFolder() }) : dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'], defaultPath: record.defaultFolder() }))
    return r.canceled || r.filePaths.length === 0 ? null : r.filePaths[0]
  })

  // ---- Chat with phones, and quick overlays (operator window only) ----
  ipcMain.handle('chat:state', (e) => { operatorOnly(e); return ctx.chat.snapshot() })
  ipcMain.handle('chat:send', (e, text: unknown) => { operatorOnly(e); if (typeof text !== 'string') throw new Error('Type a message first.'); return ctx.chat.fromOperator(text) })
  ipcMain.handle('chat:markRead', (e) => { operatorOnly(e); ctx.chat.markRead() })
  ipcMain.handle('chat:clear', (e) => { operatorOnly(e); ctx.chat.clear() })

  // ---- Network (phone remote and browser sources) ----
  ipcMain.handle('network:info', () => network.info())
  ipcMain.handle('network:regeneratePin', (e) => { operatorOnly(e); network.regeneratePin(); return network.info() })
  ipcMain.handle('network:regenerateKey', (e) => { operatorOnly(e); network.regenerateOutputKey(); return network.info() })
}

function unwrapSong<T>(r: { ok: true; song: T } | { ok: false; error: string }): T {
  if (!r.ok) throw new Error(r.error)
  return r.song
}
