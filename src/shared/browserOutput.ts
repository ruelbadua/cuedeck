import type { FontFile } from './fonts'
import { chromaUniforms } from './chromaKey'
import { cameraRects, sceneUsesCamera, type CameraRects, type CameraSettings } from './camera'
import { computeView } from './liveReducer'
import type { AudienceLayout } from './audienceLayout'
import type { LiveState, MediaState, OutputFrame, OverlayState, PropDef, SecondLanguageSettings, TimerDef, TransitionType, ZoomState } from './types'
import { clockText, timerText } from './overlays'
import { motionCss, outDurationMs, type TextMotion } from './textMotion'

/**
 * Everything an OBS/vMix browser source (or the streaming renderer) needs to draw the live output.
 * It is a plain snapshot: no secrets, nothing the audience screen would not already show.
 */
/** The full-screen video the operator is playing from the media bar. Pictures only: the sound is never part of a browser source. */
export interface BrowserMedia { assetId: number; playing: boolean; loop: boolean; positionMs: number; seekToken: number }

/** The live camera as the stream and the web pages should draw it. Absent when the stream's scene is "slides only". */
export interface BrowserCamera { deviceId: string; deviceLabel: string; width: number; height: number; fps: number; mirror: boolean; rects: CameraRects; chroma?: ReturnType<typeof chromaUniforms> | null }

export interface BrowserOutput {
  revision: number
  width: number
  height: number
  frame: OutputFrame
  /** Only present while the live slide is zoomed in. */
  zoom?: ZoomState
  transition: { type: TransitionType; ms: number; cut: boolean }
  messages: { key: string; text: string; position: 'lower' | 'top' | 'center'; color: string; background: string; opacity: number; fontScale: number; scroll: boolean }[]
  /** Just the words, for lower-third captions. Empty while black, cleared or showing the test pattern. */
  lyrics: string
  label: string
  media: BrowserMedia | null
  camera: BrowserCamera | null
  fonts?: FontFile[] // fonts added for imported presentations: the page loads them from /fonts/<file>
  creditScale: number // percent size of the song credit line (frame.footer)
  altStyle: SecondLanguageSettings | null // how second-language lines (frame.alt) look
  layout: AudienceLayout | null // the lyrics and credit areas from the Audience display editor
  /** Props showing over the slides (logos, text, clocks, timers, lower thirds, scoreboards), with timer and clock text worked out. */
  props: BrowserProp[]
  /** The slide's text IN / OUT effects as CSS animations for the whole text (browser sources move the text as one block). */
  textAnim?: { in?: string; out?: string; outMs: number }
}
export interface BrowserProp {
  id: string; kind: PropDef['kind']; x: number; y: number; w: number; h: number; opacity: number; color: string; fontScale: number
  text: string; text2?: string; accent?: string; assetId?: number | null; teams?: PropDef['teams']; period?: string; clock?: string
}

export interface BrowserOutputOptions { fonts?: FontFile[]; transitionType: TransitionType; transitionMs: number; width: number; height: number; media?: MediaState | null; camera?: CameraSettings | null; creditScale?: number; altStyle?: SecondLanguageSettings | null; layout?: AudienceLayout | null; props?: PropDef[]; timers?: TimerDef[]; now?: number }

/** Only a video has a picture to show; background music is heard, not seen. */
export function browserMediaOf(m: MediaState | null | undefined): BrowserMedia | null {
  if (!m || !m.asset || m.asset.kind !== 'video') return null
  return { assetId: m.asset.id, playing: m.playing && m.status !== 'ended' && m.status !== 'error', loop: m.loop, positionMs: Math.round(m.positionMs), seekToken: m.seek?.token ?? 0 }
}

/**
 * What must change on a browser source: the video, whether it plays, loops, or was moved. The position is left out on purpose,
 * because it changes several times a second and each source follows the video by itself once it has started.
 */
export const mediaSignature = (m: BrowserMedia | null): string => (m ? `${m.assetId}|${m.playing}|${m.loop}|${m.seekToken}` : '')

export function browserCameraOf(c: CameraSettings | null | undefined, width: number, height: number): BrowserCamera | null {
  if (!c || !sceneUsesCamera(c.stream)) return null
  const keyed = !!c.chroma?.on
  return { deviceId: c.deviceId, deviceLabel: c.deviceLabel, width: c.width, height: c.height, fps: c.fps, mirror: c.mirror, rects: cameraRects(c.stream, width / height, keyed), chroma: keyed && c.chroma ? chromaUniforms(c.chroma) : null }
}

export function lyricsOf(frame: OutputFrame): string {
  if (frame.black || frame.test) return ''
  const raw = frame.elements ? frame.elements.filter((e) => e.kind === 'text').map((e) => e.text).join('\n') : frame.text
  return raw.replace(/\r/g, '').trim().slice(0, 2000)
}

export function buildBrowserOutput(live: LiveState, overlay: OverlayState, o: BrowserOutputOptions): BrowserOutput {
  const frame = computeView(live)
  return {
    revision: live.revision * 100000 + overlay.revision,
    width: o.width, height: o.height, frame, ...(live.zoom.scale > 1 && !frame.test ? { zoom: live.zoom } : {}),
    transition: { type: o.transitionType, ms: o.transitionMs, cut: live.cut },
    messages: overlay.messages.filter((m) => m.def.target !== 'stage').map((m) => ({
      key: m.key, text: m.def.text.slice(0, 500), position: m.def.position, color: m.def.color, background: m.def.background, opacity: m.def.opacity, fontScale: m.def.fontScale, scroll: m.def.scroll
    })),
    lyrics: lyricsOf(frame),
    label: live.current?.label ?? '',
    media: browserMediaOf(o.media),
    camera: browserCameraOf(o.camera, o.width, o.height),
    ...(o.fonts?.length ? { fonts: o.fonts } : {}),
    creditScale: o.creditScale ?? 100,
    altStyle: o.altStyle ?? null,
    layout: o.layout ?? null,
    props: browserProps(overlay, o.props ?? [], o.timers ?? [], o.now ?? Date.now()),
    ...(frame.motion && !live.cut ? { textAnim: blockAnim(frame.motion) } : {})
  }
}

export function browserProps(overlay: OverlayState, defs: PropDef[], timers: TimerDef[], now: number): BrowserProp[] {
  const timer = (id: string | null) => timerText(timers.find((t) => t.id === id), overlay, now)
  return defs.filter((p) => overlay.props.includes(p.id)).map((p) => ({
    id: p.id, kind: p.kind, x: p.x, y: p.y, w: p.w, h: p.h, opacity: p.opacity, color: p.color, fontScale: p.fontScale,
    text: p.kind === 'clock' ? clockText(now, !!p.seconds) : p.kind === 'timer' ? timer(p.timerId) : p.text.slice(0, 300),
    ...(p.kind === 'lowerThird' ? { text2: p.text2 ?? '', accent: p.accent ?? '#3aa6ff' } : {}),
    ...(p.kind === 'scoreboard' ? { teams: p.teams ?? [], period: p.period ?? '', accent: p.accent ?? '#facc15', clock: p.timerId ? timer(p.timerId) : '' } : {}),
    ...(p.kind === 'image' ? { assetId: p.assetId } : {})
  }))
}

function blockAnim(m: TextMotion): { in?: string; out?: string; outMs: number } {
  const inn = m.in && m.in.type !== 'none' ? motionCss(m.in, 'in') : undefined
  const out = m.out && m.out.type !== 'none' ? motionCss(m.out, 'out') : undefined
  return { ...(inn ? { in: inn } : {}), ...(out ? { out } : {}), outMs: outDurationMs(m) }
}
