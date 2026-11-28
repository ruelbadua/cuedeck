import { useEffect, useState, type CSSProperties } from 'react'
import { activeMessages, allTimers, clockText, COUNTDOWN_PROP, timerText } from '@shared/overlays'
import { CountdownView } from './CountdownView'
import type { MessageDef, OverlayState, PlaylistSlide, PropDef, Settings, TimerDef } from '@shared/types'
import { liveSlideOf } from '@shared/slideElements'
import { mediaUrl, SlideFrame } from './OutputView'

/** Current time in milliseconds, refreshed a few times a second so timers and clocks tick. */
export function useNow(intervalMs = 250): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(t)
  }, [intervalMs])
  return now
}

export { clockText, timerText } // kept here because the stage and prop views import them from this file

const rgba = (hex: string, percent: number): string => {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${percent / 100})`
}

/** A name and a title on a bar, sliding in from the left: for speakers, worship leaders, announcements. */
function LowerThird({ p, w, font }: { p: PropDef; w: number; font: number }) {
  const accent = p.accent ?? '#3aa6ff'
  return (
    <div style={{ position: 'absolute', left: `${p.x}%`, top: `${p.y}%`, width: `${p.w}%`, height: `${p.h}%`, opacity: p.opacity / 100, display: 'flex', alignItems: 'flex-end', animation: 'lt-in .5s cubic-bezier(.2,.8,.2,1) both' }}>
      <style>{'@keyframes lt-in{from{transform:translateX(-6%);opacity:0}to{transform:none;opacity:1}}'}</style>
      <div style={{ display: 'flex', maxWidth: w, background: 'rgba(8,12,22,0.86)', borderRadius: font * 0.18, overflow: 'hidden', boxShadow: '0 8px 30px rgba(0,0,0,.45)' }}>
        <div style={{ width: Math.max(4, font * 0.14), background: accent, flexShrink: 0 }} />
        <div style={{ padding: `${font * 0.28}px ${font * 0.6}px`, fontFamily: '"Segoe UI", system-ui, sans-serif', color: p.color }}>
          <div style={{ fontSize: font, fontWeight: 700, lineHeight: 1.15, whiteSpace: 'pre-wrap' }}>{p.text}</div>
          {p.text2 && <div style={{ fontSize: Math.round(font * 0.6), fontWeight: 500, lineHeight: 1.25, marginTop: font * 0.08, color: accent, letterSpacing: '0.02em' }}>{p.text2}</div>}
        </div>
      </div>
    </div>
  )
}

/** Teams and their scores side by side, with the period and a game clock (any timer) in the middle. */
function Scoreboard({ p, font, clock }: { p: PropDef; font: number; clock: string }) {
  const teams = p.teams ?? []
  const half = Math.ceil(teams.length / 2)
  const team = (t: NonNullable<PropDef['teams']>[number], i: number) => (
    <div key={i} style={{ display: 'flex', alignItems: 'center', gap: font * 0.35, padding: `0 ${font * 0.4}px` }}>
      <span style={{ width: font * 0.22, alignSelf: 'stretch', background: t.color, borderRadius: 3 }} />
      <span style={{ fontSize: Math.round(font * 0.62), fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap' }}>{t.name}</span>
      <span style={{ fontSize: font, fontWeight: 800, fontVariantNumeric: 'tabular-nums', minWidth: font * 1.1, textAlign: 'center' }}>{t.score}</span>
    </div>
  )
  return (
    <div style={{ position: 'absolute', left: `${p.x}%`, top: `${p.y}%`, width: `${p.w}%`, height: `${p.h}%`, opacity: p.opacity / 100, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ display: 'flex', alignItems: 'stretch', background: 'rgba(8,12,22,0.88)', color: p.color, fontFamily: '"Segoe UI", system-ui, sans-serif', borderRadius: font * 0.2, padding: `${font * 0.2}px ${font * 0.15}px`, boxShadow: '0 8px 30px rgba(0,0,0,.45)', borderTop: `${Math.max(2, font * 0.06)}px solid ${p.accent ?? '#3aa6ff'}` }}>
        {teams.slice(0, half).map(team)}
        {(clock || p.period) && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: `0 ${font * 0.45}px`, borderLeft: '1px solid rgba(255,255,255,.15)', borderRight: '1px solid rgba(255,255,255,.15)' }}>
            {clock && <span style={{ fontSize: Math.round(font * 0.7), fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{clock}</span>}
            {p.period && <span style={{ fontSize: Math.round(font * 0.42), fontWeight: 600, opacity: 0.8, textTransform: 'uppercase' }}>{p.period}</span>}
          </div>
        )}
        {teams.slice(half).map((t, i) => team(t, i + half))}
      </div>
    </div>
  )
}

function PropView({ p, overlay, timers, now, w, h }: { p: PropDef; overlay: OverlayState; timers: TimerDef[]; now: number; w: number; h: number }) {
  const box: CSSProperties = { position: 'absolute', left: `${p.x}%`, top: `${p.y}%`, width: `${p.w}%`, height: `${p.h}%`, opacity: p.opacity / 100, display: 'flex', alignItems: 'center', justifyContent: 'center' }
  if (p.kind === 'image') return <div style={box}>{p.assetId ? <img src={mediaUrl('asset', p.assetId)} alt="" draggable={false} style={{ width: '100%', height: '100%', objectFit: 'contain' }} /> : null}</div>
  const font = Math.round((h / 13) * (p.fontScale / 100))
  const timerOf = (id: string | null) => timers.find((t) => t.id === id)
  if (p.kind === 'lowerThird') return <LowerThird p={p} w={w} font={font} />
  if (p.kind === 'slideshow') return <div style={{ ...box, overflow: 'hidden' }}><SlideshowProp p={p} w={(w * p.w) / 100} h={(h * p.h) / 100} now={now} /></div>
  if (p.kind === 'scoreboard') return <Scoreboard p={p} font={font} clock={p.timerId ? timerText(timerOf(p.timerId), overlay, now) : ''} />
  const text = p.kind === 'text' ? p.text : p.kind === 'clock' ? clockText(now, !!p.seconds) : timerText(timerOf(p.timerId), overlay, now)
  return (
    <div style={box}>
      <div style={{ color: p.color, fontFamily: '"Segoe UI", system-ui, sans-serif', fontWeight: 700, fontSize: font, textAlign: 'center', whiteSpace: 'pre-wrap', textShadow: '0 3px 10px rgba(0,0,0,0.7)', maxWidth: w }}>{text}</div>
    </div>
  )
}

function MessageView({ m, index, w, h }: { m: MessageDef; index: number; w: number; h: number }) {
  const font = Math.round((h / 16) * (m.fontScale / 100))
  const pos: CSSProperties = m.position === 'top' ? { top: `${3 + index * 11}%` } : m.position === 'center' ? { top: `${42 + index * 11}%` } : { bottom: `${4 + index * 11}%` }
  const seconds = Math.max(8, Math.round(m.text.length * 0.22))
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, ...pos, background: rgba(m.background, m.opacity), padding: `${Math.round(font * 0.35)}px ${Math.round(w * 0.03)}px`, overflow: 'hidden' }}>
      <div style={{ color: m.color, fontFamily: '"Segoe UI", system-ui, sans-serif', fontWeight: 700, fontSize: font, textAlign: 'center', whiteSpace: m.scroll ? 'nowrap' : 'pre-wrap', ...(m.scroll ? { display: 'inline-block', animation: `ticker ${seconds}s linear infinite`, width: '100%' } : {}) }}>
        {m.text}
      </div>
    </div>
  )
}

/**
 * Props and messages drawn over the slide on the audience screen. Black covers them (the black overlay sits above this layer),
 * and changing slides never affects them.
 */
export function OverlayLayer({ overlay, settings, w, h, now, previewProps, still = true }: {
  overlay: OverlayState; settings: Pick<Settings, 'props' | 'timers' | 'countdown'>; w: number; h: number; now: number; previewProps?: string[]; still?: boolean
}) {
  const showing = previewProps ?? overlay.props
  const countdownOn = showing.includes(COUNTDOWN_PROP) && settings.countdown.showOn !== 'stage'
  const props = showing.map((id) => settings.props.find((p) => p.id === id)).filter((p): p is PropDef => !!p)
  const msgs = activeMessages(overlay, now).filter((m) => m.def.target !== 'stage')
  return (
    <div style={{ position: 'absolute', inset: 0, width: w, height: h, pointerEvents: 'none' }}>
      {countdownOn && <CountdownView cd={settings.countdown} overlay={overlay} now={now} w={w} h={h} still={still} />}
      {props.map((p) => <PropView key={p.id} p={p} overlay={overlay} timers={allTimers(settings)} now={now} w={w} h={h} />)}
      {msgs.map((m, i) => <MessageView key={m.key} m={m.def} index={i} w={w} h={h} />)}
    </div>
  )
}

/**
 * An announcement loop: the slides of a presentation, one after another for `interval` seconds each, round and round, on its own layer
 * (full screen or in a box), whatever the slides underneath are doing. Every screen shows the same slide at the same moment, because
 * the turn is worked out from the clock.
 */
function SlideshowProp({ p, w, h, now }: { p: PropDef; w: number; h: number; now: number }) {
  const [slides, setSlides] = useState<PlaylistSlide[] | null>(null)
  useEffect(() => {
    if (!p.presentationId) { setSlides([]); return }
    let gone = false
    void window.api.presentations.get(p.presentationId).then((pres) => { if (!gone) setSlides(pres ? pres.slides.map((s) => liveSlideOf(pres, s)) : []) }).catch(() => { if (!gone) setSlides([]) })
    return () => { gone = true }
  }, [p.presentationId])
  if (!slides || slides.length === 0) return null
  const sec = p.interval ?? 8
  const i = Math.floor(now / (sec * 1000)) % slides.length
  const s = slides[i]
  // The slide is drawn at the output's size and scaled into the box, so it looks the same as when it is shown full screen.
  const fw = 1920, fh = Math.round((1920 * h) / Math.max(1, w))
  return (
    <div key={`${s.id}-${i}`} style={{ position: 'absolute', inset: 0, animation: 'fadein .8s ease both' }}>
      <div style={{ transform: `scale(${w / fw})`, transformOrigin: 'top left', width: fw, height: fh }}>
        <SlideFrame text={s.text} background={s.background} format={s.format} media={s.media} elements={s.elements} w={fw} h={fh} still={false} motion />
      </div>
    </div>
  )
}
