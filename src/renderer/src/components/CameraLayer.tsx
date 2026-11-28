import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { cameraRects, sceneUsesCamera, type CameraRects, type CameraSettings, type Rect } from '@shared/camera'
import { chromaUniforms, DEFAULT_CHROMA, startChromaKey, type ChromaKey } from '@shared/chromaKey'
import type { CameraPlacement } from './OutputView'
import { openCamera } from '../lib/camera'

/**
 * The live camera as a picture. It is opened only while `enabled` (so the camera's light is off the rest of the time),
 * is looked for again every few seconds if it fails or is unplugged, and is released when no longer needed.
 */
export function useCameraStream(cam: Pick<CameraSettings, 'deviceId' | 'deviceLabel' | 'width' | 'height' | 'fps'>, enabled: boolean): { stream: MediaStream | null; error: string | null } {
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!enabled) { setStream(null); setError(null); return }
    let cancelled = false
    let opened: MediaStream | null = null
    let retry: ReturnType<typeof setTimeout> | null = null
    const later = (): void => { retry = setTimeout(() => { if (!cancelled) setAttempt((n) => n + 1) }, 5000) }
    openCamera(cam).then((s) => {
      if (cancelled) { s.getTracks().forEach((t) => t.stop()); return }
      opened = s
      setStream(s); setError(null)
      s.getVideoTracks()[0].onended = () => { if (cancelled) return; setStream(null); setError('The camera was disconnected. Looking for it again…'); later() }
    }).catch((e: Error) => { if (cancelled) return; setStream(null); setError(e.message); later() })
    const onChange = (): void => { if (!cancelled) setAttempt((n) => n + 1) } // a camera was plugged in or out
    navigator.mediaDevices?.addEventListener?.('devicechange', onChange)
    return () => {
      cancelled = true
      if (retry) clearTimeout(retry)
      navigator.mediaDevices?.removeEventListener?.('devicechange', onChange)
      opened?.getTracks().forEach((t) => { t.onended = null; t.stop() })
    }
  }, [enabled, cam.deviceId, cam.deviceLabel, cam.width, cam.height, cam.fps, attempt]) // eslint-disable-line react-hooks/exhaustive-deps

  return { stream, error }
}

export function CameraVideo({ stream, mirror, fit = 'cover', style, chroma }: { stream: MediaStream; mirror: boolean; fit?: 'cover' | 'contain'; style?: CSSProperties; chroma?: ChromaKey | null }) {
  const ref = useRef<HTMLVideoElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const keyed = !!chroma?.on
  const settings = useRef(chroma)
  settings.current = chroma
  const [glFailed, setGlFailed] = useState(false)
  useEffect(() => {
    const v = ref.current
    if (!v) return
    v.srcObject = stream
    void v.play().catch(() => undefined)
    return () => { v.srcObject = null }
  }, [stream])
  // Green screen: the picture is drawn through the keyer onto a canvas; the video itself stays hidden.
  useEffect(() => {
    if (!keyed || !ref.current || !canvas.current) return
    const stop = startChromaKey(ref.current, canvas.current, () => chromaUniforms(settings.current ?? DEFAULT_CHROMA))
    if (!stop) { setGlFailed(true); return }
    return stop
  }, [keyed, stream])
  const look: CSSProperties = { width: '100%', height: '100%', display: 'block', objectFit: fit, transform: mirror ? 'scaleX(-1)' : 'none', ...style }
  const showKeyed = keyed && !glFailed
  return (
    <>
      <video ref={ref} muted playsInline autoPlay style={showKeyed ? { position: 'absolute', width: 1, height: 1, opacity: 0, pointerEvents: 'none' } : look} />
      {keyed && <canvas ref={canvas} data-chroma="on" style={showKeyed ? look : { display: 'none' }} />}
    </>
  )
}

const pct = (r: Rect): CSSProperties => ({ position: 'absolute', left: `${r.x}%`, top: `${r.y}%`, width: `${r.w}%`, height: `${r.h}%` })

/** The camera box for a scene (positioned inside the output). */
export function CameraBox({ stream, rects, mirror, w, chroma }: { stream: MediaStream; rects: CameraRects; mirror: boolean; w: number; chroma?: ChromaKey | null }) {
  if (!rects.camera) return null
  const keyed = !!chroma?.on
  return (
    <div style={{ ...pct(rects.camera), overflow: 'hidden', background: keyed ? 'transparent' : '#000', borderRadius: rects.rounded ? w * 0.012 : 0, boxShadow: rects.rounded && !keyed ? `0 ${w * 0.006}px ${w * 0.02}px rgba(0,0,0,.55)` : 'none' }}>
      <CameraVideo stream={stream} mirror={mirror} fit={rects.fit} chroma={chroma} />
    </div>
  )
}

/**
 * The camera as the projector shows it (scene `screen`), for the audience window and the operator's Live monitor alike: opened
 * only while needed, and if it is missing or fails the slides simply fill the screen again.
 */
export function useCameraPlacement(cam: CameraSettings, enabled: boolean, w: number, h: number, captionText: string): CameraPlacement | undefined {
  const on = enabled && sceneUsesCamera(cam.screen)
  const { stream } = useCameraStream(cam, on)
  if (!on || !stream) return undefined
  const keyed = !!cam.chroma?.on
  const rects = cameraRects(cam.screen, w / h, keyed)
  return { slides: rects.slides, slidesVisible: rects.slidesVisible, node: <CameraBox stream={stream} rects={rects} mirror={cam.mirror} w={w} chroma={cam.chroma} />, caption: rects.lowerThird ? <LowerThird text={captionText} w={w} h={h} /> : null }
}

/** The slide's words as a caption over the camera ("words over the camera"). */
export function LowerThird({ text, w, h }: { text: string; w: number; h: number }) {
  if (!text) return null
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, bottom: h * 0.06, display: 'flex', justifyContent: 'center', padding: `0 ${w * 0.06}px`, pointerEvents: 'none' }}>
      <div style={{ maxWidth: '100%', textAlign: 'center', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontWeight: 700, lineHeight: 1.2, color: '#fff', fontSize: h / 16, background: 'rgba(0,0,0,.6)', borderRadius: '.3em', padding: '.2em .6em' }}>{text}</div>
    </div>
  )
}
