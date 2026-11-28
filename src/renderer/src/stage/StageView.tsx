import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { chordSheet, convertText, hasAnyChords } from '@shared/chords'
import { activeMessages, allTimers, formatTimer } from '@shared/overlays'
import { statusText } from '@shared/stage'
import { COUNTDOWN_PROP } from '@shared/overlays'
import { computeView } from '@shared/liveReducer'
import { frameCaption } from '@shared/stage'
import { SlideFrame } from '../components/OutputView'
import type { LiveState, MediaState, OverlayState, Settings, StageElement, StageFeed, StageLayout } from '@shared/types'
import { clockText, timerText } from '../components/OverlayLayer'
import { CountdownView } from '../components/CountdownView'

/** Text that shrinks until it fits its box, so long lyrics never overflow and short ones stay as large as the layout allows. */
function FitText({ text, maxPx, color, bold, align, boxKey, grow = false }: { text: string; maxPx: number; color: string; bold: boolean; align: StageElement['align']; boxKey: string; grow?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const overflows = (): boolean => el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1
    if (grow) {
      // Auto-fill: the largest size that still fits, found by halving the search range. Short text gets big, long text gets small.
      let lo = 10, hi = Math.max(40, Math.round(el.clientHeight))
      for (let i = 0; i < 14 && hi - lo > 1; i++) {
        const mid = Math.floor((lo + hi) / 2)
        el.style.fontSize = `${mid}px`
        if (overflows()) hi = mid; else lo = mid
      }
      el.style.fontSize = `${lo}px`
      return
    }
    let size = Math.max(10, Math.round(maxPx))
    el.style.fontSize = `${size}px`
    for (let i = 0; i < 40 && size > 10 && (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1); i++) {
      size = Math.max(10, Math.floor(size * 0.93))
      el.style.fontSize = `${size}px`
    }
  }, [text, maxPx, boxKey, grow])
  return (
    <div ref={ref} style={{ width: '100%', height: '100%', overflow: 'hidden', color, fontWeight: bold ? 700 : 400, textAlign: align, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', lineHeight: 1.15, display: 'flex', alignItems: 'center', justifyContent: align === 'left' ? 'flex-start' : align === 'right' ? 'flex-end' : 'center' }}>
      <span style={{ width: '100%' }}>{text}</span>
    </div>
  )
}

/**
 * The stage (confidence) display. Everything on it comes from the operator's layout: which items appear, where, how big.
 * It shows the live lyrics even when the audience text is cleared, plus what is next, timers, the clock and stage messages.
 */
export function StageView({ feed, layout, overlay, settings, now, width, height, media, live }: {
  feed: StageFeed; layout: StageLayout; overlay: OverlayState; settings: Pick<Settings, 'timers' | 'countdown'> & Partial<Pick<Settings, 'outputWidth' | 'outputHeight'>>; now: number; width: number; height: number; media?: Pick<MediaState, 'asset' | 'positionMs' | 'durationMs' | 'status'> | null
  /** What the audience sees, for "Live screen" boxes (the stage window has it; previews while editing a layout do not). */
  live?: LiveState | null
}) {
  const hc = layout.highContrast
  const base = height / 13
  const msgs = activeMessages(overlay, now).filter((m) => m.def.target !== 'audience')
  const status = statusText(feed)
  const render = (e: StageElement) => {
    const size = base * (e.fontScale / 100)
    const color = hc ? (e.kind === 'next' || e.kind === 'nextItem' || e.kind === 'notes' ? '#ffd400' : e.kind === 'status' ? '#ff4d4d' : '#ffffff') : e.color
    const bold = hc ? true : e.bold
    const boxKey = `${Math.round(width)}x${Math.round(height)}:${e.x},${e.y},${e.w},${e.h}`
    // Live zoom: the slide's words are magnified inside their own box, like the audience's slide.
    const zoomed = (node: ReactNode) => {
      const z = feed.zoom
      return z && z.scale > 1
        ? <div style={{ width: '100%', height: '100%', overflow: 'hidden' }}><div style={{ width: '100%', height: '100%', transform: `scale(${z.scale})`, transformOrigin: `${z.x}% ${z.y}%` }}>{node}</div></div>
        : node
    }
    const fit = (text: string) => <FitText text={text} maxPx={size} color={color} bold={bold} align={e.align} boxKey={boxKey} grow={!!layout.autoFill && e.kind !== 'timer' && e.kind !== 'clock' && e.kind !== 'videoTime'} />
    switch (e.kind) {
      case 'title': return fit(feed.title)
      case 'section': return fit(feed.section)
      case 'position': return fit(feed.position)
      case 'current': return zoomed(fit(feed.current))
      case 'status': return fit(status)
      case 'videoTime': {
        // How long the playing video or audio has left (counting down). Empty when nothing is playing.
        const left = media && media.asset && media.durationMs > 0 && media.status !== 'idle' ? Math.max(0, media.durationMs - media.positionMs) : null
        return fit(left === null ? '' : `${e.showLabel ? `${media?.asset?.title ?? 'Video'}  ` : ''}${formatTimer({ ms: left, done: left === 0, direction: 'down' })}`)
      }
      case 'clock': return fit(clockText(now))
      case 'timer': { const list = allTimers(settings); return fit(timerText(list.find((t) => t.id === e.timerId) ?? settings.timers[0] ?? list[0], overlay, now)) }
      case 'chords': {
        const raw = feed.chords && hasAnyChords(feed.chords) ? feed.chords : ''
        if (!raw) return zoomed(fit(feed.current))
        // The song may ask for Nashville numbers (it can only be shown that way when the key is known).
        const shown = feed.chordMode === 'numbers' && feed.key ? convertText(raw, 'numbers', feed.key) : raw
        const rows = chordSheet(shown).flatMap((r) => (r.chords ? [{ t: r.chords, chord: true }, { t: r.lyrics, chord: false }] : [{ t: r.lyrics, chord: false }]))
        const boxW = (width * e.w) / 100, boxH = (height * e.h) / 100
        const cols = Math.max(8, ...rows.map((r) => r.t.length))
        const px = Math.max(10, Math.min(size, boxH / (rows.length * 1.2), boxW / (cols * 0.62))) // fits the box, never bigger than asked
        return zoomed(
          <div style={{ width: '100%', height: '100%', overflow: 'hidden', fontFamily: 'ui-monospace, Menlo, Consolas, monospace', fontSize: px, lineHeight: 1.2, whiteSpace: 'pre', fontWeight: bold ? 700 : 500 }}>
            {rows.map((r, n) => <div key={n} style={{ color: r.chord ? (hc ? '#ffd400' : '#3aa6ff') : color, fontWeight: 700 }}>{r.t || ' '}</div>)}
          </div>
        )
      }
      case 'notes':
        return (
          <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column' }}>
            {e.showLabel && feed.notes && <div style={{ fontSize: Math.max(10, size * 0.45), color: hc ? '#ffd400' : '#7f8aa3', fontWeight: 700, letterSpacing: 1 }}>NOTES</div>}
            <div style={{ flex: 1, minHeight: 0 }}>{fit(feed.notes ?? '')}</div>
          </div>
        )
      case 'sermon':
        return (
          <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column' }}>
            {e.showLabel && feed.sermon && <div style={{ fontSize: Math.max(10, size * 0.45), color: hc ? '#ffd400' : '#7f8aa3', fontWeight: 700, letterSpacing: 1 }}>SERMON NOTES{feed.sermonPage ? ` · ${feed.sermonPage}` : ''}</div>}
            <div style={{ flex: 1, minHeight: 0 }}>{fit(feed.sermon ?? '')}</div>
          </div>
        )
      case 'nextItem': return fit(feed.nextItem ? `${e.showLabel ? 'NEXT UP: ' : ''}${feed.nextItem}` : '')
      case 'next':
        return (
          <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column' }}>
            {e.showLabel && feed.next && <div style={{ fontSize: Math.max(10, size * 0.45), color: hc ? '#ffd400' : '#7f8aa3', fontWeight: 700, letterSpacing: 1 }}>NEXT{feed.nextSection ? ` · ${feed.nextSection}` : ''}</div>}
            <div style={{ flex: 1, minHeight: 0 }}>{fit(feed.next)}</div>
          </div>
        )
      case 'livePreview': {
        const ow = settings.outputWidth ?? 1920, oh = settings.outputHeight ?? 1080
        if (!live) return <div style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center', color: '#5c6680', fontSize: Math.max(10, base * 0.35), background: '#0b0d12' }}>What the audience sees</div>
        const f = computeView(live)
        const bw = (width * e.w) / 100, bh = (height * e.h) / 100
        const sc = Math.min(bw / ow, bh / oh)
        return (
          <div style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center', overflow: 'hidden' }}>
            <div style={{ width: ow * sc, height: oh * sc, position: 'relative', overflow: 'hidden', background: '#000' }}>
              <div style={{ width: ow, height: oh, transform: `scale(${sc})`, transformOrigin: '0 0', position: 'absolute', left: 0, top: 0 }}>
                {!f.black && f.text !== undefined && <SlideFrame text={f.text} background={f.background} format={f.format} media={f.media ?? null} elements={f.elements} w={ow} h={oh} motion />}
              </div>
            </div>
          </div>
        )
      }
      case 'message': {
        if (msgs.length === 0) return null
        if (e.frame) {
          const t = msgs.map((m) => m.def.text).join('   ·   ')
          return <FitText text={t} maxPx={size} color={hc ? '#ffffff' : e.color} bold align="center" boxKey={boxKey} />
        }
        const text = msgs.map((m) => m.def.text).join('   ·   ')
        const first = msgs[0].def
        return (
          <div style={{ width: '100%', height: '100%', background: '#c2410c', display: 'flex', alignItems: 'center', overflow: 'hidden', padding: '0 2%' }}>
            <div style={{ width: '100%', ...(first.scroll ? { display: 'inline-block', whiteSpace: 'nowrap', animation: `ticker ${Math.max(8, Math.round(text.length * 0.22))}s linear infinite`, fontSize: size, fontWeight: 700, color: '#fff' } : {}) }}>
              {first.scroll ? text : <FitText text={text} maxPx={size} color="#ffffff" bold align="center" boxKey={boxKey} />}
            </div>
          </div>
        )
      }
    }
  }
  return (
    <div style={{ position: 'relative', width, height, background: hc ? '#000000' : layout.background, overflow: 'hidden', fontFamily: '"Segoe UI", system-ui, sans-serif' }}>
      {layout.elements.map((e) => {
        if (!e.frame) return <div key={e.id} style={{ position: 'absolute', left: `${e.x}%`, top: `${e.y}%`, width: `${e.w}%`, height: `${e.h}%` }}>{render(e)}</div>
        // A framed box: a rounded outline, and its caption set into the bottom edge (the background behind the caption cuts the line).
        const fc = hc ? '#ffffff' : e.frameColor ?? '#d8dce4'
        const cap = Math.max(9, Math.round(base * 0.32))
        return (
          <div key={e.id} style={{ position: 'absolute', left: `${e.x}%`, top: `${e.y}%`, width: `${e.w}%`, height: `${e.h}%` }}>
            <div style={{ position: 'absolute', inset: 0, border: `2px solid ${fc}`, borderRadius: Math.max(6, base * 0.18) }} />
            <div style={{ position: 'absolute', inset: 0, padding: `${Math.round(base * 0.18)}px ${Math.round(base * 0.3)}px ${Math.round(cap * 1.2)}px`, boxSizing: 'border-box', overflow: 'hidden' }}>{render(e)}</div>
            <div style={{ position: 'absolute', left: '50%', bottom: 0, transform: 'translate(-50%, 55%)', padding: '0 0.7em', background: hc ? '#000000' : layout.background, color: fc, fontSize: cap, fontWeight: 800, letterSpacing: '0.12em', whiteSpace: 'nowrap', lineHeight: 1 }}>{frameCaption(e)}</div>
          </div>
        )
      })}
      {overlay.props.includes(COUNTDOWN_PROP) && settings.countdown.showOn !== 'audience' && (
        <div style={{ position: 'absolute', inset: 0, zIndex: 5 }}><CountdownView cd={settings.countdown} overlay={overlay} now={now} w={width} h={height} /></div>
      )}
      {!feed.hasLive && <div style={{ position: 'absolute', left: 0, right: 0, bottom: '2%', textAlign: 'center', color: '#5c6680', fontSize: base * 0.5 }}>Nothing is live yet</div>}
    </div>
  )
}

/** Measures its parent and draws the stage view at that size (used by the stage window and by the setup preview). */
export function StageSurface(props: Omit<Parameters<typeof StageView>[0], 'width' | 'height'>) {
  const ref = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 640, h: 360 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth || 640, h: el.clientHeight || 360 }))
    ro.observe(el)
    setSize({ w: el.clientWidth || 640, h: el.clientHeight || 360 })
    return () => ro.disconnect()
  }, [])
  return <div ref={ref} style={{ width: '100%', height: '100%' }}><StageView {...props} width={size.w} height={size.h} /></div>
}
