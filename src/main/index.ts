import './appIdentity' // first: the app's name and where its data lives
import { app, safeStorage, session, BrowserWindow, ipcMain } from 'electron'
import { networkInterfaces } from 'node:os'
import { join } from 'path'
import { spawn } from 'node:child_process'
import { openDb } from './db'
import { SettingsStore } from './settings'
import { LiveEngine } from './liveEngine'
import { hiddenFromAudience } from '@shared/overlays'
import type { OverlayState } from '@shared/types'
import { WindowManager } from './windows'
import { registerIpc } from './ipc'
import { registerServiceTools, trackSession } from './serviceTools'
import { ensureDirs } from './mediaFiles'
import { MediaController } from './mediaController'
import { OverlayController } from './overlayController'
import { handleMediaProtocol, registerMediaScheme } from './mediaProtocol'
import { applyGpuChoice } from './perfMonitor'
import { normalizeUiPrefs } from '@shared/uiPrefs'
import { handleRemotePreview } from './remotePreview'
import { ensurePresets } from './themeRepo'
import { cleanIncomplete } from './bibleRepo'
import { ensureBuiltInTemplates } from './presentationRepo'
import { log } from './log'
import { relaxFraming } from './frameHeaders'
import { AudioController } from './audioController'
import { MacroRunner } from './macroRunner'
import { NetworkManager } from './network'
import { ChatService } from './chatService'
import { SecretMap, SecretStore } from './secrets'
import { PtzController } from './ptz'
import { FontLibrary } from './fontLibrary'
import { systemFonts } from './systemFonts'
import { isFontFileName } from '@shared/fonts'
import { ViewerChat } from './viewerChat'
import { scheduleActions } from '@shared/streamSchedule'
import { PexelsService } from './pexels'
import { StreamController } from './streamController'
import { CaptureHub } from './captureHub'
import { RecordController } from './recordController'
import { accessSync, constants, existsSync, mkdirSync, statfsSync } from 'node:fs'
import { release, type as osType } from 'node:os'
import { canResolve, portIsFree, runProcess } from './runProcess'
import { runSelfCheck } from './selfCheck'
import { formatReport } from '@shared/selfCheck'
import { lanAddresses } from './network'
import { installPermissionHandlers } from './permissions'
import { withLayout, withSource, type CameraLayout, type CameraTarget } from '@shared/camera'
import { startOffscreenCapture } from './streamCapture'
import { findFfmpeg } from './ffmpegLocator'
import * as mediaRepo from './mediaRepo'
import { assetPath } from './mediaFiles'
import { EMPTY_FEED } from '@shared/stage'
import { isActive } from '@shared/stream'
import { isRecording } from '@shared/record'
import type { StageFeed } from '@shared/types'
import { Updater } from './updater'
import { Splash } from './splash'
import { DEFAULT_UPDATES } from '@shared/updates'

registerMediaScheme() // must happen before the app is ready
applyGpuChoice() // the graphics card can be turned off in Settings > Performance (after a restart)
if (!app.requestSingleInstanceLock()) app.quit()

process.on('uncaughtException', (e) => log('error', 'uncaughtException', e))
process.on('unhandledRejection', (e) => log('error', 'unhandledRejection', e))

app.whenReady().then(async () => {
  const db = openDb(join(app.getPath('userData'), 'library.db'))
  const dirs = await ensureDirs(join(app.getPath('userData'), 'media'))
  handleMediaProtocol(db, dirs, () => normalizeUiPrefs(settings.get('ui')).media.folders)
  // Fonts added for imported presentations; every window (and the stream and OBS pages) is told when the list changes.
  const fonts = new FontLibrary(join(dirs.root, 'fonts'), (list) => { for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('fonts:changed', list); network?.pushOutput() }, fetch, async () => new Set((await systemFonts()).map((f) => f.toLowerCase())))
  void fonts.list() // read the saved list once, so screens and the stream page know the fonts from the start
  ensurePresets(db)
  ensureBuiltInTemplates(db)
  cleanIncomplete(db) // a Bible import that never finished is removed, never shown half-done
  const settings = new SettingsStore(db)
  // The CueDeck splash screen plays while everything below gets ready (Settings > General can turn it off).
  const splash = settings.get('splashScreen') !== false ? new Splash() : null
  splash?.open()
  const engine = new LiveEngine()
  const recovery = trackSession(settings) // read before the engine overwrites the saved slide below

  // Recovery data only. Nothing is ever put on the audience screen automatically after a restart.
  engine.subscribe((s) => {
    try { settings.setInternal('session.lastLive', { slide: s.current, savedAt: new Date().toISOString() }) }
    catch (e) { log('warn', 'Could not save session state', e) }
  })

  const windows = new WindowManager(engine, settings)
  const media = new MediaController((s) => { windows.broadcast('media:state', s); network?.onMedia(s) })
  let feed: StageFeed = EMPTY_FEED
  let network!: NetworkManager // created below; the pieces that need each other are connected through these closures
  // While rehearsing, the audience and stage screens get overlays with no messages or props.
  const sendOverlay = (s: OverlayState): void => {
    windows.sendOperator('overlay:state', s)
    windows.sendOutputs('overlay:state', engine.get().rehearsal ? hiddenFromAudience(s) : s)
  }
  const overlay = new OverlayController((s) => { sendOverlay(s); network?.pushOutput() })
  const chat = new ChatService((s) => windows.sendOperator('chat:update', s))
  engine.subscribe(() => network?.pushOutput())
  engine.subscribeWorking(() => network?.pushOutput())

  const audio = new AudioController({
    emit: (s) => windows.broadcast('audio:state', s),
    playlists: () => settings.get('audioPlaylists'),
    asset: (id) => { const a = mediaRepo.getAsset(db, id); return a ? { id: a.id, name: a.name, type: a.type, deleted: a.deleted } : null }
  })

  const secrets = new SecretStore(join(app.getPath('userData'), 'stream.key'), {
    available: () => safeStorage.isEncryptionAvailable(),
    encrypt: (s) => safeStorage.encryptString(s),
    decrypt: (b) => safeStorage.decryptString(b)
  })
  // The keys of the extra stream destinations, encrypted the same way, in their own file.
  const extraKeys = new SecretMap(new SecretStore(join(app.getPath('userData'), 'stream-extra.keys'), {
    available: () => safeStorage.isEncryptionAvailable(),
    encrypt: (s) => safeStorage.encryptString(s),
    decrypt: (b) => safeStorage.decryptString(b)
  }))
  // Viewer chat: the YouTube API key is kept encrypted like the stream key; Twitch needs none.
  const youtubeKey = new SecretStore(join(app.getPath('userData'), 'youtube.key'), {
    available: () => safeStorage.isEncryptionAvailable(),
    encrypt: (s) => safeStorage.encryptString(s),
    decrypt: (b) => safeStorage.decryptString(b)
  })
  const viewerChat = new ViewerChat({ settings: () => settings.get('viewerChat'), youtubeKey: () => youtubeKey.get(), emit: (s) => windows.sendOperator('viewerChat:update', s), log })
  viewerChat.apply()
  app.on('will-quit', () => viewerChat.dispose())
  const pexelsKey = new SecretStore(join(app.getPath('userData'), 'pexels.key'), {
    available: () => safeStorage.isEncryptionAvailable(),
    encrypt: (s) => safeStorage.encryptString(s),
    decrypt: (b) => safeStorage.decryptString(b)
  })
  const pexels = new PexelsService(pexelsKey, join(app.getPath('temp'), 'shepherd-pexels'))
  // One hidden window draws the output for the stream and the recorder when they want the same size.
  const captureHub = new CaptureHub((w, h, fps, onFrame) => startOffscreenCapture(network.internalOutputUrl(), w, h, fps, onFrame))
  const streamController = new StreamController({
    settings: () => settings.get('stream'),
    key: () => secrets.get(),
    extras: () => (settings.get('stream').extras ?? []).filter((d) => d.enabled && d.url).map((d) => ({ id: d.id, label: d.label, url: d.url, key: extraKeys.get(d.id) })),
    platform: process.platform === 'win32' || process.platform === 'darwin' ? process.platform : 'linux',
    findFfmpeg,
    spawn: (cmd, args) => spawn(cmd, args, { windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] }) as never,
    startCapture: (w, h, fps, onFrame) => ({ stop: captureHub.subscribe(w, h, fps, onFrame) }),
    emit: (s) => {
      windows.broadcast('stream:status', s)
      if (!isActive(s)) void network.setStreaming(false) // the output page is no longer needed
    },
    log: (level, message) => log(level, message)
  })
  const startStream = async (): Promise<void> => {
    await network.setStreaming(true) // the stream renderer loads the output page from the built-in server
    try { streamController.start() } catch (e) { await network.setStreaming(false); throw e }
  }
  const stopStream = (): void => { scheduledRun = null; streamController.stop() }

  // Scheduled streams: checked every 10 seconds. A stream the schedule started is stopped by it too (if it has a length);
  // a stream someone started by hand is never stopped by the schedule.
  let scheduledRun: { id: string; at: number } | null = null
  let lastScheduleCheck = Date.now()
  const scheduleTimer = setInterval(() => {
    const now = Date.now()
    const list = settings.get('streamSchedule')
    const state = streamController.get().state
    if (scheduledRun && (state === 'idle' || state === 'error')) scheduledRun = null
    const act = scheduleActions(list, lastScheduleCheck, now, scheduledRun)
    lastScheduleCheck = now
    if (act.stop && scheduledRun) {
      log('info', 'Scheduled stream finished; stopping')
      scheduledRun = null
      streamController.stop()
      windows.sendOperator('app:message', { kind: 'info', text: 'The scheduled stream has ended and was stopped.' })
    } else if (act.start && state === 'idle') {
      const run = { id: act.start.schedule.id, at: act.start.at }
      log('info', `Starting scheduled stream “${act.start.schedule.name}”`)
      startStream().then(() => { scheduledRun = run; windows.sendOperator('app:message', { kind: 'info', text: `The scheduled stream “${act.start!.schedule.name}” has started.` }) })
        .catch((e: Error) => windows.sendOperator('app:message', { kind: 'notice', text: `The scheduled stream could not start: ${e.message}` }))
    }
  }, 10_000)
  scheduleTimer.unref?.()
  app.on('will-quit', () => clearInterval(scheduleTimer))

  const recordFolder = (): string => settings.get('recording').folder || join(app.getPath('videos'), 'CueDeck Recordings')
  const recorder = new RecordController({
    settings: () => settings.get('recording'),
    audioDevice: () => settings.get('stream').audioDevice,
    ffmpegPath: () => settings.get('stream').ffmpegPath,
    platform: process.platform === 'win32' || process.platform === 'darwin' ? process.platform : 'linux',
    findFfmpeg,
    folder: recordFolder,
    ensureFolder: (f) => { mkdirSync(f, { recursive: true }); accessSync(f, constants.W_OK) },
    freeBytes: (f) => { try { const s = statfsSync(f); return Number(s.bavail) * Number(s.bsize) } catch { return null } },
    exists: (p) => existsSync(p),
    joinPath: (f, n) => join(f, n),
    spawn: (cmd, args) => spawn(cmd, args, { windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] }) as never,
    startCapture: (w, h, fps, onFrame) => ({ stop: captureHub.subscribe(w, h, fps, onFrame) }),
    emit: (s) => {
      windows.broadcast('record:status', s)
      if (!isRecording(s)) void network.needOutput('record', false)
    },
    log: (level, message) => log(level, message)
  })
  const startRecord = async (): Promise<void> => {
    await network.needOutput('record', true)
    try { recorder.start() } catch (e) { await network.needOutput('record', false); throw e }
  }
  const stopRecord = (): void => recorder.stop()

  const setCameraLayout = (target: CameraTarget, layout: CameraLayout): void => { settings.set('camera', withLayout(settings.get('camera'), target, layout)) }
  const setCameraSource = (id: string): void => { settings.set('camera', withSource(settings.get('camera'), id)) }
  // PTZ: network cameras get VISCA from here; a USB camera is moved by the operator window, which holds the camera.
  const ptz = new PtzController({ settings: () => settings.get('camera').ptz, toOperator: (cmd, speed) => windows.sendOperator('ptz:usb', { cmd, speed }), log })
  app.on('will-quit', () => ptz.dispose())
  const platform = process.platform === 'win32' || process.platform === 'darwin' ? process.platform : 'linux'
  let checking: Promise<{ items: Awaited<ReturnType<typeof runSelfCheck>>; report: string }> | null = null
  const runCheck = (): Promise<{ items: Awaited<ReturnType<typeof runSelfCheck>>; report: string }> => {
    if (checking) return checking // a second click joins the check already running
    checking = (async () => {
      try {
        const items = await runSelfCheck({
          platform, stream: settings.get('stream'), recording: settings.get('recording'), network: settings.get('network'),
          hasKey: secrets.has(), keyCanBeStored: secrets.persistent, findFfmpeg, run: runProcess,
          recordFolder, ensureFolder: (f) => { mkdirSync(f, { recursive: true }); accessSync(f, constants.W_OK) },
          freeBytes: (f) => { try { const s = statfsSync(f); return Number(s.bavail) * Number(s.bsize) } catch { return null } },
          portIsFree, serverRunningOn: () => (network.serverRunning ? network.info().port : null),
          lanAddresses: () => lanAddresses(networkInterfaces() as never), resolveHost: canResolve
        })
        return { items, report: formatReport(items, { app: app.getVersion(), os: `${osType()} ${release()}`, when: new Date().toISOString().slice(0, 16).replace('T', ' ') }) }
      } finally { checking = null }
    })()
    return checking
  }

  const macros = new MacroRunner({
    settings, setSetting: (k, v) => { settings.set(k, v) }, live: engine, overlay,
    audio: (op, playlistId) => { audio.request(op === 'playPlaylist' ? { type: 'playPlaylist', playlistId: playlistId ?? '' } : { type: op }) },
    stream: (op) => (op === 'start' ? startStream() : stopStream()),
    record: (op) => (op === 'start' ? startRecord() : stopRecord()),
    setCameraLayout, setCameraSource, ptz: (cmd) => ptz.run(cmd),
    onError: (message, e) => log('warn', message, e)
  })

  // Camera yes (video only), microphone never, and only for CueDeck's own windows and the local stream renderer.
  installPermissionHandlers(session.defaultSession as never, () => {
    const dev = process.env['ELECTRON_RENDERER_URL']
    return { devOrigin: dev ? new URL(dev).origin : null, serverPort: network.serverRunning ? network.info().port : null }
  })

  // Web pages shown on a slide live in a frame; sites that forbid framing would show a blank white box (see frameHeaders.ts).
  session.defaultSession.webRequest.onHeadersReceived({ urls: ['https://*/*'], types: ['subFrame'] }, (details, callback) => {
    callback({ responseHeaders: relaxFraming((details.responseHeaders ?? {}) as Record<string, string[]>) })
  })

  network = new NetworkManager({
    settings, live: engine, overlay, chat, audio, macros, feed: () => feed, setCameraLayout, setCameraSource, ptz: (cmd) => ptz.run(cmd),
    stream: { get: () => streamController.get(), start: startStream, stop: stopStream },
    record: { get: () => recorder.get(), start: startRecord, stop: stopRecord },
    media,
    fonts: () => fonts.cached(),
    fontPath: (f) => (isFontFileName(f) && fonts.cached().some((x) => x.file === f) ? join(fonts.dir, f) : null),
    mediaFile: (id) => {
      const a = mediaRepo.getAsset(db, id)
      return a && !a.deleted && ['image', 'video'].includes(a.type) ? { path: assetPath(dirs, a.fileName), mime: a.mime || 'application/octet-stream' } : null
    },
    relay: (cmd) => {
      const op = windows.getOperator()
      if (!op || op.isDestroyed()) throw new Error('The operator window is not open.')
      op.webContents.send('remote:command', cmd)
    },
    interfaces: () => networkInterfaces() as never,
    log: (level, message, e) => log(level, message, e)
  })
  settings.onChange((key) => {
    if (key === 'network' || key === 'outputKey') void network.apply()
    if (key === 'viewerChat') viewerChat.apply()
    if (key === 'camera') network.pushOutput() // the stream and recording follow the camera scene
    if (key === 'transitionType' || key === 'transitionMs' || key === 'outputWidth' || key === 'outputHeight') network.pushOutput()
  })
  void network.apply()
  handleRemotePreview({ churchName: () => settings.get('churchName'), design: () => settings.get('remoteDesign'), state: () => network.remoteState(), outline: () => network.outline() })
  app.on('before-quit', () => { streamController.dispose(); recorder.dispose(); void network.dispose() })

  registerIpc(engine, settings, windows, db, {
    dirs, media, overlay, chat, audio, macros, network, secrets, extraKeys, ptz, fonts, viewerChat: { chat: viewerChat, key: youtubeKey }, pexels: { service: pexels, key: pexelsKey }, stream: { controller: streamController, start: startStream, stop: stopStream },
    record: { controller: recorder, start: startRecord, stop: stopRecord, defaultFolder: recordFolder }, selfCheck: runCheck, onFeed: (f) => { feed = f },
    onRehearsalChanged: () => { sendOverlay(overlay.get()); network?.pushOutput() }
  })
  registerServiceTools(db, settings, windows, engine, recovery)
  // Automatic updates from GitHub Releases: downloaded in the background, installed when CueDeck closes (or on Restart now).
  const updater = new Updater(() => settings.get('updates') ?? DEFAULT_UPDATES, (st) => windows.sendOperator('updates:state', st))
  const fromOperator = (e: Electron.IpcMainInvokeEvent): void => { if (!windows.isOperator(e.sender)) throw new Error('Not permitted') }
  ipcMain.handle('updates:state', () => updater.get())
  ipcMain.handle('updates:check', (e) => { fromOperator(e); return updater.check() })
  ipcMain.handle('updates:download', (e) => { fromOperator(e); return updater.download() })
  ipcMain.handle('updates:install', (e) => { fromOperator(e); updater.install() })
  settings.onChange((key) => { if (key === 'updates') updater.apply() })
  app.on('before-quit', () => updater.dispose())
  updater.apply()
  windows.createOperator(splash ? (show) => splash.handOver(show) : undefined)
  log('info', `Started v${app.getVersion()}`)
})

app.on('window-all-closed', () => app.quit())
