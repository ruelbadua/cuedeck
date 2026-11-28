import type { MediaMarker } from '@shared/markers'
import type { Hardware, PerfSample } from '@shared/performance'
import type { UpdateState } from '@shared/updates'
import type { LocalListing } from '@shared/localFiles'
import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type {
  AudienceStatus, DisplayEvent, DisplayInfo, DuplicateMatch, DuplicateQuery, LiveCommand, LiveState, Settings,
  OverlayCommand, OverlayState, StageFeed, BibleHit, BibleImportMeta, BibleImportPreview, BiblePassage, BibleTranslation, ImportPreview, ImportResult, PresentationFull, PresentationInput, PresentationListQuery, PresentationSummary, MediaAsset, MediaCommand, MediaImportResult, MediaListQuery, MediaMeta, MediaReport, MediaState, MediaUsage, Theme, ThemeData, ItemPatch, NewItem, PlaylistFull, PlaylistImportPreview, PlaylistImportResult, RecentItem, SampleResult, TransferOutcome, PlaylistMeta, PlaylistSummary, SongFull, SongInput, SongListQuery, SongSummary
} from '@shared/types'
import type { AudioBinState, AudioPlayerReport, AudioRequest } from '@shared/audioBin'
import type { RunResult } from '@shared/macros'
import type { PptxImportOptions, PptxImportResult, PptxStartResult, SlideRenderer } from '@shared/importSlides'
import type { PexelsKind, PexelsPage, PexelsReply, PexelsSaveResult, PexelsStatus } from '@shared/pexels'
import type { BackupModule, BackupPreview, BackupResult, RestoreResult } from '@shared/backup'
import type { NetworkInfo, OutlineSlide } from '@shared/remote'
import type { ChatMessage } from '@shared/chat'
import type { RecordStatus } from '@shared/record'
import type { CheckItem } from '@shared/selfCheck'
import type { StreamStatus } from '@shared/stream'
import type { UsageReport } from '@shared/ccli'
import type { RunSheetOptions } from '@shared/runSheet'
import type { ChordChartOptions } from '@shared/chordChart'
import type { PtzCommand } from '@shared/ptz'
import type { FontFile } from '@shared/fonts'
import type { SermonNotes } from '@shared/sermonNotes'
import type { ViewerChatState } from '@shared/viewerChat'
import type { RecoveryOffer } from '@shared/session'
import type { WebControlCommand, WebControlResult, WebSnapshot } from '@shared/webControl'

const on = <T>(channel: string, cb: (v: T) => void): (() => void) => {
  const h = (_e: unknown, v: T): void => cb(v)
  ipcRenderer.on(channel, h)
  return () => ipcRenderer.removeListener(channel, h)
}

const api = {
  live: {
    get: (): Promise<LiveState> => ipcRenderer.invoke('live:get'),
    dispatch: (c: LiveCommand): Promise<LiveState> => ipcRenderer.invoke('live:dispatch', c),
    setRehearsal: (on: boolean): Promise<LiveState> => ipcRenderer.invoke('live:rehearsal', on),
    onState: (cb: (s: LiveState) => void) => on<LiveState>('live:state', cb)
  },
  settings: {
    get: (): Promise<Settings> => ipcRenderer.invoke('settings:get'),
    set: (key: keyof Settings, value: unknown): Promise<Settings> => ipcRenderer.invoke('settings:set', key, value),
    onChanged: (cb: (s: Settings) => void) => on<Settings>('settings:changed', cb)
  },
  web: {
    /** Clicks, scrolling, keys, reload, back, sound and video play/pause on the web page live on the audience screens. */
    control: (c: WebControlCommand): Promise<WebControlResult> => ipcRenderer.invoke('web:control', c),
    /** A picture of that page as the audience sees it (null when no web page is live). */
    snapshot: (large = false): Promise<WebSnapshot | null> => ipcRenderer.invoke('web:snapshot', large ? 1600 : 960),
    /** Sound for web pages in this window's own previews (off unless turned on). */
    previewSound: (on: boolean): Promise<void> => ipcRenderer.invoke('web:previewSound', on)
  },
  system: {
    /** Font families installed on this computer (Windows: from the registry; elsewhere: fontconfig). */
    fonts: (): Promise<string[]> => ipcRenderer.invoke('system:fonts')
  },
  displays: {
    list: (): Promise<DisplayInfo[]> => ipcRenderer.invoke('displays:list'),
    identify: (): Promise<void> => ipcRenderer.invoke('displays:identify'),
    onEvent: (cb: (e: DisplayEvent) => void) => on<DisplayEvent>('display:event', cb)
  },
  songs: {
    list: (q: SongListQuery): Promise<SongSummary[]> => ipcRenderer.invoke('songs:list', q),
    get: (id: number): Promise<SongFull | null> => ipcRenderer.invoke('songs:get', id),
    create: (s: SongInput): Promise<SongFull> => ipcRenderer.invoke('songs:create', s),
    save: (id: number, s: SongInput): Promise<string> => ipcRenderer.invoke('songs:save', id, s),
    duplicate: (id: number): Promise<SongFull> => ipcRenderer.invoke('songs:duplicate', id),
    remove: (id: number): Promise<void> => ipcRenderer.invoke('songs:delete', id),
    restore: (id: number): Promise<void> => ipcRenderer.invoke('songs:restore', id),
    duplicates: (q: DuplicateQuery): Promise<DuplicateMatch[]> => ipcRenderer.invoke('songs:duplicates', q)
  },
  updates: {
    state: (): Promise<UpdateState> => ipcRenderer.invoke('updates:state'),
    check: (): Promise<UpdateState> => ipcRenderer.invoke('updates:check'),
    download: (): Promise<UpdateState> => ipcRenderer.invoke('updates:download'),
    install: (): Promise<void> => ipcRenderer.invoke('updates:install'),
    onState: (cb: (s: UpdateState) => void) => on<UpdateState>('updates:state', cb)
  },
  perf: {
    hardware: (): Promise<Hardware> => ipcRenderer.invoke('perf:hardware'),
    sample: (): Promise<PerfSample> => ipcRenderer.invoke('perf:sample'),
    setGpu: (on: boolean): Promise<boolean> => ipcRenderer.invoke('perf:setGpu', on),
    restart: (): Promise<void> => ipcRenderer.invoke('perf:restart')
  },
  slides: {
    choose: (): Promise<{ kind: 'pptx' | 'pdf' | 'ppt'; name: string } | null> => ipcRenderer.invoke('slides:choose'),
    renderer: (): Promise<SlideRenderer> => ipcRenderer.invoke('slides:renderer'),
    pptx: (o: PptxImportOptions): Promise<PptxStartResult> => ipcRenderer.invoke('slides:pptx', o),
    pptxFinish: (assetIds: number[]): Promise<PptxImportResult> => ipcRenderer.invoke('slides:pptxFinish', assetIds),
    pdfData: (): Promise<Uint8Array> => ipcRenderer.invoke('slides:pdfData'),
    savePicture: (name: string, bytes: Uint8Array): Promise<{ asset: MediaAsset; duplicate: boolean }> => ipcRenderer.invoke('slides:savePicture', { name, bytes }),
    pictures: (): Promise<{ assets: (MediaAsset & { nameForSlide: string })[]; problems: string[] } | null> => ipcRenderer.invoke('slides:pictures')
  },
  pexels: {
    status: (): Promise<PexelsStatus> => ipcRenderer.invoke('pexels:status'),
    setKey: (key: string | null): Promise<PexelsStatus> => ipcRenderer.invoke('pexels:setKey', key),
    search: (req: { kind: PexelsKind; query: string; page: number }): Promise<PexelsReply<PexelsPage>> => ipcRenderer.invoke('pexels:search', req),
    save: (req: { kind: PexelsKind; id: number }): Promise<PexelsReply<PexelsSaveResult>> => ipcRenderer.invoke('pexels:save', req),
    openPage: (url: string): Promise<void> => ipcRenderer.invoke('pexels:openPage', url)
  },
  backup: {
    create: (modules: BackupModule[]): Promise<BackupResult | null> => ipcRenderer.invoke('backup:create', modules),
    preview: (): Promise<BackupPreview | null> => ipcRenderer.invoke('backup:preview'),
    restore: (modules: BackupModule[]): Promise<RestoreResult> => ipcRenderer.invoke('backup:restore', modules)
  },
  transfer: {
    previewSongs: (): Promise<ImportPreview | null> => ipcRenderer.invoke('transfer:previewSongs'),
    exportSongs: (ids: number[] | 'all', format: 'native' | 'openlyrics'): Promise<TransferOutcome | null> => ipcRenderer.invoke('transfer:exportSongs', ids, format),
    previewPlaylist: (): Promise<PlaylistImportPreview | null> => ipcRenderer.invoke('transfer:previewPlaylist'),
    commitPlaylist: (p: PlaylistImportPreview['playlist']): Promise<PlaylistImportResult> => ipcRenderer.invoke('transfer:commitPlaylist', p),
    exportPlaylist: (id: number): Promise<TransferOutcome | null> => ipcRenderer.invoke('transfer:exportPlaylist', id),
    importSongs: (songs: SongInput[]): Promise<ImportResult> => ipcRenderer.invoke('songs:importMany', songs)
  },
  sample: { add: (): Promise<SampleResult> => ipcRenderer.invoke('sample:add') },
  activity: {
    record: (type: 'song' | 'playlist', id: number): Promise<void> => ipcRenderer.invoke('activity:record', type, id),
    list: (): Promise<RecentItem[]> => ipcRenderer.invoke('activity:list')
  },
  overlay: {
    state: (): Promise<OverlayState> => ipcRenderer.invoke('overlay:state'),
    command: (c: OverlayCommand): Promise<OverlayState> => ipcRenderer.invoke('overlay:cmd', c),
    onState: (cb: (s: OverlayState) => void) => on<OverlayState>('overlay:state', cb)
  },
  chat: {
    state: (): Promise<{ messages: ChatMessage[]; unread: number }> => ipcRenderer.invoke('chat:state'),
    send: (text: string): Promise<ChatMessage> => ipcRenderer.invoke('chat:send', text),
    markRead: (): Promise<void> => ipcRenderer.invoke('chat:markRead'),
    clear: (): Promise<void> => ipcRenderer.invoke('chat:clear'),
    onUpdate: (cb: (s: { messages: ChatMessage[]; unread: number }) => void) => on<{ messages: ChatMessage[]; unread: number }>('chat:update', cb)
  },
  macros: {
    run: (id: string): Promise<RunResult> => ipcRenderer.invoke('macros:run', id),
    cancel: (): Promise<void> => ipcRenderer.invoke('macros:cancel'),
    applyLook: (id: string): Promise<RunResult> => ipcRenderer.invoke('macros:applyLook', id),
    /** Next/previous from a phone. Only the operator window has this, because it owns the playlist position. */
    onRemote: (cb: (c: RemoteNav) => void) => on<RemoteNav>('remote:command', cb)
  },
  remote: {
    /** The slide list a phone can pick from (the operator window publishes it). */
    setOutline: (slides: OutlineSlide[]): Promise<void> => ipcRenderer.invoke('remote:setOutline', slides)
  },
  audio: {
    state: (): Promise<AudioBinState> => ipcRenderer.invoke('audio:state'),
    request: (r: AudioRequest): Promise<AudioBinState> => ipcRenderer.invoke('audio:request', r),
    report: (r: AudioPlayerReport): Promise<void> => ipcRenderer.invoke('audio:report', r),
    onState: (cb: (s: AudioBinState) => void) => on<AudioBinState>('audio:state', cb)
  },
  stream: {
    status: (): Promise<StreamStatus> => ipcRenderer.invoke('stream:status'),
    start: (): Promise<void> => ipcRenderer.invoke('stream:start'),
    stop: (): Promise<void> => ipcRenderer.invoke('stream:stop'),
    keyInfo: (): Promise<{ hasKey: boolean; persistent: boolean }> => ipcRenderer.invoke('stream:keyInfo'),
    setKey: (key: string | null): Promise<{ hasKey: boolean; persistent: boolean }> => ipcRenderer.invoke('stream:setKey', key),
    extraKeys: (): Promise<Record<string, boolean>> => ipcRenderer.invoke('stream:extraKeys'),
    setExtraKey: (id: string, key: string | null): Promise<Record<string, boolean>> => ipcRenderer.invoke('stream:setExtraKey', id, key),
    ffmpeg: (): Promise<{ found: boolean; path: string | null }> => ipcRenderer.invoke('stream:ffmpeg'),
    audioDevices: (): Promise<string[]> => ipcRenderer.invoke('stream:audioDevices'),
    onStatus: (cb: (s: StreamStatus) => void) => on<StreamStatus>('stream:status', cb)
  },
  selfCheck: {
    run: (): Promise<{ items: CheckItem[]; report: string }> => ipcRenderer.invoke('selfCheck:run')
  },
  record: {
    status: (): Promise<RecordStatus> => ipcRenderer.invoke('record:status'),
    start: (): Promise<void> => ipcRenderer.invoke('record:start'),
    stop: (): Promise<void> => ipcRenderer.invoke('record:stop'),
    defaultFolder: (): Promise<string> => ipcRenderer.invoke('record:defaultFolder'),
    reveal: (): Promise<void> => ipcRenderer.invoke('record:reveal'),
    chooseFolder: (): Promise<string | null> => ipcRenderer.invoke('record:chooseFolder'),
    onStatus: (cb: (s: RecordStatus) => void) => on<RecordStatus>('record:status', cb)
  },
  network: {
    info: (): Promise<NetworkInfo> => ipcRenderer.invoke('network:info'),
    regeneratePin: (): Promise<NetworkInfo> => ipcRenderer.invoke('network:regeneratePin'),
    regenerateKey: (): Promise<NetworkInfo> => ipcRenderer.invoke('network:regenerateKey')
  },
  stage: {
    open: (): Promise<AudienceStatus> => ipcRenderer.invoke('stage:open'),
    close: (): Promise<AudienceStatus> => ipcRenderer.invoke('stage:close'),
    status: (): Promise<AudienceStatus> => ipcRenderer.invoke('stage:status'),
    setFullscreen: (on: boolean): Promise<AudienceStatus> => ipcRenderer.invoke('stage:setFullscreen', on),
    requestWindowed: (): Promise<AudienceStatus> => ipcRenderer.invoke('stage:requestWindowed'),
    setFeed: (f: StageFeed): Promise<void> => ipcRenderer.invoke('stage:setFeed', f),
    getFeed: (): Promise<StageFeed> => ipcRenderer.invoke('stage:getFeed'),
    onFeed: (cb: (f: StageFeed) => void) => on<StageFeed>('stage:feed', cb),
    onStatus: (cb: (s: AudienceStatus) => void) => on<AudienceStatus>('stage:status', cb)
  },
  bible: {
    translations: (): Promise<BibleTranslation[]> => ipcRenderer.invoke('bible:translations'),
    preview: (): Promise<BibleImportPreview | null> => ipcRenderer.invoke('bible:preview'),
    commit: (token: string, meta: BibleImportMeta, confirmed: boolean): Promise<BibleTranslation> => ipcRenderer.invoke('bible:commit', token, meta, confirmed),
    cancel: (): Promise<void> => ipcRenderer.invoke('bible:cancel'),
    install: (id: string): Promise<BibleTranslation> => ipcRenderer.invoke('bible:install', id),
    onInstallProgress: (cb: (p: { id: string; pct: number } | null) => void) => on<{ id: string; pct: number } | null>('bible:installProgress', cb),
    sample: (): Promise<BibleTranslation> => ipcRenderer.invoke('bible:sample'),
    remove: (id: number): Promise<void> => ipcRenderer.invoke('bible:delete', id),
    passage: (abbreviation: string, reference: string): Promise<{ ok: true; passage: BiblePassage } | { ok: false; error: string }> => ipcRenderer.invoke('bible:passage', abbreviation, reference),
    chapters: (abbreviation: string, book: number): Promise<{ chapter: number; verses: number }[]> => ipcRenderer.invoke('bible:chapters', abbreviation, book),
    books: (abbreviation: string): Promise<number[]> => ipcRenderer.invoke('bible:books', abbreviation),
    search: (abbreviation: string, query: string): Promise<BibleHit[]> => ipcRenderer.invoke('bible:search', abbreviation, query)
  },
  presentations: {
    list: (q: PresentationListQuery): Promise<PresentationSummary[]> => ipcRenderer.invoke('presentations:list', q),
    get: (id: number): Promise<PresentationFull | null> => ipcRenderer.invoke('presentations:get', id),
    create: (p: PresentationInput): Promise<PresentationFull> => ipcRenderer.invoke('presentations:create', p),
    save: (id: number, p: PresentationInput): Promise<string> => ipcRenderer.invoke('presentations:save', id, p),
    duplicate: (id: number, o?: { title?: string; asTemplate?: boolean }): Promise<PresentationFull> => ipcRenderer.invoke('presentations:duplicate', id, o),
    remove: (id: number): Promise<void> => ipcRenderer.invoke('presentations:delete', id),
    restore: (id: number): Promise<void> => ipcRenderer.invoke('presentations:restore', id),
    setGroup: (id: number, group: string): Promise<void> => ipcRenderer.invoke('presentations:setGroup', id, group),
    reorder: (ids: number[]): Promise<void> => ipcRenderer.invoke('presentations:reorder', ids)
  },
  media: {
    list: (q: MediaListQuery): Promise<MediaAsset[]> => ipcRenderer.invoke('media:list', q),
    importDialog: (): Promise<MediaImportResult | null> => ipcRenderer.invoke('media:importDialog'),
    importPaths: (paths: string[]): Promise<MediaImportResult> => ipcRenderer.invoke('media:importPaths', paths),
    convert: (id: number): Promise<MediaAsset> => ipcRenderer.invoke('media:convert', id),
    setMarkers: (id: number, markers: MediaMarker[]): Promise<MediaAsset> => ipcRenderer.invoke('media:setMarkers', id, markers),
    onConvertProgress: (cb: (p: { name: string; pct: number } | null) => void) => on<{ name: string; pct: number } | null>('media:convertProgress', cb),
    /** Real file paths for files dropped onto the window (the page itself cannot read them). */
    pathsFor: (files: File[]): string[] => files.map((f) => webUtils.getPathForFile(f)),
    addLocalFolder: (): Promise<string | null> => ipcRenderer.invoke('local:addFolder'),
    listLocal: (path: string): Promise<LocalListing> => ipcRenderer.invoke('local:list', path),
    setMeta: (id: number, m: MediaMeta): Promise<MediaAsset> => ipcRenderer.invoke('media:setMeta', id, m),
    update: (id: number, patch: { name?: string; category?: string }): Promise<MediaAsset> => ipcRenderer.invoke('media:update', id, patch),
    trash: (id: number): Promise<void> => ipcRenderer.invoke('media:trash', id),
    restore: (id: number): Promise<void> => ipcRenderer.invoke('media:restore', id),
    usage: (id: number): Promise<MediaUsage> => ipcRenderer.invoke('media:usage', id),
    checkMissing: (): Promise<number[]> => ipcRenderer.invoke('media:checkMissing'),
    replace: (id: number): Promise<MediaAsset | null> => ipcRenderer.invoke('media:replace', id),
    unused: (): Promise<MediaAsset[]> => ipcRenderer.invoke('media:unused'),
    purge: (ids: number[]): Promise<number> => ipcRenderer.invoke('media:purge', ids),
    openFolder: (): Promise<string> => ipcRenderer.invoke('media:openFolder'),
    state: (): Promise<MediaState> => ipcRenderer.invoke('media:state'),
    command: (c: MediaCommand): Promise<MediaState> => ipcRenderer.invoke('media:cmd', c),
    onState: (cb: (s: MediaState) => void) => on<MediaState>('media:state', cb),
    // used by the audience screen only
    report: (r: MediaReport): Promise<void> => ipcRenderer.invoke('media:report', r),
    audienceReady: (): Promise<MediaState> => ipcRenderer.invoke('media:audienceReady')
  },
  themes: {
    list: (): Promise<Theme[]> => ipcRenderer.invoke('themes:list'),
    get: (id: number): Promise<Theme | null> => ipcRenderer.invoke('themes:get', id),
    create: (name: string, category: string, data: ThemeData): Promise<Theme> => ipcRenderer.invoke('themes:create', name, category, data),
    update: (id: number, name: string, category: string, data: ThemeData): Promise<Theme> => ipcRenderer.invoke('themes:update', id, name, category, data),
    duplicate: (id: number): Promise<Theme> => ipcRenderer.invoke('themes:duplicate', id),
    remove: (id: number): Promise<void> => ipcRenderer.invoke('themes:delete', id)
  },
  playlists: {
    list: (trashed: boolean): Promise<PlaylistSummary[]> => ipcRenderer.invoke('playlists:list', trashed),
    get: (id: number): Promise<PlaylistFull | null> => ipcRenderer.invoke('playlists:get', id),
    create: (m: PlaylistMeta): Promise<PlaylistFull> => ipcRenderer.invoke('playlists:create', m),
    update: (id: number, m: PlaylistMeta): Promise<PlaylistFull> => ipcRenderer.invoke('playlists:update', id, m),
    duplicate: (id: number, o?: { name?: string; asTemplate?: boolean }): Promise<PlaylistFull> => ipcRenderer.invoke('playlists:duplicate', id, o),
    remove: (id: number): Promise<void> => ipcRenderer.invoke('playlists:delete', id),
    restore: (id: number): Promise<void> => ipcRenderer.invoke('playlists:restore', id),
    addItem: (id: number, item: NewItem, at?: number): Promise<PlaylistFull> => ipcRenderer.invoke('playlists:addItem', id, item, at),
    removeItem: (id: number, itemId: number): Promise<PlaylistFull> => ipcRenderer.invoke('playlists:removeItem', id, itemId),
    moveItem: (id: number, itemId: number, to: number): Promise<PlaylistFull> => ipcRenderer.invoke('playlists:moveItem', id, itemId, to),
    updateItem: (id: number, itemId: number, patch: ItemPatch): Promise<PlaylistFull> => ipcRenderer.invoke('playlists:updateItem', id, itemId, patch),
    setActive: (id: number, itemId: number | null): Promise<void> => ipcRenderer.invoke('playlists:setActive', id, itemId),
    setGroup: (id: number, group: string): Promise<void> => ipcRenderer.invoke('playlists:setGroup', id, group),
    reorder: (ids: number[]): Promise<void> => ipcRenderer.invoke('playlists:reorder', ids),
    setItemGroup: (id: number, itemIds: number[], group: string): Promise<PlaylistFull> => ipcRenderer.invoke('playlists:setItemGroup', id, itemIds, group),
    arrange: (id: number, order: number[], groups: Record<string, string>): Promise<PlaylistFull> => ipcRenderer.invoke('playlists:arrange', id, order, groups)
  },
  output2: {
    open: (): Promise<AudienceStatus> => ipcRenderer.invoke('output2:open'),
    close: (): Promise<AudienceStatus> => ipcRenderer.invoke('output2:close'),
    status: (): Promise<AudienceStatus> => ipcRenderer.invoke('output2:status'),
    setFullscreen: (on: boolean): Promise<AudienceStatus> => ipcRenderer.invoke('output2:setFullscreen', on),
    requestWindowed: (): Promise<AudienceStatus> => ipcRenderer.invoke('output2:requestWindowed'),
    onStatus: (cb: (s: AudienceStatus) => void) => on<AudienceStatus>('output2:status', cb)
  },
  usage: {
    record: (songId: number): Promise<boolean> => ipcRenderer.invoke('usage:record', songId),
    report: (from: string, to: string): Promise<UsageReport> => ipcRenderer.invoke('usage:report', from, to),
    remove: (songId: number, day: string): Promise<void> => ipcRenderer.invoke('usage:remove', songId, day),
    exportCsv: (from: string, to: string): Promise<TransferOutcome | null> => ipcRenderer.invoke('usage:exportCsv', from, to)
  },
  runSheet: {
    export: (playlistId: number, o: RunSheetOptions): Promise<TransferOutcome | null> => ipcRenderer.invoke('runSheet:export', playlistId, o)
  },
  viewerChat: {
    state: (): Promise<ViewerChatState> => ipcRenderer.invoke('viewerChat:state'),
    clear: (): Promise<void> => ipcRenderer.invoke('viewerChat:clear'),
    keyInfo: (): Promise<{ hasKey: boolean; persistent: boolean }> => ipcRenderer.invoke('viewerChat:keyInfo'),
    setKey: (key: string | null): Promise<{ hasKey: boolean; persistent: boolean }> => ipcRenderer.invoke('viewerChat:setKey', key),
    onUpdate: (cb: (s: ViewerChatState) => void) => on<ViewerChatState>('viewerChat:update', cb)
  },
  app: {
    onMessage: (cb: (m: { kind: 'info' | 'notice'; text: string }) => void) => on<{ kind: 'info' | 'notice'; text: string }>('app:message', cb)
  },
  fonts: {
    list: (): Promise<FontFile[]> => ipcRenderer.invoke('fonts:list'),
    onChanged: (cb: (f: FontFile[]) => void) => on<FontFile[]>('fonts:changed', cb)
  },
  ptz: {
    command: (cmd: PtzCommand): Promise<void> => ipcRenderer.invoke('ptz:command', cmd),
    onUsb: (cb: (r: { cmd: PtzCommand; speed: number }) => void) => on<{ cmd: PtzCommand; speed: number }>('ptz:usb', cb)
  },
  sermon: {
    get: (playlistId: number): Promise<SermonNotes> => ipcRenderer.invoke('sermon:get', playlistId),
    save: (playlistId: number, n: { title: string; body: string }): Promise<string> => ipcRenderer.invoke('sermon:save', playlistId, n),
    exportPdf: (playlistId: number): Promise<TransferOutcome | null> => ipcRenderer.invoke('sermon:exportPdf', playlistId)
  },
  chordChart: {
    export: (kind: 'song' | 'playlist', id: number, o: ChordChartOptions): Promise<TransferOutcome | null> => ipcRenderer.invoke('chordChart:export', kind, id, o)
  },
  diagnostics: {
    get: (): Promise<string> => ipcRenderer.invoke('diagnostics:get'),
    copy: (): Promise<void> => ipcRenderer.invoke('diagnostics:copy'),
    openLogs: (): Promise<void> => ipcRenderer.invoke('diagnostics:openLogs')
  },
  session: {
    recovery: (): Promise<RecoveryOffer | null> => ipcRenderer.invoke('session:recovery'),
    dismissRecovery: (): Promise<void> => ipcRenderer.invoke('session:dismissRecovery')
  },
  audience: {
    open: (): Promise<AudienceStatus> => ipcRenderer.invoke('audience:open'),
    close: (): Promise<AudienceStatus> => ipcRenderer.invoke('audience:close'),
    setFullscreen: (on: boolean): Promise<AudienceStatus> => ipcRenderer.invoke('audience:setFullscreen', on),
    requestWindowed: (): Promise<AudienceStatus> => ipcRenderer.invoke('audience:requestWindowed'),
    status: (): Promise<AudienceStatus> => ipcRenderer.invoke('audience:status'),
    onStatus: (cb: (s: AudienceStatus) => void) => on<AudienceStatus>('audience:status', cb)
  }
}

contextBridge.exposeInMainWorld('api', api)
type RemoteNav = { type: 'next' | 'previous' } | { type: 'goto'; slideId: string } | { type: 'sermon'; op: 'next' | 'previous' }
export type Api = typeof api
