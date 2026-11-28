import { maxBuildStep } from '@shared/animation'
import { cueKey } from '@shared/macros'
import { convertText, playedChords, preferFlats, stripChords, transposeChord, transposeText } from '@shared/chords'
import { create } from 'zustand'
import { DEFAULT_FORMAT, resolveFormat } from '@shared/format'
import { History } from '@shared/history'
import { resolveMedia } from '@shared/media'
import { applyTheme } from '@shared/themes'
import { initialLive } from '@shared/liveReducer'
import { buildSections, parseLyrics } from '@shared/lyrics'
import * as ops from '@shared/songOps'
import type {
  BackgroundMedia, BibleOptions, AudienceStatus, DisplayInfo, ItemPatch, LiveCommand, LiveState, NewItem, PlaylistFull, PlaylistItem, PlaylistMeta,
  PlaylistSummary, RecentItem, Settings, Slide, SongFull, SongInput, SongSlide, SongSummary, ThemeData
} from '@shared/types'
import { DEFAULT_SETTINGS } from '@shared/validate'
import { applyCue, cueText, type CountdownCue } from '@shared/countdownItem'
import { COUNTDOWN_PROP, COUNTDOWN_TIMER } from '@shared/overlays'
import { creditLine, creditOnSlide, songCredit } from '@shared/ccli'

/** unsaved: an edit is waiting for its save; saving: it is being written now. */
export type SaveStatus = 'saved' | 'unsaved' | 'saving' | 'error'
export type Dialog = 'settings' | 'help' | 'shortcuts' | 'newPresentation' | 'addPresentation' | 'addBible' | 'newSong' | 'newPlaylist' | 'addSong' | 'addSlide' | 'transfer' | 'chords' | 'chordEditor' | 'tour' | 'importSlides' | 'addWeb' | 'designSlide' | 'editCountdown' | 'editStage' | 'ccliReport' | 'runSheet' | 'diagnostics' | 'editAudience' | 'remoteDesign' | 'songStudio' | 'addCamera' | 'addCountdown' | null
export type Mode = 'scratch' | 'songs' | 'playlists' | 'recent' | 'media' | 'themes' | 'bible' | 'presentations' | 'show' | 'control'
export type WorkTab = 'slides' | 'lyrics'
type SongMeta = Pick<SongInput, 'title' | 'author' | 'copyright' | 'licenseInfo' | 'ccliNumber' | 'language' | 'tags' | 'key' | 'stageKey' | 'chordMode' | 'background' | 'backgroundMedia' | 'format' | 'arrangements'>

const uid = () => crypto.randomUUID()
const DEFAULT_BG = '#14233f'

/** The item the operator has selected in the service order (a selected slide wins over a selected row). */
export function selectedItemOf(p: PlaylistFull | null, selectedId: string | null, selectedItemId: number | null): PlaylistItem | null {
  if (!p) return null
  const bySlide = selectedId ? p.items.find((i) => i.slides.some((s) => s.id === selectedId)) : undefined
  return bySlide ?? p.items.find((i) => i.id === selectedItemId) ?? null
}

/** A song slide's chords for the stage, as the band plays them (moved to the stage key when the song has one). Nothing for a slide without chords. */
const songChords = (body: string, song: { key?: string; stageKey?: string; chordMode?: 'letters' | 'numbers' }): { chords?: string; chordKey?: string; chordMode?: 'numbers' } => {
  const p = playedChords(body, song)
  return p ? { chords: p.chords, ...(p.chordKey ? { chordKey: p.chordKey } : {}), ...(song.chordMode === 'numbers' ? { chordMode: 'numbers' as const } : {}) } : {}
}

/** The slides the operator can navigate and send live: scratch slides, or the open song's slides in order. */
export function computePlayable(mode: Mode, scratch: Slide[], song: SongFull | null, playlist: PlaylistFull | null = null, extra: Slide[] = []): Slide[] {
  if (mode === 'scratch') return scratch
  if (mode === 'bible' || mode === 'presentations') return extra // supplied by the Bible and presentation views
  if (mode === 'recent' || mode === 'media' || mode === 'themes' || mode === 'show' || mode === 'control') return []
  if (mode === 'playlists') {
    return playlist ? playlist.items.flatMap((i) => i.slides.map((s) => ({ id: s.id, ...(s.motion ? { motion: s.motion } : {}), text: s.text, background: s.background, format: s.format, media: s.media, elements: s.elements, action: s.action, ...(s.countdown ? { countdown: s.countdown } : {}), label: s.label, group: i.title, ...(s.advanceSec ? { advanceSec: s.advanceSec } : {}), ...(s.transition ? { transition: s.transition } : {}), ...(s.notes ? { notes: s.notes } : {}), ...(s.hotkey ? { hotkey: s.hotkey } : {}), ...(s.alt ? { alt: s.alt } : {}), ...(s.chords ? { chords: s.chords, ...(s.chordKey ? { chordKey: s.chordKey } : {}), ...(s.chordMode ? { chordMode: s.chordMode } : {}) } : {}) }))) : []
  }
  if (!song) return []
  return ops.flatten(song.sections).map((f) => ({
    id: f.slide.id, ...(f.slide.motion ? { motion: f.slide.motion } : {}), ...(f.slide.notes?.trim() ? { notes: f.slide.notes } : {}), text: stripChords(f.slide.body), ...(f.slide.alt?.trim() ? { alt: stripChords(f.slide.alt) } : {}), ...songChords(f.slide.body, song), background: f.slide.background ?? song.background, format: resolveFormat(song.format, f.slide.format),
    media: resolveMedia(f.slide.media, song.backgroundMedia), label: f.sectionLabel, group: song.title
  }))
}

export interface ReturnPoint { mode: 'playlists' | 'presentations'; slide: Slide; playlistId: number | null; presentationId: number | null; title: string }
/** The presentation that is open (set by the presentation store, which cannot be imported here). */
let openPresentationId: () => number | null = () => null
export const registerOpenPresentation = (f: () => number | null): void => { openPresentationId = f }
/** Whether a slide sent live from `mode` belongs to the service flow (a service or a presentation). */
export const isFlowMode = (mode: Mode): mode is ReturnPoint['mode'] => mode === 'playlists' || mode === 'presentations'

interface OperatorState {
  ready: boolean
  settings: Settings
  mode: Mode
  slides: Slide[] // scratch slides
  songs: SongSummary[]
  songQuery: string
  trash: boolean
  song: SongFull | null
  playlists: PlaylistSummary[]
  playlistTrash: boolean
  playlist: PlaylistFull | null
  extraSlides: Slide[]
  /** The last slide sent live from the service or a presentation, so the operator can come back to it after a detour. */
  returnTo: ReturnPoint | null
  /** Something outside that flow (a Bible verse, a song from the library, a quick slide…) is on screen now. */
  detour: boolean
  clearReturn: () => void
  setExtraSlides: (slides: Slide[]) => void
  selectedItemId: number | null
  info: string | null
  recent: RecentItem[]
  canUndo: boolean
  canRedo: boolean
  workTab: WorkTab
  selectedId: string | null
  live: LiveState
  displays: DisplayInfo[]
  audience: AudienceStatus
  stage: AudienceStatus
  output2: AudienceStatus // the second audience screen
  toggleOutput2: () => Promise<void>
  setOutput2Fullscreen: (on: boolean) => Promise<void>
  toggleStage: () => Promise<void>
  setStageFullscreen: (on: boolean) => Promise<void>
  saveStatus: SaveStatus
  notice: string | null
  dialog: Dialog
  init: () => Promise<void>
  setDialog: (d: Dialog) => void
  setNotice: (n: string | null) => void
  showInfo: (msg: string) => void
  undoSong: () => void
  redoSong: () => void
  applySlideFormatToSong: (slideId: string) => void
  loadRecent: () => Promise<void>
  openRecent: (r: RecentItem) => Promise<void>
  setMode: (m: Mode) => Promise<void>
  setWorkTab: (t: WorkTab) => void
  select: (id: string) => void
  // scratch slides
  addSlide: (text: string, background: string) => void
  updateSlide: (id: string, patch: Partial<Omit<Slide, 'id'>>) => void
  duplicateSlide: (id: string) => void
  removeSlide: (id: string) => void
  // songs
  loadSongs: () => Promise<void>
  setSongQuery: (q: string) => void
  setTrash: (t: boolean) => void
  openSong: (id: number) => Promise<void>
  createSong: (v: { title: string; author: string; lyrics: string; maxLines: number }) => Promise<void>
  duplicateSong: () => Promise<void>
  deleteSong: () => Promise<void>
  /** Moves songs to Deleted songs from the list (the open one too), and brings them back. */
  deleteSongsById: (ids: number[]) => Promise<void>
  restoreSongById: (id: number) => Promise<void>
  restoreSong: () => Promise<void>
  saveNow: () => Promise<void>
  editSong: (patch: Partial<SongMeta>) => void
  /** Rewrites the text of every slide in the open song (and optionally its details) as one undoable step: used by the chord settings to transpose or convert. */
  transformSongBodies: (fn: (body: string) => string, patch?: Partial<SongMeta>) => void
  applyLyrics: (text: string) => void
  editSlideText: (id: string, patch: Partial<Omit<SongSlide, 'id'>>) => void
  /** The same change on every slide of the open song, as one undoable step (Apply to all slides). */
  patchAllSongSlides: (patch: Partial<Omit<SongSlide, 'id' | 'body' | 'alt'>>) => void
  /** A new empty slide after `afterId` in its section, or (with `kind`) a new section at the end. Returns the new slide's id. */
  addSongSlide: (afterId: string | null, kind?: string) => string | null
  splitAt: (id: string, at: number) => void
  mergeNext: (id: string) => void
  moveSlide: (id: string, dir: 1 | -1) => void
  dupSlide: (id: string) => void
  delSlide: (id: string) => void
  patchSection: (id: string, patch: { label?: string; kind?: string }) => void
  moveSec: (id: string, dir: 1 | -1) => void
  delSec: (id: string) => void
  // playlists
  loadPlaylists: () => Promise<void>
  setPlaylistTrash: (t: boolean) => void
  openPlaylist: (id: number) => Promise<void>
  createPlaylist: (v: PlaylistMeta & { templateId: number | null }) => Promise<void>
  updatePlaylistMeta: (patch: Partial<PlaylistMeta>) => Promise<void>
  duplicatePlaylist: (o?: { name?: string; asTemplate?: boolean }) => Promise<void>
  deletePlaylist: () => Promise<void>
  /** Sidebar actions on any playlist in the list (not only the open one). */
  renamePlaylistById: (id: number, name: string) => Promise<void>
  duplicatePlaylistById: (id: number) => Promise<void>
  deletePlaylistById: (id: number) => Promise<void>
  setPlaylistGroup: (ids: number[], group: string) => Promise<void>
  reorderPlaylists: (ids: number[]) => Promise<void>
  setItemGroup: (itemIds: number[], group: string) => Promise<void>
  /** A drag in the service order: the new running order and each item's group, saved together. */
  arrangeItems: (order: number[], groups: Record<string, string>) => Promise<void>
  /** Groups service items and keeps the group together in the running order (the order is the order they are played). */
  groupItems: (itemIds: number[], group: string) => Promise<void>
  /** One background for several service items at once (songs, presentations, Scripture and text slides; media items are skipped). */
  setItemsBackground: (itemIds: number[], media: BackgroundMedia | null) => Promise<void>
  restorePlaylist: () => Promise<void>
  addSongItem: (songId: number) => Promise<void>
  addSlideItem: (v: { title: string; text: string; background: string; media?: BackgroundMedia | null }) => Promise<void>
  /** A countdown in the service: going live with it starts the countdown screen with this timing. `playlistId`: another service than the open one. */
  addCountdownItem: (cue: CountdownCue, playlistId?: number) => Promise<void>
  addPresentationItem: (presentationId: number) => Promise<void>
  /** Puts chosen slides of a presentation (positions) at the end of any playlist, open or not. */
  sendSlidesToPlaylist: (playlistId: number, presentationId: number, slides: number[]) => Promise<void>
  addBibleItem: (translation: string, reference: string, options: BibleOptions) => Promise<void>
  applySlideBackground: (slideId: string, scope: 'section' | 'song') => void
  addMediaItem: (assetId: number) => Promise<void>
  applyThemeToSong: (data: ThemeData) => void
  transposeSong: (semitones: number) => void // rewrites the chords and key of this song (the Undo button brings them back)
  convertSongChords: (mode: 'letters' | 'numbers') => void
  removeItem: (itemId: number) => Promise<void>
  moveItem: (itemId: number, toIndex: number) => Promise<void>
  patchItem: (itemId: number, patch: ItemPatch) => void
  /** Saves an item change at once and shows the result (Edit Content: a new passage, another file, a text slide). */
  updateItemNow: (itemId: number, patch: ItemPatch) => Promise<void>
  /** Reads the open service again (after its songs or presentations were changed elsewhere). */
  reloadPlaylist: () => Promise<void>
  selectItem: (itemId: number) => void
  stepItem: (dir: 1 | -1) => void
  editSongFromItem: (songId: number) => Promise<void>
  // live
  goLive: (cut?: boolean) => void
  goLiveSlide: (slide: Slide) => void
  /** Opens the audience screen when it is closed (used by anything that puts something on screen). */
  ensureAudience: () => void // put a given slide live (used by the phone remote)
  setAudienceFullscreen: (on: boolean) => Promise<void>
  step: (dir: 1 | -1) => void
  jump: (where: 'first' | 'last') => void
  cmd: (c: LiveCommand) => void
  setRehearsal: (on: boolean) => void // practise without the audience, stage or browser screens following
  saveSetting: (key: keyof Settings, value: unknown) => Promise<void>
  refreshDisplays: () => Promise<void>
  toggleAudience: () => Promise<void>
}

let scratchTimer: ReturnType<typeof setTimeout> | null = null
let songTimer: ReturnType<typeof setTimeout> | null = null
let queryTimer: ReturnType<typeof setTimeout> | null = null
let songDirty = false
let listSeq = 0
let itemTimer: ReturnType<typeof setTimeout> | null = null
let infoTimer: ReturnType<typeof setTimeout> | null = null
const pendingItems = new Map<number, ItemPatch>()
const history = new History<SongFull>()

export const useOperator = create<OperatorState>((set, get) => {
  const playable = () => computePlayable(get().mode, get().slides, get().song, get().playlist, get().extraSlides)

  const persistScratch = () => {
    set({ saveStatus: 'unsaved' })
    if (scratchTimer) clearTimeout(scratchTimer)
    scratchTimer = setTimeout(() => {
      set({ saveStatus: 'saving' })
      window.api.settings.set('scratchSlides', get().slides)
        .then(() => set({ saveStatus: 'saved' }))
        .catch(() => set({ saveStatus: 'error', notice: 'Could not save your slides. Check disk space and try again.' }))
    }, 400)
  }

  const send = (c: LiveCommand) => {
    window.api.live.dispatch(c).catch((e: Error) => set({ notice: `Live command failed: ${e.message}` }))
  }

  const flash = (info: string) => {
    set({ info: null }); set({ info }) // the same message twice is shown twice
    if (infoTimer) clearTimeout(infoTimer)
    infoTimer = setTimeout(() => set({ info: null }), 2500)
  }

  /** Records which service item was last sent live (progress marker only; never shows anything). */
  const markActive = (slideId: string) => {
    const p = get().playlist
    if (get().mode !== 'playlists' || !p) return
    const itemId = Number(slideId.split(':')[0])
    if (!Number.isInteger(itemId) || p.activeItemId === itemId) return
    set({ playlist: { ...p, activeItemId: itemId } })
    window.api.playlists.setActive(p.id, itemId).catch(() => undefined)
  }
  /** Runs the macro attached to a slide (set in Properties → Cue). A problem is shown as a notice; it never blocks the slide. */
  const runCue = (slide: Slide): void => {
    const macroId = get().settings.slideCues[cueKey(slide.id)]
    if (!macroId) return
    window.api.macros.run(macroId)
      .then((r) => { if (r.warnings.length > 0) set({ notice: r.warnings[0] }) })
      .catch((e: Error) => set({ notice: `This slide’s cue could not run: ${e.message}` }))
  }
  /** The library song a slide belongs to, its credit, and where the slide sits in it (for "first" / "last" credits). */
  const songContext = (slideId: string): { songId: number; credit: string; index: number; count: number } | null => {
    const st = get()
    if (st.mode === 'songs' && st.song) {
      const list = computePlayable('songs', [], st.song, null)
      const index = list.findIndex((x) => x.id === slideId)
      return index < 0 ? null : { songId: st.song.id, credit: songCredit(st.song), index, count: list.length }
    }
    if (st.mode === 'playlists' && st.playlist) {
      const item = st.playlist.items.find((i) => i.type === 'song' && i.refId !== null && i.slides.some((x) => x.id === slideId))
      if (!item || item.refId === null) return null
      return { songId: item.refId, credit: item.credit ?? '', index: item.slides.findIndex((x) => x.id === slideId), count: item.slides.length }
    }
    return null
  }
  /** Adds the song credit (copyright / CCLI) when Settings asks for it on this slide, and counts the song for the CCLI report. */
  const withCredit = (input: Slide): Slide => {
    // Second-language lines can be turned off for everyone at once (Settings → Playback & Themes).
    const slide = input.alt && !get().settings.secondLanguage.show ? (({ alt: _a, ...rest }) => rest)(input) : input
    const ctx = songContext(slide.id)
    if (!ctx) return slide
    const cc = get().settings.ccli
    // Counted once per song per day by the main process, and never while rehearsing.
    if (cc.recordUsage) window.api.usage.record(ctx.songId).catch(() => undefined)
    const footer = creditOnSlide(cc.creditMode, ctx.index, ctx.count) ? creditLine(ctx.credit, cc.licenseNumber) : ''
    return footer ? { ...slide, footer } : slide
  }
  /** Going live with the audience screen closed opens it, so what was sent is seen at once (not while rehearsing: that keeps the audience as it is). */
  const ensureAudience = () => {
    const s = get()
    if (s.audience.open || s.live.rehearsal) return
    void window.api.audience.open().then((a) => { set({ audience: a }); flash('Opened the audience screen') })
      .catch((e: Error) => set({ notice: `The audience screen could not open: ${e.message}` }))
  }
  let countdownFromItem = false
  const startCountdownCue = async (cue: CountdownCue): Promise<void> => {
    try {
      await get().saveSetting('countdown', applyCue(get().settings.countdown, cue))
      await window.api.overlay.command({ type: 'timerReset', id: COUNTDOWN_TIMER })
      await window.api.overlay.command({ type: 'timerStart', id: COUNTDOWN_TIMER })
      await window.api.overlay.command({ type: 'showProp', id: COUNTDOWN_PROP })
      countdownFromItem = true
    } catch (e) { set({ notice: `The countdown could not start: ${(e as Error).message}` }) }
  }
  /** Remembers where the service is (a flow slide), or notes a detour from it. */
  const trackFlow = (slide: Slide) => {
    const st = get()
    if (st.live.rehearsal) return
    if (isFlowMode(st.mode)) {
      const inList = playable().some((x) => x.id === slide.id)
      if (!inList) { if (st.returnTo) set({ detour: true }); return }
      set({
        returnTo: { mode: st.mode, slide, playlistId: st.mode === 'playlists' ? st.playlist?.id ?? null : null, presentationId: st.mode === 'presentations' ? openPresentationId() : null, title: slide.group || slide.label || 'the service' },
        detour: false
      })
    } else if (st.returnTo) set({ detour: true })
  }
  const sendSlide = (slide: Slide, cut = false) => {
    ensureAudience()
    trackFlow(slide)
    if (slide.countdown) {
      // A countdown item: the countdown screen gets this timing, starts and shows. The slide underneath does not change.
      void startCountdownCue(slide.countdown)
      markActive(slide.id)
      runCue(slide)
      return
    }
    // The next slide of the service takes away a countdown that a countdown item put up.
    if (countdownFromItem) {
      countdownFromItem = false
      window.api.overlay.command({ type: 'hideProp', id: COUNTDOWN_PROP }).catch(() => undefined)
    }
    if (slide.action) {
      // Video and audio items start playback; the slide on screen does not change.
      window.api.media.command({ type: 'load', asset: slide.action.asset, autoplay: get().settings.videoAutoplay })
        .catch((e: Error) => set({ notice: `Could not start the media: ${e.message}` }))
      markActive(slide.id)
      runCue(slide)
      return
    }
    const out = withCredit(slide)
    send(cut ? { type: 'goLive', slide: out, cut: true } : { type: 'goLive', slide: out })
    markActive(slide.id)
    runCue(slide)
  }

  /** Saves pending operator-note / text-slide edits. Called before anything that reloads the playlist. */
  const flushItems = async (): Promise<void> => {
    if (itemTimer) { clearTimeout(itemTimer); itemTimer = null }
    const p = get().playlist
    if (!p || pendingItems.size === 0) return
    const batch = [...pendingItems.entries()]
    pendingItems.clear()
    set({ saveStatus: 'saving' })
    try {
      let saved: PlaylistFull | null = null
      for (const [itemId, patch] of batch) saved = await window.api.playlists.updateItem(p.id, itemId, patch)
      if (pendingItems.size === 0) {
        set({ saveStatus: 'saved' })
        // A key change moves the band's chords: take the saved service so the stage gets them (notes and text are already shown).
        if (saved && batch.some(([, patch]) => patch.transpose !== undefined || patch.arrangement !== undefined || patch.hotkey !== undefined) && get().playlist?.id === saved.id) applyPlaylist(saved)
      }
    } catch (e) {
      for (const [itemId, patch] of batch) pendingItems.set(itemId, { ...patch, ...pendingItems.get(itemId) })
      set({ saveStatus: 'error', notice: `Could not save playlist changes: ${(e as Error).message}` })
    }
  }

  const applyPlaylist = (p: PlaylistFull) => {
    const pl = computePlayable('playlists', [], null, p)
    const sel = get().selectedId
    set({ playlist: p, selectedId: sel && pl.some((x) => x.id === sel) ? sel : pl[0]?.id ?? null })
  }
  const listCall = async (fn: (p: PlaylistFull) => Promise<PlaylistFull>): Promise<void> => {
    const p = get().playlist
    if (!p) { set({ notice: 'Open or create a playlist first.' }); return }
    await flushItems()
    try {
      applyPlaylist(await fn(p))
      void get().loadPlaylists()
    } catch (e) { set({ notice: (e as Error).message }) }
  }

  /** Writes the open song now. Edits made while a save is running trigger another save. */
  const flushSong = async (): Promise<void> => {
    if (songTimer) { clearTimeout(songTimer); songTimer = null }
    const song = get().song
    if (!song || !songDirty) return
    if (song.title.trim() === '') {
      set({ saveStatus: 'error', notice: 'Give this song a title so it can be saved.' })
      return
    }
    songDirty = false
    set({ saveStatus: 'saving' })
    const { id, createdAt: _c, updatedAt: _u, ...input } = song
    try {
      await window.api.songs.save(id, input)
      if (!songDirty) set({ saveStatus: 'saved' })
      void get().loadSongs()
    } catch (e) {
      songDirty = true
      set({ saveStatus: 'error', notice: `Could not save "${song.title}": ${(e as Error).message}` })
    }
  }

  const scheduleSongSave = () => {
    songDirty = true
    if (songTimer) clearTimeout(songTimer)
    songTimer = setTimeout(() => void flushSong(), 600)
  }

  /** Applies an edit to the open song. `key` groups rapid edits to one field into a single undo step. */
  const mutateSong = (fn: (s: SongFull) => SongFull, key: string | null = null) => {
    const cur = get().song
    if (!cur) return
    const next = fn(cur)
    if (next === cur) return
    history.record(cur, key)
    const pl = computePlayable('songs', [], next, null)
    const sel = get().selectedId
    set({
      song: next, saveStatus: 'unsaved', canUndo: history.canUndo, canRedo: history.canRedo,
      selectedId: sel && pl.some((p) => p.id === sel) ? sel : pl[0]?.id ?? null
    })
    scheduleSongSave()
  }

  const restoreSnapshot = (snap: SongFull | null) => {
    if (!snap) return
    const pl = computePlayable('songs', [], snap, null)
    const sel = get().selectedId
    set({
      song: snap, saveStatus: 'unsaved', canUndo: history.canUndo, canRedo: history.canRedo,
      selectedId: sel && pl.some((p) => p.id === sel) ? sel : pl[0]?.id ?? null
    })
    scheduleSongSave()
  }

  const adopt = (song: SongFull) => {
    const first = computePlayable('songs', [], song, null)[0]?.id ?? null
    history.clear()
    set({ song, selectedId: first, workTab: 'slides', mode: 'songs', canUndo: false, canRedo: false })
  }

  return {
    ready: false,
    settings: DEFAULT_SETTINGS,
    mode: 'songs',
    slides: [],
    songs: [],
    songQuery: '',
    trash: false,
    song: null,
    playlists: [],
    playlistTrash: false,
    playlist: null,
    returnTo: null,
    detour: false,
    clearReturn: () => set({ returnTo: null, detour: false }),
    extraSlides: [],
    setExtraSlides: (extraSlides) => set((s) => ({ extraSlides, selectedId: s.selectedId && extraSlides.some((x) => x.id === s.selectedId) ? s.selectedId : extraSlides[0]?.id ?? null })),
    selectedItemId: null,
    info: null,
    recent: [],
    canUndo: false,
    canRedo: false,
    workTab: 'slides',
    selectedId: null,
    live: initialLive,
    displays: [],
    audience: { open: false, mode: 'closed', displayLabel: null, warning: null },
    stage: { open: false, mode: 'closed', displayLabel: null, warning: null },
    toggleStage: async () => {
      try { set({ stage: get().stage.open ? await window.api.stage.close() : await window.api.stage.open() }) }
      catch (e) { set({ notice: (e as Error).message }) }
    },
    setStageFullscreen: async (on) => {
      try { set({ stage: await window.api.stage.setFullscreen(on) }) } catch (e) { set({ notice: (e as Error).message }) }
    },
    output2: { open: false, mode: 'closed', displayLabel: null, warning: null },
    toggleOutput2: async () => {
      try { set({ output2: get().output2.open ? await window.api.output2.close() : await window.api.output2.open() }) }
      catch (e) { set({ notice: (e as Error).message }) }
    },
    setOutput2Fullscreen: async (on) => {
      try { set({ output2: await window.api.output2.setFullscreen(on) }) } catch (e) { set({ notice: (e as Error).message }) }
    },
    saveStatus: 'saved',
    notice: null,
    dialog: null,

    init: async () => {
      const accept = (s: LiveState) => set((p) => (s.revision >= p.live.revision ? { live: s } : p))
      window.api.live.onState(accept)
      window.api.settings.onChanged((settings) => set({ settings }))
      window.api.audience.onStatus((audience) => set({ audience }))
      window.api.stage.onStatus((stage) => set({ stage }))
      window.api.output2.onStatus((output2) => set({ output2 }))
      window.api.displays.onEvent((e) => {
        void get().refreshDisplays()
        if (e.type === 'removed') set({ notice: 'A display was disconnected. Live output and your playlist are unchanged.' })
        if (e.type === 'added') flash('A display was connected.')
      })
      window.addEventListener('beforeunload', () => { void flushSong() })
      const [settings, live, displays, audience, stage, output2] = await Promise.all([
        window.api.settings.get(), window.api.live.get(), window.api.displays.list(), window.api.audience.status(), window.api.stage.status(), window.api.output2.status()
      ])
      set({ settings, slides: settings.scratchSlides, live, displays, audience, stage, output2, ready: true })
      await get().loadSongs()
    },

    setDialog: (dialog) => set({ dialog }),
    setNotice: (notice) => set({ notice }),
    showInfo: (msg) => flash(msg),
    undoSong: () => { const cur = get().song; if (cur) restoreSnapshot(history.undo(cur)) },
    redoSong: () => { const cur = get().song; if (cur) restoreSnapshot(history.redo(cur)) },
    setWorkTab: (workTab) => set({ workTab }),
    setMode: async (mode) => {
      await flushSong()
      await flushItems()
      set({ mode })
      if (mode === 'playlists') {
        // Songs may have been edited since the playlist was loaded, so reload it.
        const cur = get().playlist
        if (cur) {
          try {
            const fresh = await window.api.playlists.get(cur.id)
            if (fresh) applyPlaylist(fresh); else set({ playlist: null, selectedId: null })
          } catch { /* keep what we have */ }
        }
        await get().loadPlaylists()
      } else if (mode === 'recent') {
        await get().loadRecent()
      } else {
        set({ selectedId: playable()[0]?.id ?? null })
        if (mode === 'songs') await get().loadSongs()
      }
    },
    // Selecting only previews. It never touches the audience.
    select: (id) => set((s) => ({
      selectedId: id,
      selectedItemId: s.mode === 'playlists' ? Number(id.split(':')[0]) : s.selectedItemId
    })),

    // ----- scratch slides -----
    addSlide: (text, background) => {
      const slide: Slide = { id: uid(), text, background }
      set((s) => ({ slides: [...s.slides, slide], selectedId: slide.id }))
      persistScratch()
    },
    updateSlide: (id, patch) => {
      set((s) => ({ slides: s.slides.map((x) => (x.id === id ? { ...x, ...patch } : x)) }))
      persistScratch()
    },
    duplicateSlide: (id) => {
      const src = get().slides.find((x) => x.id === id)
      if (!src) return
      const copy = { ...src, id: uid() }
      set((s) => {
        const i = s.slides.findIndex((x) => x.id === id)
        return { slides: [...s.slides.slice(0, i + 1), copy, ...s.slides.slice(i + 1)], selectedId: copy.id }
      })
      persistScratch()
    },
    removeSlide: (id) => {
      set((s) => {
        const slides = s.slides.filter((x) => x.id !== id)
        return { slides, selectedId: s.selectedId === id ? slides[0]?.id ?? null : s.selectedId }
      })
      persistScratch() // removing a slide never changes what is already live
    },

    // ----- songs -----
    loadSongs: async () => {
      const seq = ++listSeq
      const { songQuery, trash } = get()
      try {
        const songs = await window.api.songs.list({ query: songQuery, trashed: trash })
        if (seq === listSeq) set({ songs })
      } catch (e) { set({ notice: `Could not load songs: ${(e as Error).message}` }) }
    },
    setSongQuery: (songQuery) => {
      set({ songQuery })
      if (queryTimer) clearTimeout(queryTimer)
      queryTimer = setTimeout(() => void get().loadSongs(), 120)
    },
    setTrash: (trash) => { set({ trash }); void get().loadSongs() },
    openSong: async (id) => {
      await flushSong()
      try {
        const song = await window.api.songs.get(id)
        if (!song) { set({ notice: 'That song no longer exists.' }); void get().loadSongs(); return }
        adopt(song)
        window.api.activity.record('song', id).catch(() => undefined)
      } catch (e) { set({ notice: `Could not open the song: ${(e as Error).message}` }) }
    },
    createSong: async ({ title, author, lyrics, maxLines }) => {
      await flushSong()
      const parsed = lyrics.trim() ? parseLyrics(lyrics, maxLines) : [{ kind: 'verse', label: 'Verse 1', slides: [''] }]
      let input: SongInput = {
        title: title.trim(), author: author.trim(), copyright: '', licenseInfo: '', ccliNumber: '', language: 'en', tags: '',
        background: DEFAULT_BG, backgroundMedia: null, format: { ...DEFAULT_FORMAT }, originalImport: lyrics.trim() ? lyrics : null, sections: buildSections(parsed, uid)
      }
      const themeId = get().settings.defaultThemeId
      if (themeId !== null) {
        try { const th = await window.api.themes.get(themeId); if (th) input = applyTheme(input, th.data) } catch { /* the default look is used */ }
      }
      const created = await window.api.songs.create(input)
      set({ trash: false, songQuery: '', dialog: null })
      adopt(created)
      await get().loadSongs()
    },
    duplicateSong: async () => {
      const id = get().song?.id
      if (!id) return
      await flushSong()
      try {
        adopt(await window.api.songs.duplicate(id))
        await get().loadSongs()
      } catch (e) { set({ notice: (e as Error).message }) }
    },
    deleteSong: async () => {
      const id = get().song?.id
      if (!id) return
      if (songTimer) { clearTimeout(songTimer); songTimer = null }
      songDirty = false
      try {
        await window.api.songs.remove(id)
        set({ song: null, selectedId: null, saveStatus: 'saved' }) // live output is unaffected
        await get().loadSongs()
      } catch (e) { set({ notice: (e as Error).message }) }
    },
    deleteSongsById: async (ids) => {
      const open = get().song?.id
      if (open !== undefined && ids.includes(open)) {
        if (songTimer) { clearTimeout(songTimer); songTimer = null }
        songDirty = false
      }
      let done = 0
      try { for (const id of ids) { await window.api.songs.remove(id); done++ } } catch (e) { set({ notice: (e as Error).message }) }
      if (open !== undefined && ids.includes(open)) set({ song: null, selectedId: null, saveStatus: 'saved' }) // live output is unaffected
      await get().loadSongs()
      if (done) flash(done === 1 ? 'Moved to Deleted songs' : `Moved ${done} songs to Deleted songs`)
    },
    restoreSongById: async (id) => {
      try {
        await window.api.songs.restore(id)
        if (get().song?.id === id) set({ song: null, selectedId: null })
        await get().loadSongs()
        flash('Song restored')
      } catch (e) { set({ notice: (e as Error).message }) }
    },
    restoreSong: async () => {
      const id = get().song?.id
      if (!id) return
      try {
        await window.api.songs.restore(id)
        set({ trash: false, song: null, selectedId: null })
        await get().loadSongs()
      } catch (e) { set({ notice: (e as Error).message }) }
    },
    saveNow: async () => { await flushSong(); await flushItems() },

    transformSongBodies: (fn, patch = {}) => mutateSong((s) => ({
      ...s, ...patch,
      sections: s.sections.map((sec) => ({ ...sec, slides: sec.slides.map((sl) => { const body = fn(sl.body); return body === sl.body ? sl : { ...sl, body } }) }))
    })),
    editSong: (patch) => mutateSong((s) => ({ ...s, ...patch }), `meta:${Object.keys(patch).join(',')}`),
    applyLyrics: (text) => {
      const maxLines = get().settings.songMaxLines
      const parsed = text.trim() ? parseLyrics(text, maxLines) : [{ kind: 'verse', label: 'Verse 1', slides: [''] }]
      mutateSong((s) => ({ ...s, sections: buildSections(parsed, uid) }))
    },
    editSlideText: (id, patch) => mutateSong((s) => ({ ...s, sections: ops.updateSlide(s.sections, id, patch) }), `slide:${id}:${Object.keys(patch).join(',')}`),
    applySlideFormatToSong: (slideId) => mutateSong((s) => {
      const slide = ops.flatten(s.sections).find((f) => f.slide.id === slideId)?.slide
      if (!slide) return s
      return { ...s, format: resolveFormat(s.format, slide.format), sections: s.sections.map((sec) => ({ ...sec, slides: sec.slides.map((x) => ({ ...x, format: null })) })) }
    }),
    splitAt: (id, at) => mutateSong((s) => ({ ...s, sections: ops.splitSlide(s.sections, id, at, uid) })),
    mergeNext: (id) => mutateSong((s) => ({ ...s, sections: ops.mergeWithNext(s.sections, id) })),
    moveSlide: (id, dir) => mutateSong((s) => ({ ...s, sections: ops.moveSlide(s.sections, id, dir) })),
    patchAllSongSlides: (patch) => mutateSong((s) => ({ ...s, sections: s.sections.map((sec) => ({ ...sec, slides: sec.slides.map((x) => ({ ...x, ...patch })) })) }), `all:${Object.keys(patch).join(',')}`),
    addSongSlide: (afterId, kind) => {
      const id = uid()
      mutateSong((s) => {
        const slide: SongSlide = { id, body: '', background: null, media: null, format: null }
        if (kind || !afterId) {
          const n = s.sections.filter((x) => x.kind === (kind ?? 'verse')).length + 1
          const k = kind ?? 'verse'
          const label = k === 'custom' ? 'Slide' : `${k[0].toUpperCase()}${k.slice(1)}${k === 'verse' || n > 1 ? ` ${n}` : ''}`
          return { ...s, sections: [...s.sections, { id: uid(), kind: k, label, slides: [slide] }] }
        }
        return { ...s, sections: s.sections.map((sec) => {
          const i = sec.slides.findIndex((x) => x.id === afterId)
          return i < 0 ? sec : { ...sec, slides: [...sec.slides.slice(0, i + 1), slide, ...sec.slides.slice(i + 1)] }
        }) }
      })
      return get().song ? id : null
    },
    dupSlide: (id) => {
      mutateSong((s) => ({ ...s, sections: ops.duplicateSlide(s.sections, id, uid) }))
    },
    delSlide: (id) => {
      const before = playable()
      const idx = before.findIndex((p) => p.id === id)
      mutateSong((s) => ({ ...s, sections: ops.deleteSlide(s.sections, id) }))
      const after = playable()
      if (get().selectedId === id || !after.some((p) => p.id === get().selectedId)) {
        set({ selectedId: after[Math.min(idx, after.length - 1)]?.id ?? null })
      }
    },
    patchSection: (id, patch) => mutateSong((s) => ({ ...s, sections: ops.updateSection(s.sections, id, patch) })),
    moveSec: (id, dir) => mutateSong((s) => ({ ...s, sections: ops.moveSection(s.sections, id, dir) })),
    delSec: (id) => mutateSong((s) => ({ ...s, sections: ops.deleteSection(s.sections, id) })),

    // ----- recently used -----
    loadRecent: async () => {
      try { set({ recent: await window.api.activity.list() }) } catch { /* list stays as is */ }
    },
    openRecent: async (r) => {
      if (r.type === 'song') { await get().setMode('songs'); await get().openSong(r.id) } else await get().openPlaylist(r.id)
    },

    // ----- playlists -----
    loadPlaylists: async () => {
      try { set({ playlists: await window.api.playlists.list(get().playlistTrash) }) }
      catch (e) { set({ notice: `Could not load playlists: ${(e as Error).message}` }) }
    },
    setPlaylistTrash: (playlistTrash) => { set({ playlistTrash }); void get().loadPlaylists() },
    openPlaylist: async (id) => {
      await flushItems()
      try {
        const p = await window.api.playlists.get(id)
        if (!p) { set({ notice: 'That playlist no longer exists.' }); void get().loadPlaylists(); return }
        const pl = computePlayable('playlists', [], null, p)
        const active = p.items.find((i) => i.id === p.activeItemId)
        set({ playlist: p, mode: 'playlists', selectedItemId: null, selectedId: active?.slides[0]?.id ?? pl[0]?.id ?? null })
        window.api.activity.record('playlist', id).catch(() => undefined)
      } catch (e) { set({ notice: `Could not open the playlist: ${(e as Error).message}` }) }
    },
    createPlaylist: async ({ templateId, ...meta }) => {
      await flushItems()
      let p: PlaylistFull
      if (templateId !== null) {
        const copy = await window.api.playlists.duplicate(templateId, { name: meta.name, asTemplate: false })
        p = await window.api.playlists.update(copy.id, { ...meta, isTemplate: false })
      } else p = await window.api.playlists.create(meta)
      const pl = computePlayable('playlists', [], null, p)
      set({ playlist: p, mode: 'playlists', dialog: null, playlistTrash: false, selectedItemId: null, selectedId: pl[0]?.id ?? null })
      await get().loadPlaylists()
    },
    updatePlaylistMeta: async (patch) => {
      const p = get().playlist
      if (!p) return
      try {
        applyPlaylist(await window.api.playlists.update(p.id, {
          name: p.name, eventName: p.eventName, serviceDate: p.serviceDate, isTemplate: p.isTemplate, ...patch
        }))
        void get().loadPlaylists()
      } catch (e) { set({ notice: (e as Error).message }) }
    },
    duplicatePlaylist: async (o) => {
      const p = get().playlist
      if (!p) return
      await flushItems()
      try {
        const copy = await window.api.playlists.duplicate(p.id, o)
        const pl = computePlayable('playlists', [], null, copy)
        set({ playlist: copy, selectedItemId: null, selectedId: pl[0]?.id ?? null })
        await get().loadPlaylists()
        flash(o?.asTemplate ? `Saved “${copy.name}” as a template` : `Created “${copy.name}”`)
      } catch (e) { set({ notice: (e as Error).message }) }
    },
    deletePlaylist: async () => {
      const p = get().playlist
      if (!p) return
      pendingItems.clear()
      try {
        await window.api.playlists.remove(p.id)
        set({ playlist: null, selectedId: null, selectedItemId: null }) // live output is unaffected
        await get().loadPlaylists()
      } catch (e) { set({ notice: (e as Error).message }) }
    },
    renamePlaylistById: async (id, name) => {
      const clean = name.trim()
      if (!clean) return
      try {
        const cur = await window.api.playlists.get(id)
        if (!cur || cur.name === clean) return
        const next = await window.api.playlists.update(id, { name: clean, eventName: cur.eventName, serviceDate: cur.serviceDate, isTemplate: cur.isTemplate })
        if (get().playlist?.id === id) set({ playlist: { ...get().playlist!, name: next.name } })
        await get().loadPlaylists()
      } catch (e) { set({ notice: (e as Error).message }) }
    },
    duplicatePlaylistById: async (id) => {
      await get().openPlaylist(id)
      await get().duplicatePlaylist()
    },
    deletePlaylistById: async (id) => {
      try {
        pendingItems.clear()
        await window.api.playlists.remove(id)
        if (get().playlist?.id === id) set({ playlist: null, selectedId: null, selectedItemId: null }) // live output is unaffected
        await get().loadPlaylists()
      } catch (e) { set({ notice: (e as Error).message }) }
    },
    setPlaylistGroup: async (ids, group) => {
      try { for (const id of ids) await window.api.playlists.setGroup(id, group); await get().loadPlaylists() }
      catch (e) { set({ notice: (e as Error).message }) }
    },
    reorderPlaylists: async (ids) => {
      try { await window.api.playlists.reorder(ids); await get().loadPlaylists() }
      catch (e) { set({ notice: (e as Error).message }) }
    },
    arrangeItems: async (order, groups) => {
      const p = get().playlist
      if (!p) return
      // Show the new order at once; the saved playlist replaces it a moment later (or the old one comes back on an error).
      const byId = new Map(p.items.map((i) => [i.id, i]))
      set({ playlist: { ...p, items: order.map((id) => byId.get(id)!).filter(Boolean).map((i) => ({ ...i, group: groups[String(i.id)] ?? i.group })) } })
      try {
        await flushItems()
        applyPlaylist(await window.api.playlists.arrange(p.id, order, groups))
        void get().loadPlaylists()
      } catch (e) {
        set({ playlist: p, notice: (e as Error).message }) // put back what is really saved
      }
    },
    setItemGroup: async (itemIds, group) => { await listCall((p) => window.api.playlists.setItemGroup(p.id, itemIds, group)) },
    setItemsBackground: async (itemIds, media) => {
      const p0 = get().playlist
      const ids = (p0?.items ?? []).filter((i) => itemIds.includes(i.id) && i.type !== 'media' && !i.missing).map((i) => i.id)
      if (!ids.length) { set({ notice: 'Pick songs, Scripture, presentations or text slides: a video or picture item has no background.' }); return }
      await listCall(async (p) => { let last = p; for (const id of ids) last = await window.api.playlists.updateItem(p.id, id, { background: media }); return last })
      if (!get().notice) flash(media ? `Background set on ${ids.length} item${ids.length === 1 ? '' : 's'}` : `Background removed from ${ids.length} item${ids.length === 1 ? '' : 's'}`)
    },
    groupItems: async (itemIds, group) => {
      await listCall((p) => window.api.playlists.setItemGroup(p.id, itemIds, group))
      if (!group) return
      // Move the other members up against the first one, in their current order.
      const order = get().playlist?.items.map((i) => i.id) ?? []
      const members = order.filter((id) => itemIds.includes(id))
      const first = order.indexOf(members[0])
      for (let k = 1; k < members.length; k++) {
        const at = (get().playlist?.items.map((i) => i.id) ?? []).indexOf(members[k])
        if (at !== first + k) await listCall((p) => window.api.playlists.moveItem(p.id, members[k], first + k))
      }
    },
    restorePlaylist: async () => {
      const p = get().playlist
      if (!p) return
      try {
        await window.api.playlists.restore(p.id)
        set({ playlistTrash: false })
        await get().loadPlaylists()
        flash(`Restored “${p.name}”`)
      } catch (e) { set({ notice: (e as Error).message }) }
    },
    addSongItem: async (songId) => {
      await flushSong()
      const name = get().playlist?.name
      await listCall((p) => window.api.playlists.addItem(p.id, { type: 'song', songId } as NewItem))
      if (name && !get().notice) flash(`Added to “${name}”`)
    },
    addCountdownItem: async (cue, playlistId) => {
      const item = { type: 'slide' as const, title: 'Countdown', text: cueText(cue, get().settings.countdown.caption), background: get().settings.countdown.bgColor, countdown: cue }
      if (playlistId !== undefined && playlistId !== get().playlist?.id) {
        try { await window.api.playlists.addItem(playlistId, item); void get().loadPlaylists(); flash('Countdown added to the service') }
        catch (e) { set({ notice: (e as Error).message }) }
        return
      }
      await listCall((p) => window.api.playlists.addItem(p.id, item))
      flash('Countdown added to the service')
    },
    addSlideItem: async (v) => { await listCall((p) => window.api.playlists.addItem(p.id, { type: 'slide', ...v })) },
    sendSlidesToPlaylist: async (playlistId, presentationId, slides) => {
      try {
        if (get().playlist?.id === playlistId) await flushItems()
        const p = await window.api.playlists.addItem(playlistId, { type: 'presentation', presentationId, slides })
        if (get().playlist?.id === playlistId) applyPlaylist(p)
        void get().loadPlaylists()
        flash(`${slides.length === 1 ? 'Slide' : `${slides.length} slides`} sent to “${p.name}”`)
      } catch (e) { set({ notice: `Could not add to the playlist: ${(e as Error).message}` }) }
    },
    addPresentationItem: async (presentationId) => {
      const name = get().playlist?.name
      await listCall((p) => window.api.playlists.addItem(p.id, { type: 'presentation', presentationId }))
      if (name && !get().notice) flash(`Added to “${name}”`)
    },
    addBibleItem: async (translation, reference, options) => {
      const name = get().playlist?.name
      await listCall((p) => window.api.playlists.addItem(p.id, { type: 'bible', translation, reference, options }))
      if (name && !get().notice) flash(`Added to “${name}”`)
    },
    applySlideBackground: (slideId, scope) => mutateSong((s) => ({ ...s, sections: ops.applyBackground(s.sections, slideId, scope) })),
    addMediaItem: async (assetId) => {
      const name = get().playlist?.name
      await listCall((p) => window.api.playlists.addItem(p.id, { type: 'media', assetId }))
      if (name && !get().notice) flash(`Added to “${name}”`)
    },
    transposeSong: (n) => mutateSong((s) => {
      if (!Number.isInteger(n) || n % 12 === 0) return s
      let flats = false
      let key = s.key ? transposeChord(s.key, n, false) : ''
      if (key && preferFlats(key)) { flats = true; key = transposeChord(s.key ?? '', n, true) }
      const bodies = (body: string) => transposeText(body, n, flats)
      return { ...s, key, sections: s.sections.map((sec) => ({ ...sec, slides: sec.slides.map((x) => ({ ...x, body: bodies(x.body) })) })) }
    }),
    convertSongChords: (mode) => mutateSong((s) => {
      if (!s.key) return s
      return { ...s, sections: s.sections.map((sec) => ({ ...sec, slides: sec.slides.map((x) => ({ ...x, body: convertText(x.body, mode, s.key ?? '') })) })) }
    }),
    applyThemeToSong: (data) => mutateSong((s) => ({ ...s, ...applyTheme(s, data), id: s.id, createdAt: s.createdAt, updatedAt: s.updatedAt })),
    removeItem: async (itemId) => {
      pendingItems.delete(itemId)
      await listCall((p) => window.api.playlists.removeItem(p.id, itemId))
      if (get().selectedItemId === itemId) set({ selectedItemId: null })
    },
    updateItemNow: async (itemId, patch) => { await listCall((p) => window.api.playlists.updateItem(p.id, itemId, patch)) },
    reloadPlaylist: async () => {
      const p = get().playlist
      if (!p) return
      try { const fresh = await window.api.playlists.get(p.id); if (fresh) applyPlaylist(fresh) } catch { /* keep what is shown */ }
    },
    moveItem: async (itemId, toIndex) => { await listCall((p) => window.api.playlists.moveItem(p.id, itemId, toIndex)) },
    patchItem: (itemId, patch) => {
      const p = get().playlist
      if (!p) return
      set({
        saveStatus: 'unsaved',
        playlist: {
          ...p,
          items: p.items.map((i) => {
            if (i.id !== itemId) return i
            let n = { ...i }
            if (patch.notes !== undefined) n.notes = patch.notes
            if (patch.plannedSec !== undefined) n.plannedSec = patch.plannedSec
            if (patch.hotkey !== undefined) n.hotkey = patch.hotkey
            if (patch.transpose !== undefined && i.type === 'song') n.transpose = patch.transpose // shown at once; the moved chords arrive with the save
            if (patch.slide && i.type === 'slide') {
              n = {
                ...n, title: patch.slide.title, custom: { ...patch.slide, media: patch.slide.media ?? null },
                slides: [{ id: i.slides[0]?.id ?? `${i.id}:s`, text: patch.slide.text, background: patch.slide.background, label: patch.slide.title, format: DEFAULT_FORMAT, media: patch.slide.media ?? null }]
              }
            }
            return n
          })
        }
      })
      pendingItems.set(itemId, { ...pendingItems.get(itemId), ...patch })
      if (itemTimer) clearTimeout(itemTimer)
      itemTimer = setTimeout(() => void flushItems(), 500)
    },
    selectItem: (itemId) => {
      const item = get().playlist?.items.find((i) => i.id === itemId)
      if (!item) return
      set({ selectedItemId: itemId, selectedId: item.slides[0]?.id ?? null }) // preview only
    },
    stepItem: (dir) => {
      const p = get().playlist
      if (!p || get().mode !== 'playlists') return
      const cur = selectedItemOf(p, get().selectedId, get().selectedItemId)
      let i = cur ? p.items.findIndex((x) => x.id === cur.id) : -1
      i = i < 0 ? (dir === 1 ? -1 : p.items.length) : i
      do { i += dir } while (i >= 0 && i < p.items.length && p.items[i].slides.length === 0) // skip empty/missing items
      if (i < 0 || i >= p.items.length) return
      const target = p.items[i]
      set({ selectedItemId: target.id, selectedId: target.slides[0].id })
      // Send the full slide (format, background media, boxes, chords), not just its words.
      const full = playable().find((x) => x.id === target.slides[0].id)
      if (get().live.current && full) sendSlide(full)
    },
    editSongFromItem: async (songId) => {
      await get().setMode('songs')
      await get().openSong(songId)
    },

    // ----- live -----
    goLive: (cut = false) => {
      const slide = playable().find((x) => x.id === get().selectedId)
      if (slide) sendSlide(slide, cut === true)
    },
    ensureAudience: () => ensureAudience(),
    goLiveSlide: (slide) => {
      sendSlide(slide)
      if (playable().some((x) => x.id === slide.id)) set({ selectedId: slide.id }) // keep Next/Back in step when the slide is in the open list
    },
    setAudienceFullscreen: async (on) => {
      try { set({ audience: await window.api.audience.setFullscreen(on) }) }
      catch (e) { set({ notice: (e as Error).message }) }
    },
    step: (dir) => {
      const pl = playable()
      if (!pl.length) return
      // A live slide with animations plays its next click first (or takes one back); only then does Next/Previous change slide.
      const live = get().live
      const cur = live.current
      if (cur && cur.id === get().selectedId && maxBuildStep(cur.elements) > 0) {
        if (dir === 1 && live.build < maxBuildStep(cur.elements)) { send({ type: 'build', delta: 1 }); return }
        if (dir === -1 && live.build > 0) { send({ type: 'build', delta: -1 }); return }
      }
      const i = pl.findIndex((x) => x.id === get().selectedId)
      const n = i < 0 ? 0 : Math.min(pl.length - 1, Math.max(0, i + dir))
      set({ selectedId: pl[n].id })
      // Live navigation: once something is on air, Next/Previous move the audience too.
      if (get().live.current) sendSlide(pl[n])
    },
    jump: (where) => {
      const pl = playable()
      if (!pl.length) return
      const slide = where === 'first' ? pl[0] : pl[pl.length - 1]
      set({ selectedId: slide.id })
      if (get().live.current) sendSlide(slide)
    },
    cmd: send,
    setRehearsal: (on) => {
      window.api.live.setRehearsal(on).catch((e: Error) => set({ notice: `Could not change rehearsal mode: ${e.message}` }))
    },

    saveSetting: async (key, value) => {
      try {
        await window.api.settings.set(key, value)
        // Changes made in Settings and the editors (countdown, stage, audience) say they were saved; one toast, however many changes.
        const d = get().dialog
        if (d === 'settings' || d === 'editCountdown' || d === 'editStage' || d === 'editAudience') flash(d === 'settings' ? 'Settings saved' : 'Changes saved')
      } catch (e) { set({ notice: (e as Error).message }) }
    },
    refreshDisplays: async () => set({ displays: await window.api.displays.list() }),
    toggleAudience: async () => {
      const a = get().audience
      set({ audience: a.open ? await window.api.audience.close() : await window.api.audience.open() })
    }
  }
})
