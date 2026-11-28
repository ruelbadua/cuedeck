import { useMemo, useRef, type ReactNode } from 'react'
import { useFit } from './useFit'
import { ChevronsLeft, ChevronsRight, Undo2, Eraser, EyeOff, ImageOff, Play, SkipBack, SkipForward, Snowflake, Type, Zap, ZoomIn, ZoomOut, Mic, MicOff } from 'lucide-react'
import { maxBuildStep, TRANSITIONS } from '@shared/animation'
import { MAX_ZOOM, zoomPercent, zoomStepFrom } from '@shared/liveReducer'
import { clearAllLive } from './liveActions'
import { computePlayable, useOperator } from './store'
import { useT } from './useT'
import { returnToFlow } from './navigation'

/** Lengths offered in the control bar, plus the current one when it was typed in Settings. */
const DURATIONS = [150, 250, 400, 600, 800, 1000, 1500, 2000, 3000]
const durationChoices = (current: number): number[] => (DURATIONS.includes(current) ? DURATIONS : [...DURATIONS, current].sort((a, b) => a - b))

/**
 * The control bar: one row, always. Previous and Next on the left, Go Live as the main action, then what is on the screen
 * (clear, freeze, zoom, transition), and Black screen on the right. When the row does not fit (measured, so it follows the window,
 * the interface size and the language), the buttons give up their names step by step, least used first; the name stays in the
 * tooltip and for screen readers, so nothing is hidden, nothing wraps and the bar never scrolls.
 */
export function ControlBar() {
  const t = useT()
  const bar = useRef<HTMLElement>(null)
  // 0 every name · 1 the screen tools as icons · 2 Previous and Next too · 3 Black too, tighter buttons
  const fit = useFit(bar, 3)
  const { live, goLive, step, stepItem, cmd, selectedId, mode, settings, saveSetting, slides, song, playlist, extraSlides, returnTo, detour } = useOperator()
  const playable = useMemo(() => computePlayable(mode, slides, song, playlist, extraSlides), [mode, slides, song, playlist, extraSlides])
  const liveIndex = live.current ? playable.findIndex((p) => p.id === live.current?.id) : -1
  const base = liveIndex >= 0 ? t('ctl.onAir', { n: liveIndex + 1, total: playable.length }) : live.current ? t('ctl.onAirOther') : t('ctl.nothingOnAir')
  const builds = maxBuildStep(live.current?.elements)
  const progress = builds > 0 ? `${base} · ${live.build}/${builds}` : base
  const anyOn = !!live.current || live.black || !!live.frozen
  const btn = (extra = '') => `flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-line bg-raised ${fit >= 3 ? 'px-2.5' : 'px-3'} py-2 text-sm text-ink transition-colors hover:border-muted disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-line ${extra}`
  const on = 'border-warn bg-warn/15 text-warn'
  const named = (text: string, level: number): ReactNode => (fit < level ? <span>{text}</span> : <span className="sr-only">{text}</span>)
  const label = (text: string): ReactNode => named(text, 1)
  const nothingLive = !live.current
  return (
    <footer ref={bar} className={`col-span-full flex min-w-0 items-center gap-2 border-t ${fit >= 3 ? 'overflow-x-auto' : ''} border-line bg-panel px-4" `} aria-label="Playback controls" data-tour="controls">
      <div className="flex shrink-0 items-center gap-1.5" role="group" aria-label="Navigation">
        <button className={btn()} onClick={() => step(-1)} title="Previous slide (Left arrow)"><SkipBack size={16} aria-hidden /> {named(t('ctl.previous'), 2)}</button>
        <button className={btn()} onClick={() => step(1)} title="Next slide (Space or Right arrow)"><SkipForward size={16} aria-hidden /> {named(t('ctl.next'), 2)}</button>
        {mode === 'playlists' && <button className={btn()} onClick={() => stepItem(-1)} title="Previous service item (Page Up)" aria-label={`${t('ctl.item')} −`}><ChevronsLeft size={16} aria-hidden /></button>}
        {mode === 'playlists' && <button className={btn()} onClick={() => stepItem(1)} title="Next service item (Page Down)" aria-label={`${t('ctl.item')} +`}><ChevronsRight size={16} aria-hidden /></button>}
      </div>
      <button disabled={!selectedId} onClick={() => goLive()} title="Go Live: show the selected slide on the audience screen (Enter)"
        className={`flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-xl bg-preview ${fit >= 2 ? 'px-4' : 'px-7'} py-2.5 text-[15px] font-bold tracking-wide text-onaccent shadow-card ring-2 ring-preview/30 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40 disabled:ring-0`}>
        <Play size={18} aria-hidden fill="currentColor" /> {t('ctl.goLive')}
      </button>
      <button disabled={!selectedId} onClick={() => goLive(true)} title="Go Live instantly, with no transition (Shift+Enter)" className={btn()}><Zap size={15} aria-hidden /> {label(t('ctl.cut'))}</button>
      {detour && returnTo && (
        <button onClick={() => void returnToFlow()} data-return-to-flow
          title={`Back to ${returnTo.title}: put “${(returnTo.slide.label || returnTo.slide.text || 'the slide').split('\n')[0].slice(0, 40)}” back on screen and carry on from there (R)`}
          className="flex max-w-[260px] shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border-2 border-warn bg-warn/15 px-3 py-2 text-sm font-semibold text-warn shadow-card transition hover:bg-warn/25 motion-safe:animate-[fadein_.25s_ease]">
          <Undo2 size={16} aria-hidden /> <span className="truncate">{fit >= 2 ? 'Back' : `Back to ${returnTo.title}`}</span>
        </button>
      )}
      <span className="mx-1 h-7 w-px shrink-0 bg-line" aria-hidden />
      <div className="flex shrink-0 items-center gap-1.5" role="group" aria-label="What is on the screen">
        <button className={btn()} disabled={!anyOn} onClick={clearAllLive} title="Clear all: blank the text, background and overlays on the audience screen (asks first when something is on air)"><Eraser size={16} aria-hidden /> {label(t('ctl.clearAll'))}</button>
        <button className={btn()} disabled={nothingLive} onClick={() => cmd({ type: 'clearBackground' })} title="Clear background (keeps the text)"><ImageOff size={16} aria-hidden /> {label(t('ctl.clearBackground'))}</button>
        <button className={btn()} disabled={nothingLive} onClick={() => cmd({ type: 'clearText' })} title="Clear text (keeps the background) (C)"><Type size={16} aria-hidden /> {label(t('ctl.clearText'))}</button>
        <button className={btn(live.frozen ? on : '')} onClick={() => cmd({ type: 'freeze' })} aria-pressed={!!live.frozen} title="Freeze: hold what the audience sees while you prepare the next slide (F)"><Snowflake size={16} aria-hidden /> {label(live.frozen ? t('ctl.unfreeze') : t('ctl.freeze'))}</button>
      </div>
      {live.current?.elements?.some((e) => e.kind === 'camera' && e.input?.audio) && (
        <button className={btn(settings.cameraAudioMuted ? '' : 'border-ok bg-ok/15 text-ok')} aria-pressed={!settings.cameraAudioMuted} onClick={() => void saveSetting('cameraAudioMuted', !settings.cameraAudioMuted)}
          title={settings.cameraAudioMuted ? 'Camera sound is off: click to let the audience hear the camera' : 'Camera sound is on: click to mute it'}>
          {settings.cameraAudioMuted ? <MicOff size={16} aria-hidden /> : <Mic size={16} aria-hidden />} {label('Camera sound')}
        </button>
      )}
      <div className="flex shrink-0 items-center gap-1" role="group" aria-label="Live zoom">
        <button className={btn()} disabled={nothingLive || live.zoom.scale <= 1} onClick={() => { const s = zoomStepFrom(live.zoom.scale, -1); cmd(s === 1 ? { type: 'zoom', scale: 1, x: 50, y: 50 } : { type: 'zoom', scale: s, x: live.zoom.x, y: live.zoom.y }) }} title={`${t('ctl.zoomOut')} (5% steps)`} aria-label={t('ctl.zoomOut')}><ZoomOut size={16} aria-hidden /></button>
        <span className={`w-12 shrink-0 text-center text-xs tabular-nums ${live.zoom.scale > 1 ? 'font-semibold text-warn' : 'text-muted'}`} aria-live="polite" data-zoom title="Live zoom (100% to 200%)">{zoomPercent(live.zoom.scale)}</span>
        <button className={btn(live.zoom.scale > 1 ? on : '')} disabled={nothingLive || live.zoom.scale >= MAX_ZOOM} onClick={() => cmd({ type: 'zoom', scale: zoomStepFrom(live.zoom.scale, 1), x: live.zoom.x, y: live.zoom.y })} title="Zoom into the live slide, 5% at a time up to 200%. Drag the live preview to choose the part that shows." aria-label={t('ctl.zoomIn')}><ZoomIn size={16} aria-hidden /></button>
        {live.zoom.scale > 1 && <button className={btn()} onClick={() => cmd({ type: 'zoom', scale: 1, x: 50, y: 50 })} title={t('ctl.resetZoom')}>{t('ctl.resetZoom')}</button>}
      </div>
      <label className="flex shrink-0 items-center gap-1.5 text-xs text-muted">{label(t('ctl.transition'))}
        <select aria-label={t('ctl.transition')} title="How the next slide arrives. A slide with its own transition keeps it." value={settings.transitionType} onChange={(e) => void saveSetting('transitionType', e.target.value)} className="rounded-lg border border-line bg-base px-2 py-2 text-sm text-ink">
          {TRANSITIONS.map((tr) => <option key={tr.type} value={tr.type}>{tr.short}</option>)}
        </select>
        {settings.transitionType !== 'cut' && (
          <select aria-label="Transition length" title={`How long the ${settings.transitionType} takes. Each transition remembers its own length.`} value={settings.transitionMs}
            onChange={(e) => void saveSetting('transitionMs', Number(e.target.value))} className="rounded-lg border border-line bg-base px-2 py-2 text-sm text-ink">
            {durationChoices(settings.transitionMs).map((ms) => <option key={ms} value={ms}>{(ms / 1000).toFixed(ms % 100 ? 2 : 1)} s</option>)}
          </select>
        )}
      </label>
      <span className={`ml-2 flex-1 truncate text-xs text-muted ${fit >= 2 ? 'min-w-0' : 'min-w-[60px]'}`} aria-live="polite" title={progress}>{progress}</span>
      <button onClick={() => cmd({ type: 'black' })} aria-pressed={live.black} title="Black screen: cover the audience screen at once. Press again to bring it back (B)"
        aria-label={live.black ? t('ctl.blackOn') : t('ctl.black')}
        className={`flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border-2 ${fit >= 3 ? 'px-3' : 'px-5'} py-2 text-sm font-bold transition-colors ${live.black ? 'border-live bg-live text-white' : 'border-live text-live hover:bg-live/15'}`}>
        <EyeOff size={16} aria-hidden /> {fit < 3 && (live.black ? t('ctl.blackOn') : t('ctl.black'))}
      </button>
    </footer>
  )
}
