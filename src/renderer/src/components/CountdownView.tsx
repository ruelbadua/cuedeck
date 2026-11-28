import { LiveInput } from './LiveInput'
import { useEffect, useState } from 'react'
import { countdownTimer, formatTimer, runtimeOf, timerValue } from '@shared/overlays'
import { fillBackground } from '@shared/design'
import type { CountdownScreen, OverlayState } from '@shared/types'
import { COUNTDOWN_CSS, inFinalSeconds, PER_SECOND, ringFraction, countdownBackground } from '@shared/countdownFx'
import { motionLoop } from '@shared/motionLoops'
import { mediaUrl, MotionLoopView } from './OutputView'

const ALERT = '#ff4d4f'
const fill = { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' } as const

/**
 * The countdown's picture or video. A picture is drawn as a picture and a video plays (muted, looping) on the screens; previews
 * show a still. Countdowns saved before the kind was recorded try the file as a picture first and play it as a video if it is one.
 */
function CountdownPicture({ id, kind, still }: { id: number; kind?: 'image' | 'video'; still: boolean }) {
  const [k, setK] = useState<'image' | 'video'>(kind ?? 'image')
  useEffect(() => { setK(kind ?? 'image') }, [id, kind])
  if (k === 'image') return <img src={mediaUrl('asset', id)} alt="" draggable={false} style={fill} onError={() => { if (!kind) setK('video') }} />
  if (still) return <img src={mediaUrl('thumb', id)} alt="" draggable={false} style={fill} />
  return <video src={mediaUrl('asset', id)} autoPlay muted loop playsInline style={fill} />
}

/** The countdown screen: a background, a caption and the big time. Used live (audience, stage) and in the Countdown window's preview. */
export function CountdownView({ cd, overlay, now, w, h, still = true, frozenMs }: {
  cd: CountdownScreen; overlay: OverlayState; now: number; w: number; h: number; still?: boolean
  /** Show this value instead of the running timer (the editor's preview of a stopped countdown). */
  frozenMs?: number
}) {
  const def = countdownTimer(cd)
  const v = timerValue(def, runtimeOf(overlay, def.id), now)
  const ms = frozenMs ?? v.ms
  const ended = cd.mode === 'duration' && cd.overrun === 'stop' && ms <= 0 && (frozenMs !== undefined ? false : runtimeOf(overlay, def.id).status !== 'stopped')
  const time = cd.mode === 'clock' ? new Date(now).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : formatTimer({ ...v, ms })
  const family = `"${cd.fontFamily}", "Segoe UI", system-ui, sans-serif`
  const anim = ended ? 'none' : cd.animation ?? 'none'
  const alert = !!cd.finalAlert && !ended && frozenMs === undefined && inFinalSeconds(cd.mode, ms)
  const color = alert ? ALERT : cd.color
  const shadow = cd.shadow ? '0 4px 18px rgba(0,0,0,0.65)' : 'none'
  const unit = h / 13
  const bg = cd.bgColor2 ? countdownBackground(cd) : fillBackground({ type: 'solid', color: cd.bgColor })
  const motion = cd.bgMotion && motionLoop(cd.bgMotion) ? cd.bgMotion : null
  const camera = cd.bgCamera ?? null
  const hasPicture = camera !== null || motion !== null || cd.bgAssetId !== null
  // Per-second effects replay on each new second: the key changes, so the element is drawn again and its animation restarts.
  const second = cd.mode === 'clock' || frozenMs !== undefined ? Math.floor(now / 1000) : Math.ceil(ms / 1000) // a stopped preview still shows the effect
  const cls = alert ? 'cd-alert' : anim !== 'none' && anim !== 'ring' ? `cd-${anim}` : ''
  const ring = anim === 'ring'
  const d = Math.min(h * 0.62, w * 0.5) * (cd.timeScale / 100) // the ring's diameter
  const timeSize = ring ? Math.round(d * (time.length > 5 ? 0.2 : 0.27)) : Math.round(unit * (ended ? 2.2 : 4.6) * (cd.timeScale / 100))
  const timeEl = (
    <div key={PER_SECOND.includes(anim) || alert ? second : undefined} className={cls}
      style={{ fontSize: timeSize, fontWeight: cd.bold ? 800 : 500, textShadow: shadow, lineHeight: 1, fontVariantNumeric: 'tabular-nums', color, display: 'inline-block' }}>
      {ended ? cd.endText : time}
    </div>
  )
  const stroke = Math.max(3, d * 0.028)
  const r = (d - stroke) / 2
  const circ = 2 * Math.PI * r
  const left = ringFraction(cd.mode, ms, cd.durationSec, now)
  return (
    <div className={cd.bgColor2 && cd.bgGradient?.animate && !hasPicture ? 'cd-grad' : undefined} style={{ position: 'absolute', inset: 0, width: w, height: h, background: bg, overflow: 'hidden', fontFamily: family, color: cd.color }}>
      <style>{COUNTDOWN_CSS}</style>
      {camera ? <div style={{ position: 'absolute', inset: 0 }}><LiveInput still={still} h={h} input={{ ...camera, audio: false }} /></div>
        : motion !== null ? <MotionLoopView id={motion} /> : cd.bgAssetId !== null && <CountdownPicture id={cd.bgAssetId} kind={cd.bgKind} still={still} />}
      {hasPicture && cd.bgDim > 0 && <div style={{ position: 'absolute', inset: 0, background: `rgba(0,0,0,${cd.bgDim / 100})` }} />}
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: unit * 0.4, textAlign: 'center', padding: '4%', boxSizing: 'border-box' }}>
        {cd.caption && !ended && <div style={{ fontSize: Math.round(unit * 0.9 * (cd.captionScale / 100)), fontWeight: cd.bold ? 700 : 400, textShadow: shadow, lineHeight: 1.15 }}>{cd.caption}</div>}
        {ring && !ended ? (
          <div style={{ position: 'relative', width: d, height: d, display: 'grid', placeItems: 'center', flexShrink: 0 }}>
            <svg width={d} height={d} viewBox={`0 0 ${d} ${d}`} style={{ position: 'absolute', inset: 0, transform: 'rotate(-90deg)', filter: cd.shadow ? 'drop-shadow(0 3px 10px rgba(0,0,0,.5))' : undefined }} aria-hidden>
              <circle cx={d / 2} cy={d / 2} r={r} fill="none" stroke={color} strokeOpacity={0.22} strokeWidth={stroke} />
              <circle className="cd-ring-arc" cx={d / 2} cy={d / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={circ} strokeDashoffset={circ * (1 - left)} />
            </svg>
            {timeEl}
          </div>
        ) : timeEl}
      </div>
    </div>
  )
}
