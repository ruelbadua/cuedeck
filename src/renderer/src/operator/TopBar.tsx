import { useEffect, useMemo, useRef, useState } from 'react'
import { BookOpen, Check, Eye, FolderInput, HelpCircle, Image as ImageIcon, ListMusic, Loader2, Monitor, MonitorSmartphone, Music, Presentation, Redo2, Search, Settings as SettingsIcon, TriangleAlert, Undo2, Tv } from 'lucide-react'
import { sectionsOf } from '@shared/organize'
import type { MediaAsset, PresentationSummary, SongSummary } from '@shared/types'
import { formatReference, parseReference } from '@shared/bibleRef'
import { useBible } from './bibleStore'
import { useMedia } from './mediaStore'
import { useT } from './useT'
import { AudioWidget } from './AudioWidget'
import { NotesButton } from './StickyNotes'
import { PerfMeter } from './PerfMeter'
import { useUi } from './uiPrefs'
import { openMode, openPlaylistView } from './navigation'
import { rowOverflows, useFit } from './useFit'
import { usePresentations } from './presentationStore'
import { BrandIcon, BrandLockup } from '../components/Brand'
import { useOperator } from './store'

/** Saved, Saving or Unsaved changes, so the operator always knows whether leaving now would lose work. */
function SaveStatus({ compact = false }: { compact?: boolean }) {
  const t = useT()
  const status = useOperator((s) => s.saveStatus)
  const map = {
    saved: { text: t('top.saved'), cls: 'text-muted', icon: <Check size={13} aria-hidden /> },
    unsaved: { text: t('top.unsaved'), cls: 'text-warn', icon: <span className="h-2 w-2 rounded-full bg-warn" aria-hidden /> },
    saving: { text: t('top.saving'), cls: 'text-muted', icon: <Loader2 size={13} className="animate-spin" aria-hidden /> },
    error: { text: t('top.saveFailed'), cls: 'text-live', icon: <TriangleAlert size={13} aria-hidden /> }
  }[status]
  return <span className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap text-xs ${map.cls}`} role="status" aria-live="polite" title={map.text} aria-label={map.text}>{map.icon}{!compact && map.text}</span>
}

interface Hit { kind: 'song' | 'presentation' | 'playlist' | 'bible' | 'media'; id: number; title: string; detail: string; ref?: string }

/** One search box for songs, presentations, playlists, Bible references ("John 3:16") and media files. Pick a result with the mouse or Up, Down and Enter. */
function GlobalSearch({ compact = false }: { compact?: boolean }) {
  const t = useT()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [songs, setSongs] = useState<SongSummary[]>([])
  const [pres, setPres] = useState<PresentationSummary[]>([])
  const [media, setMedia] = useState<MediaAsset[]>([])
  const [active, setActive] = useState(0)
  const playlists = useOperator((s) => s.playlists)
  const box = useRef<HTMLDivElement>(null)
  const query = q.trim()
  useEffect(() => {
    if (!query) { setSongs([]); setPres([]); setMedia([]); return }
    let live = true
    const timer = setTimeout(() => {
      void window.api.songs.list({ query, trashed: false }).then((r) => { if (live) setSongs(r.slice(0, 6)) }).catch(() => undefined)
      void window.api.presentations.list({ query, templates: false, trashed: false }).then((r) => { if (live) setPres(r.slice(0, 6)) }).catch(() => undefined)
      void window.api.media.list({ query, type: null, category: null, trashed: false }).then((r) => { if (live) setMedia(r.slice(0, 4)) }).catch(() => undefined)
    }, 150)
    return () => { live = false; clearTimeout(timer) }
  }, [query])
  useEffect(() => {
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [])
  // A typed reference with a chapter ("John 3:16", "ps 23") offers the passage first.
  const bible = useMemo(() => {
    if (!/\d/.test(query)) return null
    const r = parseReference(query)
    return r.ok ? formatReference(r.ref) : null
  }, [query])
  const hits: Hit[] = useMemo(() => query ? [
    ...(bible ? [{ kind: 'bible' as const, id: 0, title: bible, detail: 'Open in Scripture', ref: query }] : []),
    ...songs.map((s): Hit => ({ kind: 'song', id: s.id, title: s.title, detail: s.author || 'Song' })),
    ...pres.map((p): Hit => ({ kind: 'presentation', id: p.id, title: p.title, detail: `${p.slideCount} slide${p.slideCount === 1 ? '' : 's'}` })),
    ...playlists.filter((p) => p.name.toLowerCase().includes(query.toLowerCase())).slice(0, 6).map((p): Hit => ({ kind: 'playlist', id: p.id, title: p.name, detail: p.serviceDate ?? 'Playlist' })),
    ...media.map((m): Hit => ({ kind: 'media', id: m.id, title: m.name, detail: `${m.type[0].toUpperCase()}${m.type.slice(1)}` }))
  ] : [], [query, songs, pres, playlists, media, bible])
  useEffect(() => setActive(0), [query])
  const choose = async (h: Hit) => {
    setOpen(false); setQ('')
    const s = useOperator.getState()
    if (h.kind === 'song') { await openMode('songs'); await s.openSong(h.id) }
    else if (h.kind === 'presentation') { await openMode('presentations'); await usePresentations.getState().open(h.id) }
    else if (h.kind === 'bible') {
      await openMode('bible')
      const r = parseReference(h.ref ?? h.title)
      if (!r.ok) return
      const g = r.ref.ranges[0]
      const verses = g.c1 === g.c2 && g.v2 < 999 ? Array.from({ length: g.v2 - g.v1 + 1 }, (_, i) => g.v1 + i) : g.v1 > 0 && g.v2 >= 999 ? [] : [g.v1]
      const B = useBible.getState()
      B.setView('browser')
      await B.openChapter(r.ref.book, g.c1, verses)
    }
    else if (h.kind === 'media') { useMedia.getState().setQuery(h.title); await openMode('media') }
    else await openPlaylistView(h.id)
  }
  const icon = { song: Music, presentation: Presentation, playlist: ListMusic, bible: BookOpen, media: ImageIcon }
  return (
    <div ref={box} className={`relative w-full shrink ${compact ? 'min-w-[84px] max-w-[160px]' : 'min-w-[130px] max-w-[260px]'}`}>
      <Search size={14} aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
      <input id="global-search" type="search" role="combobox" aria-expanded={open && hits.length > 0} aria-controls="global-search-results" aria-label={t('top.search')} placeholder={t('top.search')} value={q}
        onChange={(e) => { setQ(e.target.value); setOpen(true) }} onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') { setOpen(false); (e.target as HTMLElement).blur() }
          else if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(hits.length - 1, a + 1)) }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)) }
          else if (e.key === 'Enter' && hits[active]) { e.preventDefault(); void choose(hits[active]) }
        }}
        className="w-full rounded-lg border border-line bg-base py-1.5 pl-8 pr-2 text-xs text-ink placeholder:text-muted" />
      {open && query && (
        <ul id="global-search-results" role="listbox" className="absolute left-0 top-full z-30 mt-1 max-h-80 w-[360px] overflow-auto rounded-xl border border-line bg-panel p-1 shadow-pop">
          {hits.length === 0 && <li className="px-3 py-2 text-xs text-muted">Nothing matches “{query}”.</li>}
          {hits.map((h, i) => {
            const Icon = icon[h.kind]
            return (
              <li key={`${h.kind}${h.id}`} role="option" aria-selected={i === active}>
                <button onMouseEnter={() => setActive(i)} onClick={() => void choose(h)}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left ${i === active ? 'bg-raised' : ''}`}>
                  <Icon size={15} aria-hidden className="shrink-0 text-preview" />
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm text-ink">{h.title}</span><span className="block truncate text-[11px] text-muted">{h.detail}</span></span>
                  <span className="text-[10px] uppercase tracking-wide text-muted">{h.kind}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

/** Picks the service to work on. Services are listed by group, then templates. */
function PlaylistPicker({ compact = false }: { compact?: boolean }) {
  const t = useT()
  const { playlists, playlist, loadPlaylists } = useOperator()
  useEffect(() => { void loadPlaylists() }, [loadPlaylists])
  const services = sectionsOf(playlists.filter((p) => !p.isTemplate), (p) => p.group)
  const templates = playlists.filter((p) => p.isTemplate)
  return (
    <label className="flex shrink-0 items-center gap-1.5 text-xs text-muted" title={playlist ? `${t('top.playlist')}: ${playlist.name}` : t('top.playlist')}>
      <ListMusic size={14} aria-hidden className="shrink-0" />
      <select aria-label={t('top.playlist')} value={playlist?.id ?? ''} className={`${compact ? 'w-[120px]' : 'w-[170px]'} truncate rounded-lg border border-line bg-base px-2 py-1.5 text-xs text-ink`}
        onChange={(e) => { const id = Number(e.target.value); e.target.blur(); if (id) void openPlaylistView(id) }}>
        <option value="" disabled>{t('top.playlist')}</option>
        {services.map((s) => s.name === ''
          ? s.items.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)
          : <optgroup key={s.name} label={s.name}>{s.items.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>)}
        {templates.length > 0 && <optgroup label="Templates">{templates.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>}
      </select>
    </label>
  )
}

const chip = 'flex items-center gap-2 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-medium transition-colors'

function LiveBadge({ compact = false }: { compact?: boolean }) {
  const t = useT()
  const live = useOperator((s) => s.live)
  const onAir = !!live.current && (!live.textCleared || !live.bgCleared)
  let label = t('live.clear'), cls = 'border-line text-muted', pulse = false
  if (live.black) { label = t('live.black'); cls = 'border-live bg-live/15 text-live' }
  else if (live.testPattern) { label = t('live.test'); cls = 'border-warn bg-warn/15 text-warn' }
  else if (live.frozen) { label = t('live.frozen'); cls = 'border-warn bg-warn/15 text-warn' }
  else if (onAir) { label = t('live.live'); cls = 'border-live bg-live/15 text-live'; pulse = !live.rehearsal }
  return (
    <span className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border py-1 text-xs font-bold tracking-wide ${compact ? 'px-2' : 'px-3'} ${cls}`} role="status" title={label} aria-label={label}>
      <span className="relative flex h-2.5 w-2.5" aria-hidden>
        {pulse && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-live opacity-70" />}
        <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${pulse || live.black ? 'bg-live' : cls.includes('warn') ? 'bg-warn' : 'bg-muted'}`} />
      </span>
      {!compact && label}
    </span>
  )
}

/** The header overflows when it, or its shrinking left part (search and picker at their narrowest), no longer fits. */
const headerOverflows = (el: HTMLElement): boolean => {
  if (rowOverflows(el)) return true
  const left = el.querySelector<HTMLElement>('[data-fit="left"]')
  return !!left && rowOverflows(left)
}

/**
 * The top bar. When there is not room for every label, it steps down in order: church name and the Import / Export label go first,
 * then the screen buttons become icons, then Rehearsal, the music title and the save text, then the Live badge and the narrowest
 * search and picker. Every icon-only button keeps its tooltip and accessible name.
 */
export function TopBar() {
  const t = useT()
  const { settings, audience, toggleAudience, setDialog, mode, song, canUndo, canRedo, undoSong, redoSong, displays, setAudienceFullscreen, stage, toggleStage, setStageFullscreen, output2, toggleOutput2, setOutput2Fullscreen, live, setRehearsal } = useOperator()
  const hidden = useUi().hidden
  const perfMeter = useOperator((s) => s.settings.performance?.meter)
  const presUndo = usePresentations((s) => s.canUndo)
  const presRedo = usePresentations((s) => s.canRedo)
  const bar = useRef<HTMLElement>(null)
  const fit = useFit(bar, 4, headerOverflows, `${settings.churchName}|${settings.uiScale}|${settings.language}`)
  const editing = (mode === 'songs' && !!song) || mode === 'presentations'
  const undoOn = mode === 'presentations' ? presUndo : canUndo
  const redoOn = mode === 'presentations' ? presRedo : canRedo
  const icon = 'shrink-0 rounded-lg p-2 text-muted hover:bg-raised hover:text-ink disabled:opacity-40 disabled:hover:bg-transparent'
  const audienceText = !audience.open ? t('top.audienceOff') : audience.mode === 'fullscreen' ? t('top.audienceOn', { name: audience.displayLabel ?? '' }) : t('top.audienceWindow')
  const stageText = stage.open ? t('top.stageOn', { name: stage.mode === 'fullscreen' ? stage.displayLabel ?? '' : t('top.windowWord') }) : t('top.stageOff')
  const screenChip = fit >= 2 ? `${chip} px-2.5` : chip
  return (
    <header ref={bar} className="col-span-full flex min-w-0 items-center gap-3 border-b border-line bg-panel px-4">
      <div data-fit="left" className="flex min-w-0 flex-1 items-center gap-3">
        <div className="flex shrink-0 items-center gap-2.5">
          {/* The CueDeck logo (its words follow the light or dark theme); the church's name sits under it while there is room. */}
          <span className="flex flex-col justify-center gap-0.5 leading-tight" title={settings.churchName ? `CueDeck · ${settings.churchName}` : 'CueDeck'} data-brand>
            {fit >= 3 ? <BrandIcon size={26} /> : <BrandLockup height={fit === 0 && settings.churchName ? 20 : 26} />}
            {fit === 0 && settings.churchName && <span className="max-w-[160px] truncate pl-[1px] text-[11px] text-muted">{settings.churchName}</span>}
          </span>
        </div>
        <SaveStatus compact={fit >= 3} />
        <GlobalSearch compact={fit >= 4} />
        <PlaylistPicker compact={fit >= 4} />
      </div>
      <div className="flex shrink-0 items-center gap-2" role="group" aria-label="Screens">
        <button data-tour="audience" aria-pressed={audience.open} aria-label={t('mod.audience')} onClick={() => void toggleAudience()} title={`${audienceText}. Click to ${audience.open ? 'close' : 'open'} the audience screen.`}
          className={`${screenChip} ${audience.open ? 'border-ok bg-ok/15 text-ok' : 'border-line text-muted hover:border-muted hover:text-ink'}`}>
          <Monitor size={14} aria-hidden />{fit < 2 && <span>{t('mod.audience')}</span>}
        </button>
        {audience.open && displays.length > 1 && (
          <button onClick={() => void setAudienceFullscreen(audience.mode !== 'fullscreen')} title={audience.mode === 'fullscreen' ? t('top.exitFullscreen') : t('top.returnFullscreen')} className={icon} aria-label={audience.mode === 'fullscreen' ? t('top.exitFullscreen') : t('top.returnFullscreen')}><Tv size={15} /></button>
        )}
        <button aria-pressed={stage.open} aria-label={t('mod.stage')} onClick={() => void toggleStage()} title={`${stageText}. Click to ${stage.open ? 'close' : 'open'} the stage screen.`}
          className={`${screenChip} ${stage.open ? 'border-ok bg-ok/15 text-ok' : 'border-line text-muted hover:border-muted hover:text-ink'}`}>
          <Tv size={14} aria-hidden />{fit < 2 && <span>{t('mod.stage')}</span>}
        </button>
        {stage.open && displays.length > 1 && (
          <button onClick={() => void setStageFullscreen(stage.mode !== 'fullscreen')} title={stage.mode === 'fullscreen' ? t('top.stageExitFull') : t('top.stageFull')} className={icon} aria-label={stage.mode === 'fullscreen' ? t('top.stageExitFull') : t('top.stageFull')}><Monitor size={15} /></button>
        )}
        <button aria-pressed={output2.open} aria-label="Screen 2" onClick={() => void toggleOutput2()}
          title={output2.open ? `Second screen: ${output2.mode === 'fullscreen' ? output2.displayLabel ?? '' : 'in a window'}${output2.warning ? ` — ${output2.warning}` : ''}. Click to close it.` : 'Second screen (another projector, lobby or overflow room). Click to open it. Choose its display and look in Settings → Displays & Output.'}
          className={`${screenChip} ${output2.open ? (output2.warning ? 'border-warn bg-warn/15 text-warn' : 'border-ok bg-ok/15 text-ok') : 'border-line text-muted hover:border-muted hover:text-ink'}`}>
          <MonitorSmartphone size={14} aria-hidden />{fit < 2 && <span>Screen 2</span>}
        </button>
        {output2.open && displays.length > 1 && (
          <button onClick={() => void setOutput2Fullscreen(output2.mode !== 'fullscreen')} title={output2.mode === 'fullscreen' ? 'Take the second screen out of full screen' : 'Put the second screen back in full screen'} className={icon} aria-label={output2.mode === 'fullscreen' ? 'Second screen: leave full screen' : 'Second screen: full screen'}><Tv size={15} /></button>
        )}
        {perfMeter && <PerfMeter />}
        {!hidden.includes('notesButton') && <NotesButton compact={fit >= 2} />}
        {!hidden.includes('music') && <AudioWidget compact={fit >= 3} />}
        <button data-tour="rehearsal" aria-pressed={live.rehearsal} aria-label={live.rehearsal ? t('top.rehearsalOn') : t('top.rehearsal')} onClick={() => setRehearsal(!live.rehearsal)}
          title="Rehearsal: practise with slides, black and clear while the audience, stage and browser screens stay as they are"
          className={`${fit >= 3 ? `${chip} px-2.5` : chip} ${live.rehearsal ? 'border-warn bg-warn/20 text-warn' : 'border-line text-muted hover:border-muted hover:text-ink'}`}>
          <Eye size={14} aria-hidden />{fit < 3 && <span>{live.rehearsal ? t('top.rehearsalOn') : t('top.rehearsal')}</span>}
        </button>
      </div>
      <div className="flex shrink-0 items-center justify-end gap-1">
        <LiveBadge compact={fit >= 4} />
        <span className="mx-1 h-5 w-px bg-line" aria-hidden />
        <button aria-label={t('top.undo')} title={`${t('top.undo')} (Ctrl+Z)`} disabled={!editing || !undoOn} onClick={() => (mode === 'presentations' ? usePresentations.getState().undo() : undoSong())} className={icon}><Undo2 size={16} /></button>
        <button aria-label={t('top.redo')} title={`${t('top.redo')} (Ctrl+Shift+Z)`} disabled={!editing || !redoOn} onClick={() => (mode === 'presentations' ? usePresentations.getState().redo() : redoSong())} className={icon}><Redo2 size={16} /></button>
        <button aria-label={t('top.transfer')} title={t('top.transfer')} onClick={() => setDialog('transfer')} className={`${icon} flex items-center gap-1.5`}><FolderInput size={16} />{fit === 0 && <span className="whitespace-nowrap text-xs">Import / Export</span>}</button>
        <button aria-label={t('top.settings')} title={t('top.settings')} onClick={() => setDialog('settings')} className={icon}><SettingsIcon size={16} /></button>
        <button data-tour="help" aria-label={t('top.help')} title={t('top.help')} onClick={() => setDialog('help')} className={icon}><HelpCircle size={16} /></button>
      </div>
    </header>
  )
}
