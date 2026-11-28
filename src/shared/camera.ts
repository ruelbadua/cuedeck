import { isChromaKey, type ChromaKey } from './chromaKey'
import type { CameraInput } from './types'
// A camera or capture card as a live picture next to (or under) the slides. Pure logic: layouts, validation, and plain-language errors.
// The picture itself comes from the browser's camera API, in the audience window and in the page that the stream and recording draw.

export type CameraLayout = 'off' | 'full' | 'pip' | 'split' | 'lower'
export type Corner = 'tl' | 'tr' | 'bl' | 'br'
export type CameraTarget = 'screen' | 'stream' | 'both'

export interface CameraScene {
  layout: CameraLayout
  corner: Corner // where the small picture sits ("pip")
  size: number // width of the small picture, percent of the screen width ("pip")
  side: 'left' | 'right' // which side the camera takes ("split")
  ratio: number // percent of the screen width the camera takes ("split")
}

export interface CameraSettings {
  deviceId: string // '' = the computer's default camera
  deviceLabel: string // what the operator chose, to find it again if its id changes
  width: number
  height: number
  fps: number
  mirror: boolean
  screen: CameraScene // what the projector / audience screen shows
  stream: CameraScene // what the stream, the recording and the web pages show
  sources?: CameraSource[] // named cameras to switch between; the one in use is the one whose device is chosen above
  chroma?: ChromaKey // green screen: one colour made see-through so the slides show behind the person
  preview?: boolean // the operator's Live monitor shows the camera too (missing = yes)
  ptz?: PtzSettings // moving the camera: its own controls (USB) or a network PTZ camera (VISCA over IP)
}

/** How the camera is moved: through the browser for USB cameras that support it, or VISCA over IP for network PTZ cameras. */
export interface PtzSettings {
  mode: 'off' | 'usb' | 'visca'
  host: string // VISCA: the camera's address on the church network
  port: number // VISCA: 52381 (Sony-style, UDP) or 5678 / 1259 (PTZOptics and others, TCP)
  protocol: 'udp' | 'tcp'
  speed: number // 1..24 pan/tilt speed
  presets: { id: string; name: string; slot: number; usb?: { pan: number; tilt: number; zoom: number } }[]
}
export const DEFAULT_PTZ: PtzSettings = { mode: 'off', host: '', port: 52381, protocol: 'udp', speed: 8, presets: [] }

/** A camera the operator named ("Pulpit", "Wide", "Band") to switch to with one click, a macro or the phone. */
export interface CameraSource { id: string; name: string; deviceId: string; deviceLabel: string; mirror: boolean }
export const MAX_CAMERA_SOURCES = 4
export const isCameraSourceId = (v: unknown): v is string => typeof v === 'string' && /^c[1-9]$/.test(v)

export const CAMERA_LAYOUTS: { layout: CameraLayout; label: string; short: string }[] = [
  { layout: 'off', label: 'Slides only (no camera)', short: 'Slides' },
  { layout: 'full', label: 'Camera only', short: 'Camera' },
  { layout: 'pip', label: 'Camera in a corner over the slides', short: 'Corner' },
  { layout: 'split', label: 'Side by side', short: 'Side by side' },
  { layout: 'lower', label: 'Words over the camera', short: 'Words on camera' }
]
export const CORNER_LABEL: Record<Corner, string> = { tl: 'Top left', tr: 'Top right', bl: 'Bottom left', br: 'Bottom right' }

export const DEFAULT_SCENE: CameraScene = { layout: 'off', corner: 'br', size: 28, side: 'right', ratio: 40 }
export const DEFAULT_CAMERA: CameraSettings = { deviceId: '', deviceLabel: '', width: 1280, height: 720, fps: 30, mirror: false, screen: DEFAULT_SCENE, stream: DEFAULT_SCENE }

export const CAMERA_SIZES: [number, number][] = [[640, 480], [1280, 720], [1920, 1080]]

const int = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max
const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max && !/[\u0000-\u001f\u007f]/.test(v)

export const isCameraLayout = (v: unknown): v is CameraLayout => CAMERA_LAYOUTS.some((l) => l.layout === v)
export const isCameraTarget = (v: unknown): v is CameraTarget => v === 'screen' || v === 'stream' || v === 'both'

export function isCameraScene(x: unknown): x is CameraScene {
  if (typeof x !== 'object' || x === null) return false
  const s = x as Record<string, unknown>
  return isCameraLayout(s.layout) && ['tl', 'tr', 'bl', 'br'].includes(s.corner as string) && int(s.size, 15, 60) &&
    (s.side === 'left' || s.side === 'right') && int(s.ratio, 25, 75)
}

export function isCameraSettings(x: unknown): x is CameraSettings {
  if (typeof x !== 'object' || x === null) return false
  const c = x as Record<string, unknown>
  return text(c.deviceId, 300) && text(c.deviceLabel, 200) && int(c.width, 320, 3840) && int(c.height, 240, 2160) && int(c.fps, 10, 60) &&
    typeof c.mirror === 'boolean' && isCameraScene(c.screen) && isCameraScene(c.stream) &&
    (c.chroma === undefined || isChromaKey(c.chroma)) && (c.preview === undefined || typeof c.preview === 'boolean') && (c.ptz === undefined || isPtzSettings(c.ptz)) &&
    (c.sources === undefined || (Array.isArray(c.sources) && c.sources.length <= MAX_CAMERA_SOURCES && c.sources.every(isCameraSource) &&
      new Set(c.sources.map((s) => (s as CameraSource).id)).size === c.sources.length))
}

export function isCameraSource(x: unknown): x is CameraSource {
  if (typeof x !== 'object' || x === null) return false
  const s = x as Record<string, unknown>
  return isCameraSourceId(s.id) && text(s.name, 40) && (s.name as string).trim() !== '' && text(s.deviceId, 300) && text(s.deviceLabel, 200) && typeof s.mirror === 'boolean'
}

/** Switches to a named camera: the projector, the stream and the web pages all follow the chosen device. Unknown ids change nothing. */
export function withSource(c: CameraSettings, id: string): CameraSettings {
  const s = c.sources?.find((x) => x.id === id)
  return s ? { ...c, deviceId: s.deviceId, deviceLabel: s.deviceLabel, mirror: s.mirror } : c
}

/** The named camera in use, if the chosen device is one of them. */
export const activeSource = (c: CameraSettings): CameraSource | undefined => c.sources?.find((s) => s.deviceId === c.deviceId)

export function isPtzSettings(x: unknown): x is PtzSettings {
  if (typeof x !== 'object' || x === null) return false
  const p = x as Record<string, unknown>
  const preset = (v: unknown) => {
    if (typeof v !== 'object' || v === null) return false
    const o = v as Record<string, unknown>
    const usb = o.usb as Record<string, unknown> | undefined
    return text(o.id, 40) && (o.id as string).length > 0 && text(o.name, 40) && int(o.slot, 0, 127) &&
      (usb === undefined || (typeof usb === 'object' && usb !== null && ['pan', 'tilt', 'zoom'].every((k) => typeof usb[k] === 'number' && Number.isFinite(usb[k]))))
  }
  return ['off', 'usb', 'visca'].includes(p.mode as string) && text(p.host, 100) && /^[A-Za-z0-9.:-]*$/.test(p.host as string) && int(p.port, 1, 65535) &&
    (p.protocol === 'udp' || p.protocol === 'tcp') && int(p.speed, 1, 24) && Array.isArray(p.presets) && p.presets.length <= 16 && p.presets.every(preset)
}

export const sceneUsesCamera = (s: CameraScene): boolean => s.layout !== 'off'

/** Changes only the layout of one or both scenes (macros, the phone and the quick buttons all do this), keeping corner, size and the rest. */
export function withLayout(c: CameraSettings, target: CameraTarget, layout: CameraLayout): CameraSettings {
  return {
    ...c,
    screen: target === 'screen' || target === 'both' ? { ...c.screen, layout } : c.screen,
    stream: target === 'stream' || target === 'both' ? { ...c.stream, layout } : c.stream
  }
}

// ---------- Where everything goes ----------
export interface Rect { x: number; y: number; w: number; h: number } // percent of the output
export interface CameraRects {
  camera: Rect | null
  slides: Rect
  slidesVisible: boolean
  lowerThird: boolean // the slide's words are drawn as a caption over the camera
  fit: 'cover' | 'contain'
  rounded: boolean
}

const FULL: Rect = { x: 0, y: 0, w: 100, h: 100 }
const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n))

/**
 * The boxes for a scene. `outputAspect` is width / height of the output, so a small picture keeps the camera's 16:9 shape
 * and equal margins on every output size. Slides keep their own size: in "side by side" they simply get a narrower box.
 */
export function cameraRects(scene: CameraScene, outputAspect: number, keyed = false): CameraRects {
  const aspect = outputAspect > 0 ? outputAspect : 16 / 9
  switch (scene.layout) {
    case 'off': return { camera: null, slides: FULL, slidesVisible: true, lowerThird: false, fit: 'cover', rounded: false }
    // With a green screen keyed out, the person stands in front of the slides.
    case 'full': return { camera: FULL, slides: FULL, slidesVisible: keyed, lowerThird: false, fit: 'cover', rounded: false }
    case 'lower': return { camera: FULL, slides: FULL, slidesVisible: false, lowerThird: true, fit: 'cover', rounded: false }
    case 'pip': {
      const w = scene.size
      const h = clamp(scene.size * aspect * (9 / 16), 5, 70) // the same shape as the camera, as a share of the height
      const mx = 2, my = 2 * aspect // the same margin in pixels on both axes
      const x = scene.corner === 'tl' || scene.corner === 'bl' ? mx : 100 - w - mx
      const y = scene.corner === 'tl' || scene.corner === 'tr' ? my : 100 - h - my
      return { camera: { x: clamp(x, 0, 100 - w), y: clamp(y, 0, 100 - h), w, h }, slides: FULL, slidesVisible: true, lowerThird: false, fit: 'cover', rounded: true }
    }
    case 'split': {
      const r = scene.ratio
      const cam: Rect = scene.side === 'left' ? { x: 0, y: 0, w: r, h: 100 } : { x: 100 - r, y: 0, w: r, h: 100 }
      const slides: Rect = scene.side === 'left' ? { x: r, y: 0, w: 100 - r, h: 100 } : { x: 0, y: 0, w: 100 - r, h: 100 }
      return { camera: cam, slides, slidesVisible: true, lowerThird: false, fit: 'cover', rounded: false }
    }
  }
}

// ---------- Asking the browser for the camera ----------
export interface CameraConstraints { video: { deviceId?: { exact: string }; width?: { ideal: number }; height?: { ideal: number }; frameRate?: { ideal: number } }; audio: false }

/** Never asks for sound: the room sound comes from the mixer, and a camera's own microphone would feed back. `relaxed` drops the size and rate for cameras that cannot do them. */
export function cameraConstraints(c: Pick<CameraSettings, 'deviceId' | 'width' | 'height' | 'fps'>, relaxed = false): CameraConstraints {
  const video: CameraConstraints['video'] = c.deviceId ? { deviceId: { exact: c.deviceId } } : {}
  if (!relaxed) { video.width = { ideal: c.width }; video.height = { ideal: c.height }; video.frameRate = { ideal: c.fps } }
  return { video, audio: false }
}

/** What to tell the operator for each way a camera can fail to open. */
export function cameraErrorMessage(name: string | undefined, label = ''): string {
  const cam = label ? `“${label}”` : 'The camera'
  switch (name) {
    case 'NotAllowedError': case 'SecurityError':
      return 'Camera access is blocked. On Windows, open Settings → Privacy & security → Camera and allow desktop apps to use the camera. On a Mac, allow CueDeck under System Settings → Privacy & Security → Camera.'
    case 'NotFoundError': case 'DevicesNotFoundError':
      return `${cam} was not found. Check that it is plugged in, then choose it again.`
    case 'NotReadableError': case 'TrackStartError':
      return `${cam} is being used by another program. Close it there (for example Zoom, Teams or OBS’s camera) and try again.`
    case 'OverconstrainedError':
      return `${cam} cannot do the chosen size or frame rate. Choose a smaller size.`
    case 'AbortError':
      return `${cam} stopped responding. Unplug it and plug it back in.`
    default:
      return `${cam} could not be opened${name ? ` (${name})` : ''}.`
  }
}

/** A saved camera that has been unplugged and replugged can come back with a new id: find it again by its name. */
export function matchDevice(devices: { deviceId: string; label: string }[], saved: { deviceId: string; deviceLabel: string }): { deviceId: string; label: string } | null {
  if (saved.deviceId === '') return null
  const byId = devices.find((d) => d.deviceId === saved.deviceId)
  if (byId) return byId
  return saved.deviceLabel ? devices.find((d) => d.label === saved.deviceLabel) ?? null : null
}

export const layoutLabel = (l: CameraLayout): string => CAMERA_LAYOUTS.find((x) => x.layout === l)?.label ?? l

/** A camera chosen for one slide object (see CameraInput in types). */
export function isCameraInput(x: unknown): x is CameraInput {
  if (typeof x !== 'object' || x === null) return false
  const c = x as Record<string, unknown>
  const str = (v: unknown, n: number) => typeof v === 'string' && v.length <= n
  return str(c.deviceId, 512) && str(c.deviceLabel, 200) && str(c.label, 120) && typeof c.audio === 'boolean' && (c.mirror === undefined || typeof c.mirror === 'boolean')
}
