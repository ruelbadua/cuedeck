import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import type { PagerPlace, PagerPos } from '@shared/uiPrefs'
import { updateUi, useUi } from './uiPrefs'
import { create } from 'zustand'
import { Captions, CaptionsOff, ChevronLeft, ChevronRight, EyeOff, GripHorizontal, Keyboard, PanelRightClose, PanelRightOpen, Radio, X } from 'lucide-react'
import { useRail } from './layoutStore'
import { computeView } from '@shared/liveReducer'
import type { MediaState, Slide } from '@shared/types'
import { mediaUrl, OutputView, SlideFrame, Stage } from '../components/OutputView'
import { OverlayLayer, useNow } from '../components/OverlayLayer'
import { clearAllLive } from './liveActions'
import { useMedia } from './mediaStore'
import { useOverlays } from './overlayStore'
import { computePlayable, useOperator } from './store'
import { useThemes } from './themeStore'
import { useT } from './useT'
import { WebControls } from './WebControls'
import { useCameraPlacement } from '../components/CameraLayer'
import { lyricsOf } from '@shared/browserOutput'

/** The slide the Preview monitor shows: the selected slide, or the theme being edited, or the picked media file. */
export function usePreviewSlide(): Slide | undefined {
  const { mode, slides, song, playlist, extraSlides, selectedId } = useOperator()
  const themeDraft = useThemes((s) => s.draft)
  const asset = useMedia((s) => s.assets.find((a) => a.id === s.selectedId))
  const playable = useMemo(() => computePlayable(mode, slides, song, playlist, extraSlides), [mode, slides, song, playlist, extraSlides])
  if (mode === 'themes' && themeDraft) {
    return { id: 'theme', text: 'Morning light, morning light\nYour kindness new at the break of day', background: themeDraft.data.background, format: themeDraft.data.format, media: themeDraft.data.media }
  }
  if (mode === 'media' && asset && asset.type !== 'audio') {
    return { id: 'asset', text: '', background: '#000000', media: { assetId: asset.id, kind: asset.type, dim: 0, fit: 'contain' } }
  }
  return playable.find((s) => s.id === selectedId)
}

/**
 * A muted video for the operator's previews. With `follow` (the audience screen is playing this file) it keeps in step with it: plays,
 * pauses, loops and jumps with it. Otherwise it simply loops silently. Never makes a sound: the sound is the audience screen's.
 */
/** Whether video previews play their sound on this computer (remembered). Off by default. */
export const usePreviewSound = create<{ on: boolean; set: (on: boolean) => void }>((set) => ({
  on: (() => { try { return localStorage.getItem('shepherd.previewSound') === '1' } catch { return false } })(),
  set: (on) => { try { localStorage.setItem('shepherd.previewSound', on ? '1' : '0') } catch { /* not remembered */ } set({ on }) }
}))

/** `sound`: let this preview be heard. Ignored while the audience screen plays the same file (its sound is already in the room). */
export function VideoPreview({ assetId, follow, fit = 'contain', className = '', sound = false }: { assetId: number; follow?: MediaState | null; fit?: 'contain' | 'cover'; className?: string; sound?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null)
  const following = !!follow && follow.asset?.id === assetId
  const audible = sound && !following
  useEffect(() => { if (ref.current) ref.current.muted = !audible }, [audible])
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (!following) { el.loop = true; void el.play().catch(() => undefined); return }
    el.loop = follow!.loop
    // Keep within half a second of the audience screen; nudging more often than that would make the preview stutter.
    const target = follow!.positionMs / 1000
    if (Number.isFinite(target) && Math.abs(el.currentTime - target) > 0.6) el.currentTime = target
    if (follow!.playing && follow!.status !== 'ended') void el.play().catch(() => undefined)
    else el.pause()
  }, [following, follow?.playing, follow?.positionMs, follow?.loop, follow?.status]) // eslint-disable-line react-hooks/exhaustive-deps
  return <video ref={ref} src={mediaUrl('asset', assetId)} poster={mediaUrl('thumb', assetId)} muted={!audible} playsInline autoPlay={!following} loop={!following} className={className}
    style={{ width: '100%', height: '100%', objectFit: fit, background: '#000', display: 'block' }} />
}

export function PreviewMonitor() {
  const settings = useOperator((s) => s.settings)
  const selected = usePreviewSlide()
  const playback = useMedia((s) => s.playback)
  const previewSound = usePreviewSound((s) => s.on)
  const { outputWidth: w, outputHeight: h } = settings
  const play = settings.livePreviews !== false
  const video = selected?.action?.asset.kind === 'video' ? selected.action.asset : null
  return (
    <div className="overflow-hidden rounded border-2 border-preview">
      <Stage w={w} h={h}>
        {video && play
          ? <div style={{ width: w, height: h }}><VideoPreview assetId={video.id} follow={playback} sound={previewSound} /></div>
          : <SlideFrame text={selected?.text ?? ''} background={selected?.background ?? '#000000'} format={selected?.format} media={selected?.media ?? null} elements={selected?.elements} w={w} h={h}
              alt={settings.secondLanguage.show ? selected?.alt : undefined} altStyle={settings.secondLanguage} play={play} />}
      </Stage>
    </div>
  )
}

/** What the audience sees now. While zoomed in, drag it to choose the part of the slide that shows (the audience, stage and phone follow). */
export function LiveMonitor() {
  const { live, settings } = useOperator()
  const overlay = useOverlays((s) => s.state)
  const playback = useMedia((s) => s.playback)
  const now = useNow(250)
  const { outputWidth: w, outputHeight: h } = settings
  // The camera as the projector shows it (keyed, in its corner…), unless the operator turned this off in the Camera tab.
  const camera = useCameraPlacement(settings.camera, settings.camera.preview !== false, w, h, lyricsOf(computeView(live)))
  // The operator window never decodes video: it shows the video's still frame and a label while the audience screen plays it.
  const videoOnAir = playback.asset?.kind === 'video' ? playback.asset : null
  const play = settings.livePreviews !== false
  const monitorVideo = videoOnAir && play ? (
    <div style={{ position: 'absolute', inset: 0 }}><VideoPreview assetId={videoOnAir.id} follow={playback} /></div>
  ) : videoOnAir ? (
    <div style={{ position: 'absolute', inset: 0, background: '#000', display: 'grid', placeItems: 'center' }}>
      <img src={mediaUrl('thumb', videoOnAir.id)} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
      <div style={{ position: 'absolute', left: 40, bottom: 32, color: '#fff', fontSize: 52, textShadow: '0 2px 8px #000' }}>Video on the audience screen: {videoOnAir.title}</div>
    </div>
  ) : undefined
  const drag = useRef<{ x: number; y: number; ox: number; oy: number; w: number; h: number; at: number } | null>(null)
  const panStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if (live.zoom.scale <= 1) return
    const r = e.currentTarget.getBoundingClientRect()
    drag.current = { x: e.clientX, y: e.clientY, ox: live.zoom.x, oy: live.zoom.y, w: r.width, h: r.height, at: 0 }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const panMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || Date.now() - d.at < 50) return
    d.at = Date.now()
    const k = live.zoom.scale - 1 // content follows the pointer: the focal point moves the other way
    const nx = Math.min(100, Math.max(0, d.ox - ((e.clientX - d.x) / d.w) * 100 / k))
    const ny = Math.min(100, Math.max(0, d.oy - ((e.clientY - d.y) / d.h) * 100 / k))
    void window.api.live.dispatch({ type: 'zoom', scale: live.zoom.scale, x: Math.round(nx), y: Math.round(ny) })
  }
  const panEnd = () => { drag.current = null }
  const onAir = !!live.current || live.black || !!live.frozen
  return (
    <div className={`overflow-hidden rounded border-2 ${live.rehearsal ? 'border-warn' : onAir ? 'border-live' : 'border-dashed border-line'} ${live.zoom.scale > 1 ? 'cursor-grab' : ''}`}
      onPointerDown={panStart} onPointerMove={panMove} onPointerUp={panEnd} onPointerCancel={panEnd} title={live.zoom.scale > 1 ? 'Drag to choose the part of the slide that shows' : undefined}>
      <Stage w={w} h={h}>
        <OutputView frame={computeView(live)} camera={camera} w={w} h={h} fadeMs={settings.transitionMs} mode={settings.transitionType} cut={live.cut} zoom={live.zoom} watermark={settings.watermark}
          creditScale={settings.ccli.creditScale} altStyle={settings.secondLanguage} still playMedia={play}
          foreground={<>{monitorVideo}<OverlayLayer overlay={overlay} settings={settings} w={w} h={h} now={now} /></>} />
      </Stage>
    </div>
  )
}

const ctl = (on = false) => `grid h-9 flex-1 place-items-center rounded-lg border ${on ? 'border-preview bg-preview text-onaccent' : 'border-line bg-raised text-ink hover:border-muted'} disabled:opacity-35`

/** Previous, Black, Hide the words, Next: the four things an operator reaches for under the live picture. */
export function LiveControls() {
  const { live, step, goLive, goLiveSlide, cmd } = useOperator()
  return (
    <div className="flex gap-2">
      <button aria-label="Previous slide" title="Previous slide (Left arrow)" className={ctl()} disabled={!live.current} onClick={() => step(-1)}><ChevronLeft size={20} /></button>
      <button aria-label="Black screen" aria-pressed={live.black} title="Hide everything: black screen (toggle)" className={ctl(live.black)} onClick={() => cmd({ type: 'black' })}><EyeOff size={18} /></button>
      <button aria-label={live.textCleared ? 'Show the words again' : 'Hide the words'} aria-pressed={live.textCleared} title={live.textCleared ? 'Show the words again' : 'Hide the words, keep the background'} className={ctl(live.textCleared)} disabled={!live.current}
        onClick={() => (live.textCleared && live.current ? goLiveSlide(live.current) : cmd({ type: 'clearText' }))}>{live.textCleared ? <CaptionsOff size={18} /> : <Captions size={18} />}</button>
      <button aria-label="Next slide" title="Next slide (Right arrow)" className={ctl()} onClick={() => (live.current ? step(1) : goLive())}><ChevronRight size={20} /></button>
    </div>
  )
}

/** Live on top (what matters most during a service), then Preview with its Go Live button. Sits at the top of the right column. */
/** The button that folds the right column away (the strip it leaves can bring it back). */
export function FoldRailButton() {
  const toggle = useRail((s) => s.toggle)
  return <button onClick={toggle} aria-label="Hide the right column" title="Hide the right column to give the slides more room" className="rounded-lg p-1 text-muted hover:bg-raised hover:text-ink"><PanelRightClose size={16} /></button>
}

/** The folded right column: the open button, and LIVE written down the strip (red with a dot while something is on air). */
export function FoldedRail() {
  const toggle = useRail((s) => s.toggle)
  const live = useOperator((s) => s.live)
  const onAir = !!live.current || live.black || !!live.frozen
  const label = live.rehearsal ? 'Rehearsal' : onAir ? 'Live' : 'Nothing live'
  return (
    <button onClick={toggle} aria-label={`Show the right column (${label})`} title="Show Live, Up next and the properties"
      className="group flex min-h-0 flex-col items-center gap-3 border-l border-line bg-panel py-2 text-muted hover:bg-raised/50 hover:text-ink">
      <span className="rounded-lg p-2 group-hover:bg-raised"><PanelRightOpen size={17} aria-hidden /></span>
      <span aria-hidden className={`h-2.5 w-2.5 rounded-full ${live.rehearsal ? 'bg-warn' : onAir ? 'animate-pulse bg-live' : 'bg-muted/40'}`} />
      <span className={`text-[12px] font-bold uppercase tracking-[0.14em] ${live.rehearsal ? 'text-warn' : onAir ? 'text-live' : ''}`} style={{ writingMode: 'vertical-rl' }}>{label}</span>
    </button>
  )
}

/** Live at the top of the right column: what the audience sees, End Live, and Previous / Black / Hide the words / Next. Up next follows it. */
export function MonitorDock() {
  const t = useT()
  const hiddenParts = useUi().hidden
  const { live } = useOperator()
  const onAir = !!live.current || live.black || !!live.frozen
  return (
    <section aria-label="Live" className="flex shrink-0 flex-col gap-2.5 border-b border-line p-3">
      <div className="flex items-center gap-2">
        <FoldRailButton />
        <span className={`flex items-center gap-1.5 text-xs font-bold tracking-wide ${live.rehearsal ? 'text-warn' : onAir ? 'text-live' : 'text-muted'}`}>
          <Radio size={13} aria-hidden /> {live.rehearsal ? t('pane.rehearsal') : onAir ? t('pane.live') : t('pane.nothing')}
        </span>
        <button disabled={!onAir} onClick={clearAllLive} title="Clear everything from the audience screen" className="ml-auto flex items-center gap-1 rounded-lg bg-live px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-30"><X size={14} aria-hidden /> End Live</button>
      </div>
      <LiveMonitor />
      <LiveControls />
      {!hiddenParts.includes('monitorTools') && <WebControls />}
    </section>
  )
}

/**
 * Under the slides: big Previous / Next buttons and "2 / 36" (the selected slide among every slide of the service, song or
 * presentation), plus the keyboard button for the shortcuts. Previous / Next behave like the arrow keys: once something is live,
 * they move the audience screen too.
 */
export function SlidePager({ area, place }: { area: RefObject<HTMLDivElement>; place: PagerPlace }) {
  const { mode, slides, song, playlist, extraSlides, selectedId, step, setDialog, live } = useOperator()
  const list = useMemo(() => computePlayable(mode, slides, song, playlist, extraSlides), [mode, slides, song, playlist, extraSlides])
  const saved = useUi().pager[place] ?? null
  const [drag, setDrag] = useState<PagerPos | null>(null)
  if (list.length === 0) return null
  const at = list.findIndex((s) => s.id === selectedId)
  // See-through: the bar never hides the slide or video under it; only the buttons catch the mouse.
  const big = 'pointer-events-auto grid h-11 w-16 place-items-center rounded-xl bg-preview/45 text-onaccent shadow-card backdrop-blur-sm transition-colors hover:bg-preview/90 disabled:opacity-25'
  const onAir = !!live.current && !live.rehearsal
  const pos = drag ?? saved
  // Drag the grip to put the pager anywhere over the slides; it stays there (for services, presentations and songs separately).
  const startDrag = (e: ReactPointerEvent<HTMLElement>) => {
    const box = area.current?.getBoundingClientRect()
    if (!box) return
    e.preventDefault()
    const el = e.currentTarget
    el.setPointerCapture(e.pointerId)
    const at = (x: number, y: number): PagerPos => ({ x: Math.min(92, Math.max(8, ((x - box.left) / box.width) * 100)), y: Math.min(94, Math.max(6, ((y - box.top) / box.height) * 100)) })
    let last = at(e.clientX, e.clientY)
    const move = (m: PointerEvent) => { last = at(m.clientX, m.clientY); setDrag(last) }
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); updateUi((u) => ({ ...u, pager: { ...u.pager, [place]: last } }), 0); setDrag(null) }
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up)
  }
  const reset = () => updateUi((u) => { const p = { ...u.pager }; delete p[place]; return { ...u, pager: p } }, 0)
  const nudge = (e: ReactKeyboardEvent) => {
    const d = { ArrowLeft: [-2, 0], ArrowRight: [2, 0], ArrowUp: [0, -2], ArrowDown: [0, 2] }[e.key]
    if (!d) return
    e.preventDefault()
    const p = pos ?? { x: 50, y: 92 }
    updateUi((u) => ({ ...u, pager: { ...u.pager, [place]: { x: Math.min(92, Math.max(8, p.x + d[0])), y: Math.min(94, Math.max(6, p.y + d[1])) } } }), 300)
  }
  const style: CSSProperties = pos ? { left: `${pos.x}%`, top: `${pos.y}%`, transform: 'translate(-50%, -50%)' } : { left: '50%', bottom: 10, transform: 'translateX(-50%)' }
  return (
    <div className={`pointer-events-none absolute z-10 flex items-center gap-6 ${drag ? '' : 'transition-[left,top] duration-200'}`} style={style} role="group" aria-label="Move through the slides">
      <button aria-label="Previous slide" title={onAir ? 'Previous slide (also on the audience screen)' : 'Previous slide'} disabled={at <= 0} onClick={() => step(-1)} className={big}><ChevronLeft size={26} strokeWidth={2.5} /></button>
      <div className="pointer-events-auto flex min-w-[88px] flex-col items-center rounded-xl bg-black/35 px-2 py-0.5 leading-tight text-white backdrop-blur-sm">
        <span onPointerDown={startDrag} onDoubleClick={reset} onKeyDown={nudge} tabIndex={0} role="button" aria-label="Move the pager (drag, or arrow keys; double-click to put it back)"
          title="Drag to move the pager anywhere over the slides. Double-click to put it back at the bottom." className="-mb-0.5 cursor-grab touch-none rounded px-2 text-white/60 hover:text-white active:cursor-grabbing"><GripHorizontal size={16} aria-hidden /></span>
        <span aria-live="polite" className="text-lg font-bold tabular-nums text-white" style={{ textShadow: '0 1px 3px rgb(0 0 0 / .7)' }}>{at < 0 ? '–' : at + 1} / {list.length}</span>
        <button aria-label="Keyboard shortcuts" title="Keyboard shortcuts" onClick={() => setDialog('shortcuts')} className="mt-0.5 rounded p-0.5 text-white/75 hover:text-white"><Keyboard size={18} /></button>
      </div>
      <button aria-label="Next slide" title={onAir ? 'Next slide (also on the audience screen)' : 'Next slide'} disabled={at >= list.length - 1} onClick={() => step(1)} className={big}><ChevronRight size={26} strokeWidth={2.5} /></button>
    </div>
  )
}
