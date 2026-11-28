import { SermonStrip } from './SermonNotes'
import { useSermon } from './sermonStore'
import { useAppMessages, ViewerChatBar } from './ViewerChatBar'
import { usePtzUsb } from '../lib/ptzUsb'
import { iconModeOf, styleVars, type Look } from '@shared/appearance'
import { SettingsDialog } from './SettingsDialog'
import { SlideDesigner } from './SlideDesigner'
import { CountdownEditor } from './CountdownEditor'
import { RemoteDesigner } from './RemoteDesigner'
import { SongStudio } from './SongStudio'
import { ConfirmHost } from './confirm'
import { BulkBackgroundHost } from './bulkBackground'
import { Toasts } from './Toasts'
import { StageEditor } from './StageEditor'
import { useAppearancePreview } from './appearancePreview'
import { Fragment, useEffect, useState, type ReactNode } from 'react'
import { PanelLeftOpen } from 'lucide-react'
import { PromptHost } from './prompt'
import { SidebarFoldContext, ResizeHandle } from './SidebarFold'
import { updateUi, useUi } from './uiPrefs'
import { SIDEBAR_MAX, SIDEBAR_MIN, sidebarWidthOf, type StripId } from '@shared/uiPrefs'
import { StickyNotes } from './StickyNotes'
import { useServiceClockTracking } from './ServiceTiming'
import { useScheduler } from './Scheduler'
import { usePerformanceEngine } from './PerfMeter'
import { migrateLegacyLayout, usePlaylistTab, useLayout, useRail } from './layoutStore'
import { ACTION_BY_ID, buildLookup, eventToCombo, resolveBindings, type ActionId } from '@shared/shortcuts'
import { useOperator, type Mode } from './store'
import { Workspace } from './Workspace'
import { computePlayable } from './store'
import { ShortcutsDialog } from './ShortcutsDialog'
import { ChordEditor } from './ChordEditor'
import { ImportSlidesDialog } from './ImportSlides'
import { AddCameraDialog } from './AddCameraDialog'
import { ChordSettings } from './ChordSettings'
import { HelpPanel } from './HelpPanel'
import { useT } from './useT'
import { isRtl, pickLanguage } from '@shared/i18n'
import { Tour, tourSeen } from './Tour'
import { MediaPickerDialog, MediaTransport } from './MediaViews'
import { BibleImportDialog, BibleSidebar } from './BibleViews'
import { NewPresentationDialog, PresentationSidebar } from './PresentationViews'
import { useBible } from './bibleStore'
import { OverlayBar } from './OverlayBar'
import { ChatBar } from './ChatBar'
import { useChat } from './chatStore'
import { useOverlays } from './overlayStore'
import { startStageFeedSync } from './stageFeedSync'
import { outlineSlide, startRemoteOutlineSync } from './remoteOutlineSync'
import { usePresentations } from './presentationStore'
import { ThemeList } from './ThemeViews'
import { useMedia } from './mediaStore'
import { useThemes } from './themeStore'
import { RightRail } from './RightRail'
import { TopBar } from './TopBar'
import { MusicMiniPlayer } from './AudioWidget'
import { ModuleBar } from './ModuleBar'
import { ControlBar } from './ControlBar'
import { WebContentDialog } from './AddContentBar'
import { clearAllLive } from './liveActions'
import { SongList } from './SongList'
import { NewSongDialog } from './SongEditor'
import { PlaylistSidebar } from './PlaylistList'
import { AudioPlayer } from './AudioPlayer'
import { MacroStrip } from './ControlViews'
import { CameraStrip } from './CameraViews'
import { useControl } from './controlStore'
import { RecentList } from './RecentList'
import { TransferDialog } from './TransferDialog'
import { useMidiControl } from './midiStore'
import { AudienceLayoutContext, ShowTransparencyContext } from '../components/OutputView'
import { DEFAULT_AUDIENCE_LAYOUT } from '@shared/audienceLayout'
import { SlideEditorDialog, useReturnAfterDesign } from './SlideEditor'
import { AudienceEditor } from './AudienceEditor'
import { CcliReportDialog, DiagnosticsDialog, RecoveryBanner, RunSheetDialog } from './ServiceTools'
import { returnToFlow } from './navigation'
import { AddCountdownDialog } from './CountdownItem'
import { UpdateNotice } from './UpdatesCard'
import { AddBibleDialog, AddPresentationDialog, AddSlideDialog, AddSongDialog, NewPlaylistDialog } from './PlaylistDialogs'

/** Workspaces that have a list on the left (songs, services, presentations...). The others use the whole width. */
/** Grid columns: left list (open, folded or none), the workspace, and the right column, which is wider when it holds the monitors. Written out in full so Tailwind generates them. */
/** The strips under the slides, in the order chosen in Settings > Screen layout. */
const STRIPS: Record<StripId, ReactNode> = { macros: <MacroStrip />, sermon: <SermonStrip />, camera: <CameraStrip />, overlays: <OverlayBar />, chat: <ChatBar />, viewerChat: <ViewerChatBar /> }

/** The usual width of the right column: wider when the Preview and Live monitors sit in it. */
const railDefault = (docked: boolean): number => (docked ? 380 : 320)
const SIDEBAR_MODES: Mode[] = ['songs', 'playlists', 'recent', 'themes', 'presentations'] // Scripture has its own book list

function isTyping(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)
}

/**
 * Item and slide hotkeys: a slide in the open list with that key goes live; otherwise a service item with that key goes live from its
 * first slide. True when a hotkey was used.
 */
function runHotkey(combo: string, s: ReturnType<typeof useOperator.getState>): boolean {
  const list = computePlayable(s.mode, s.slides, s.song, s.playlist, s.extraSlides)
  const slide = list.find((x) => x.hotkey === combo)
  if (slide) { s.goLiveSlide(slide); return true }
  const item = s.playlist?.items.find((i) => i.hotkey === combo && i.slides.length > 0)
  if (item && s.playlist) {
    const first = computePlayable('playlists', [], null, s.playlist).find((x) => x.id.startsWith(`${item.id}:`))
    if (first) { s.selectItem(item.id); s.goLiveSlide(first); return true }
  }
  return false
}

function runAction(id: ActionId, s: ReturnType<typeof useOperator.getState>): void {
  switch (id) {
    case 'next': return s.step(1)
    case 'previous': return s.step(-1)
    case 'returnToFlow': void returnToFlow(); return
    case 'goLive': return s.goLive()
    case 'goLiveCut': return s.goLive(true)
    case 'nextItem': return s.stepItem(1)
    case 'prevItem': return s.stepItem(-1)
    case 'first': return s.jump('first')
    case 'last': return s.jump('last')
    case 'hideOverlays': void useOverlays.getState().cmd({ type: 'hideAll' }); return
    case 'black': return s.cmd({ type: 'black' })
    case 'clearText': return s.cmd({ type: 'clearText' })
    case 'clearBackground': return s.cmd({ type: 'clearBackground' })
    case 'clearAll': { void clearAllLive(); return }
    case 'freeze': return s.cmd({ type: 'freeze' })
    case 'testPattern': return s.cmd({ type: 'testPattern' })
    case 'search': { const el = document.getElementById('global-search'); el?.focus(); (el as HTMLInputElement | null)?.select(); return }
    case 'save': void s.saveNow(); void usePresentations.getState().saveNow(); return
    case 'undo': if (s.mode === 'songs') s.undoSong(); else if (s.mode === 'presentations') usePresentations.getState().undo(); return
    case 'redo': if (s.mode === 'songs') s.redoSong(); else if (s.mode === 'presentations') usePresentations.getState().redo(); return
  }
}

/** Key handling uses the (possibly customized) bindings. Plain keys never fire while typing; only Ctrl combos marked for it do. */
function useShortcuts() {
  const overrides = useOperator((s) => s.settings.shortcuts)
  useEffect(() => {
    const lookup = buildLookup(resolveBindings(overrides))
    const onKey = (e: KeyboardEvent) => {
      const s = useOperator.getState()
      if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey && !s.dialog && !isTyping(e.target)) { e.preventDefault(); s.setDialog('help'); return }
      const combo = eventToCombo(e)
      if (!combo || s.dialog) return
      const id = lookup.get(combo)
      if (!id) { if (!isTyping(e.target) && runHotkey(combo, s)) e.preventDefault(); return }
      if (isTyping(e.target) && !(ACTION_BY_ID[id].whileTyping && combo.includes('Ctrl+'))) return
      e.preventDefault()
      runAction(id, s)
    }
    // A focused button would otherwise also "click" when Space is released.
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === ' ' && !useOperator.getState().dialog && !isTyping(e.target)) e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKeyUp)
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onKeyUp) }
  }, [overrides])
}

/** What the folded left column is called, and how many entries it holds, so it is clear what is folded away. */
function useSidebarTitle(): { title: string; count: number | null } {
  const { mode, playlist, playlists, songs, recent } = useOperator()
  const presCount = usePresentations((s) => s.list.length)
  const themeCount = useThemes((s) => s.themes.length)
  const tab = usePlaylistTab((s) => s.tab)
  switch (mode) {
    case 'playlists': {
      return playlist && tab === 'order' ? { title: 'Service order', count: playlist.items.length } : { title: 'Services', count: playlists.filter((p) => !p.isTemplate).length }
    }
    case 'songs': return { title: 'Songs', count: songs.length }
    case 'presentations': return { title: 'Presentations', count: presCount }
    case 'recent': return { title: 'Recently used', count: recent.length }
    case 'themes': return { title: 'Themes', count: themeCount }
    default: return { title: 'List', count: null }
  }
}

/** The folded left column: the open button, then the list's name written down the strip with its count. Click anywhere to unfold. */
function FoldedSidebar({ onOpen }: { onOpen: () => void }) {
  const { title, count } = useSidebarTitle()
  return (
    <button onClick={onOpen} aria-label={`Show the list: ${title}${count !== null ? ` (${count})` : ''}`} title={`Show ${title}`}
      className="strip-in group flex min-h-0 flex-col items-center gap-3 overflow-hidden border-r border-line bg-panel py-2 text-muted hover:bg-raised/50 hover:text-ink">
      <span className="rounded-lg p-2 group-hover:bg-raised"><PanelLeftOpen size={17} aria-hidden /></span>
      <span className="text-[12px] font-bold uppercase tracking-[0.14em]" style={{ writingMode: 'vertical-rl' }}>{title}</span>
      {count !== null && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-preview px-1 text-[11px] font-bold text-onaccent">{count}</span>}
    </button>
  )
}

function Sidebar() {
  const mode = useOperator((s) => s.mode)
  const collapsed = useLayout((s) => s.collapsed)
  const toggle = useLayout((s) => s.toggle)
  const width = sidebarWidthOf(useUi(), mode)
  // Folding: the column narrows while the list (kept at its width, so nothing re-wraps) slides and fades away; then the strip appears.
  const [leaving, setLeaving] = useState(false)
  const fold = () => { setLeaving(true); toggle(); setTimeout(() => setLeaving(false), 300) }
  if (collapsed && !leaving) return <FoldedSidebar onOpen={toggle} />
  return (
    <SidebarFoldContext.Provider value={fold}>
    <div className={`${leaving ? 'sidebar-out pointer-events-none' : 'sidebar-in'} relative flex min-h-0 flex-col overflow-hidden border-r border-line bg-panel`}>
      <ResizeHandle side="right" cssVar="--sidebar-w" width={width} min={SIDEBAR_MIN} max={SIDEBAR_MAX} label="Width of the list"
        onDone={(w) => updateUi((u) => ({ ...u, sidebarWidth: { ...u.sidebarWidth, [mode]: w } }), 0)}
        onReset={() => updateUi((u) => { const sw = { ...u.sidebarWidth }; delete sw[mode as keyof typeof sw]; return { ...u, sidebarWidth: sw } }, 0)} />
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden" style={{ minWidth: `var(--sidebar-w, ${width}px)` }}>
      {mode === 'songs' && <SongList />}
      {mode === 'playlists' && <PlaylistSidebar />}
      {mode === 'recent' && <RecentList />}
      {mode === 'themes' && <ThemeList />}
      {mode === 'presentations' && <PresentationSidebar />}
      {mode === 'bible' && <BibleSidebar />}
      </div>
    </div>
    </SidebarFoldContext.Provider>
  )
}

/**
 * Moves to the next slide by itself when the live slide has an auto-advance time. The wait starts when a different slide goes live,
 * restarts after Black or Freeze are released, and stops at the end of the list or when the slide is not in the open list.
 */
function useAutoAdvance(): void {
  const cur = useOperator((s) => s.live.current)
  const held = useOperator((s) => s.live.black || !!s.live.frozen || s.live.testPattern)
  const sec = cur?.advanceSec ?? 0
  useEffect(() => {
    if (!cur || !sec || held) return
    const t = setTimeout(() => {
      const s = useOperator.getState()
      if (s.live.current?.id !== cur.id || s.live.black || s.live.frozen) return
      const list = computePlayable(s.mode, s.slides, s.song, s.playlist, s.extraSlides)
      const i = list.findIndex((x) => x.id === cur.id)
      if (i >= 0 && i < list.length - 1) s.goLiveSlide(list[i + 1])
    }, sec * 1000)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur?.id, sec, held])
}

/** Applies the language, interface scale, window style and accent to the operator window only. A look being tried in Settings shows first. */
function useAppearance(): void {
  const language = useOperator((s) => s.settings.language)
  useEffect(() => {
    document.documentElement.lang = language
    document.documentElement.dir = isRtl(language) ? 'rtl' : 'ltr'
  }, [language])
  useEffect(() => {
    // A brand-new operator starts in the computer's own language when it is one of the 14.
    if (tourSeen()) return
    const pick = pickLanguage(navigator.languages ?? [navigator.language])
    const s = useOperator.getState()
    if (pick !== 'en' && s.settings.language === 'en') void s.saveSetting('language', pick)
  }, [])
  const scale = useOperator((s) => s.settings.uiScale)
  useEffect(() => {
    ;(document.documentElement.style as CSSStyleDeclaration & { zoom: string }).zoom = String((scale ?? 100) / 100)
  }, [scale])
  const saved = useOperator((s) => s.settings)
  const preview = useAppearancePreview()
  const look: Look = {
    appearance: preview.appearance ?? saved.appearance ?? 'graphite',
    accentTheme: (preview.accentTheme ?? saved.accentTheme ?? 'prism-slate') as Look['accentTheme'],
    accentColor: preview.accentColor ?? saved.accentColor ?? '#19c98a'
  }
  const icons = useUi().icons
  const key = `${look.appearance}|${look.accentTheme}|${look.accentColor}|${JSON.stringify(icons)}`
  useEffect(() => {
    const root = document.documentElement
    for (const [name, value] of Object.entries(styleVars(look))) root.style.setProperty(name, value)
    // Your own icon colours replace the theme's, kind by kind.
    if (icons.custom) for (const [hue, c] of Object.entries(icons.colors)) if (c) root.style.setProperty(`--ic-${hue}`, c)
    root.dataset.appearance = look.appearance
    root.dataset.scheme = String(styleVars(look)['color-scheme'] ?? 'dark') // light or dark: toasts and pop-ups pick their shadow from it
    root.dataset.icons = icons.mode === 'theme' ? iconModeOf(look) : icons.mode
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
}

export function Operator() {
  useAppearance()
  usePtzUsb()
  useAppMessages()
  useAutoAdvance()
  useEffect(() => {
    // A new operator gets the tour once. It is always available from Help.
    if (tourSeen()) return
    const t = setTimeout(() => { if (!useOperator.getState().dialog) useOperator.getState().setDialog('tour') }, 900)
    return () => clearTimeout(t)
  }, [])
  const { init, ready, dialog, audience, mode } = useOperator()
  const t = useT()
  const rehearsing = useOperator((s) => s.live.rehearsal)
  const setRehearsal = useOperator((s) => s.setRehearsal)
  useEffect(() => {
    void init()
    void useMedia.getState().init()
    void useThemes.getState().load()
    void useOverlays.getState().init()
    void useChat.getState().init()
    void useControl.getState().init()
    // Next/Back pressed on a phone. With nothing on air, Next puts the selected slide live (as a presenter would expect).
    const stopOutline = startRemoteOutlineSync()
    const stopRemote = window.api.macros.onRemote((c) => {
      const s = useOperator.getState()
      if (c.type === 'goto') { const slide = outlineSlide(c.slideId); if (slide) s.goLiveSlide(slide); return }
      if (c.type === 'sermon') { useSermon.getState().step(c.op === 'next' ? 1 : -1); return }
      if (c.type === 'next' && !s.live.current) s.goLive()
      else s.step(c.type === 'next' ? 1 : -1)
    })
    const stopFeed = startStageFeedSync()
    void usePresentations.getState().load()
    void useBible.getState().load()
    const flush = () => { void usePresentations.getState().saveNow() }
    window.addEventListener('beforeunload', flush)
    return () => { window.removeEventListener('beforeunload', flush); stopFeed(); stopRemote(); stopOutline() }
  }, [init])
  useEffect(() => { if (ready) migrateLegacyLayout() }, [ready])
  usePerformanceEngine()
  useServiceClockTracking()
  useScheduler()
  useShortcuts()
  useMidiControl()
  useReturnAfterDesign()
  const folded = useLayout((s) => s.collapsed)
  const railFolded = useRail((s) => s.collapsed)
  const audienceLayout = useOperator((s) => s.settings.audienceLayout ?? DEFAULT_AUDIENCE_LAYOUT)
  const docked = useOperator((s) => s.settings.monitorDock !== 'top' || s.mode === 'bible')
  const ui = useUi()
  // A width dragged a moment ago is held in a CSS variable until the saved value arrives; then the variable is dropped.
  useEffect(() => { const r = document.querySelector<HTMLElement>('[data-shell]'); r?.style.removeProperty('--sidebar-w'); r?.style.removeProperty('--rail-w') }, [ui.sidebarWidth, ui.railWidth, mode])
  if (!ready) return <div className="grid h-full place-items-center text-muted">Starting…</div>
  const hasSidebar = SIDEBAR_MODES.includes(mode)
  // Column widths: the list (folded, or the width you dragged it to), the slides, and the right column. They glide when they change.
  const left = hasSidebar ? (folded ? '44px' : `var(--sidebar-w, ${sidebarWidthOf(ui, mode)}px)`) : null
  const right = railFolded ? '44px' : `var(--rail-w, ${ui.railWidth ?? railDefault(docked)}px)`
  return (
    <ShowTransparencyContext.Provider value={true}>
    <AudienceLayoutContext.Provider value={audienceLayout}>
    <div data-shell className="app-shell grid h-full grid-rows-[52px_44px_auto_minmax(0,1fr)_auto_76px]" style={{ gridTemplateColumns: [left, 'minmax(0,1fr)', right].filter(Boolean).join(' ') }}>
      <TopBar />
      <ModuleBar />
      <div className="col-span-full">
        <RecoveryBanner />
        {audience.warning && (
          <div role="alert" className="flex items-center gap-3 border-b border-warn bg-warn/15 px-4 py-2 text-sm text-warn">
            <span>{audience.warning}</span>
          </div>
        )}
        {rehearsing && (
          <div role="status" className="flex items-center gap-3 border-b border-warn bg-warn/20 px-4 py-1.5 text-sm font-semibold text-warn">
            <span>{t('banner.rehearsal')}</span>
            <button className="ml-auto rounded border border-warn px-3 py-0.5 hover:bg-warn/20" onClick={() => setRehearsal(false)}>{t('banner.exit')}</button>
          </div>
        )}
      </div>
      {hasSidebar && <Sidebar />}
      <Workspace />
      <RightRail />
      <div className="col-span-full">{ui.strips.filter((s) => !ui.hidden.includes(s)).map((s) => <Fragment key={s}>{STRIPS[s]}</Fragment>)}<MediaTransport /></div>
      <AudioPlayer />
      <ControlBar />
      {dialog === 'settings' && <SettingsDialog />}
      {dialog === 'help' && <HelpPanel />}
      {dialog === 'tour' && <Tour />}
      {dialog === 'importSlides' && <ImportSlidesDialog />}
      {dialog === 'chordEditor' && <ChordEditor />}
      {dialog === 'chords' && <ChordSettings />}
      {dialog === 'shortcuts' && <ShortcutsDialog />}
      {dialog === 'newSong' && <NewSongDialog />}
      {dialog === 'newPlaylist' && <NewPlaylistDialog />}
      {dialog === 'addSong' && <AddSongDialog />}
      {dialog === 'addSlide' && <AddSlideDialog />}
      {dialog === 'addPresentation' && <AddPresentationDialog />}
      {dialog === 'addBible' && <AddBibleDialog />}
      {dialog === 'newPresentation' && <NewPresentationDialog />}
      {dialog === 'addWeb' && <WebContentDialog />}
      {dialog === 'addCountdown' && <AddCountdownDialog />}
      <UpdateNotice />
      {dialog === 'addCamera' && <AddCameraDialog />}
      {dialog === 'designSlide' && <SlideDesigner />}
      {dialog === 'editCountdown' && <CountdownEditor />}
      {dialog === 'editStage' && <StageEditor />}
      {dialog === 'editAudience' && <AudienceEditor />}
      {dialog === 'remoteDesign' && <RemoteDesigner />}
      {dialog === 'songStudio' && <SongStudio />}
      <BibleImportDialog />
      {dialog === 'transfer' && <TransferDialog />}
      <SlideEditorDialog />
      {dialog === 'ccliReport' && <CcliReportDialog />}
      {dialog === 'runSheet' && <RunSheetDialog />}
      {dialog === 'diagnostics' && <DiagnosticsDialog />}
      <MediaPickerDialog />
      <PromptHost />
      <BulkBackgroundHost />
      <ConfirmHost />
      <StickyNotes />
      <MusicMiniPlayer />
      <Toasts />
    </div>
    </AudienceLayoutContext.Provider>
    </ShowTransparencyContext.Provider>
  )
}
