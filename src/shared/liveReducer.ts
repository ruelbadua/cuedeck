import { maxBuildStep } from './animation'
import { DEFAULT_FORMAT } from './format'
import type { LiveCommand, LiveState, OutputFrame, Slide, ZoomState } from './types'

export const NO_ZOOM: ZoomState = { scale: 1, x: 50, y: 50 }
/** Live zoom: 100% to 200%, in steps of 5% (100, 105, 110 … 200). */
export const MAX_ZOOM = 2
export const ZOOM_SCALE_STEP = 0.05

export type ZoomStep = 'in' | 'out' | 'reset' | 'left' | 'right' | 'up' | 'down'
export const ZOOM_STEPS: readonly ZoomStep[] = ['in', 'out', 'reset', 'left', 'right', 'up', 'down']
const ZOOM_PAN_STEP = 10 // percent of the slide

/** The next zoom on the 5% grid up or down (a zoom between steps goes to the next step, so 1.12 → 1.15 or 1.10). */
export function zoomStepFrom(scale: number, dir: 1 | -1): number {
  const k = Math.round(1 / ZOOM_SCALE_STEP)
  const at = scale * k
  const n = dir > 0 ? Math.floor(at + 1e-6) + 1 : Math.ceil(at - 1e-6) - 1
  return Math.min(MAX_ZOOM, Math.max(1, n / k))
}
/** "105%" */
export const zoomPercent = (scale: number): string => `${Math.round(scale * 100)}%`

/** One press of a zoom button (on the phone, say). Panning only means something while zoomed in; zooming out to 1× recentres. */
export function stepZoom(z: ZoomState, step: ZoomStep): ZoomState {
  const cl = (v: number) => Math.min(100, Math.max(0, v))
  switch (step) {
    case 'reset': return NO_ZOOM
    case 'in': return { ...z, scale: zoomStepFrom(z.scale, 1) }
    case 'out': { const s = zoomStepFrom(z.scale, -1); return s === 1 ? NO_ZOOM : { ...z, scale: s } }
    case 'left': return z.scale > 1 ? { ...z, x: cl(z.x - ZOOM_PAN_STEP) } : z
    case 'right': return z.scale > 1 ? { ...z, x: cl(z.x + ZOOM_PAN_STEP) } : z
    case 'up': return z.scale > 1 ? { ...z, y: cl(z.y - ZOOM_PAN_STEP) } : z
    case 'down': return z.scale > 1 ? { ...z, y: cl(z.y + ZOOM_PAN_STEP) } : z
  }
}
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

export const initialLive: LiveState = {
  current: null,
  black: false,
  textCleared: false,
  bgCleared: false,
  frozen: null,
  testPattern: false,
  cut: false,
  build: 0,
  zoom: NO_ZOOM,
  rehearsal: false,
  revision: 0
}

/**
 * What the audience sees. Freeze pins text+background, but Black always wins:
 * the emergency control must work even while the output is frozen.
 */
export function computeView(s: LiveState): OutputFrame {
  const base =
    s.frozen ?? {
      text: s.current && !s.textCleared ? s.current.text : '',
      background: s.current && !s.bgCleared ? s.current.background : '#000000',
      format: s.current?.format ?? DEFAULT_FORMAT,
      media: s.current && !s.bgCleared ? s.current.media ?? null : null,
      // Clear text hides the text boxes but keeps pictures; Clear background removes only the backdrop.
      elements: s.current?.elements ? (s.textCleared ? s.current.elements.filter((e) => e.kind !== 'text') : s.current.elements) : null,
      build: s.build,
      transition: s.current?.transition ?? null,
      // Only present when there is a credit to show, so a frame without one looks exactly as before.
      ...(s.current?.footer && !s.textCleared ? { footer: s.current.footer } : {}),
      ...(s.current?.alt && !s.textCleared && !s.current.elements ? { alt: s.current.alt } : {}),
      ...(s.current?.motion ? { motion: s.current.motion } : {})
    }
  return { ...base, black: s.black, test: s.testPattern }
}

/** A slide that goes live never carries presenter notes, chord sheets or chord settings: they are for the stage display, and the audience side must not hold them at all. */
const publicSlide = (s: Slide): Slide => {
  if (s.notes === undefined && s.chords === undefined && s.chordKey === undefined && s.chordMode === undefined && s.songId === undefined && s.color === undefined) return s
  const { notes: _n, chords: _c, chordKey: _k, chordMode: _m, songId: _s, color: _col, ...rest } = s
  return rest
}

export function reduceLive(s: LiveState, c: LiveCommand): LiveState {
  const next = (p: Partial<LiveState>): LiveState => ({ ...s, ...p, revision: s.revision + 1 })
  switch (c.type) {
    case 'goLive':
      // An explicit Go Live removes black and clears; it does not unfreeze.
      return next({ current: publicSlide(c.slide), black: false, textCleared: false, bgCleared: false, testPattern: false, cut: c.cut === true, build: 0, zoom: NO_ZOOM })
    case 'build': {
      const max = maxBuildStep(s.current?.elements)
      const b = clamp(s.build + c.delta, 0, max)
      return b === s.build ? s : next({ build: b, cut: true })
    }
    case 'black':
      return next({ black: !s.black, cut: false })
    case 'clearText':
      return next({ textCleared: true, cut: false })
    case 'clearBackground':
      return next({ bgCleared: true, cut: false })
    case 'clearAll':
      return next({ current: null, black: false, textCleared: false, bgCleared: false, frozen: null, testPattern: false, cut: false, build: 0, zoom: NO_ZOOM })
    case 'zoom':
      if (!s.current && !s.frozen) return s // nothing to zoom into
      return next({ zoom: { scale: clamp(c.scale, 1, MAX_ZOOM), x: clamp(c.x, 0, 100), y: clamp(c.y, 0, 100) }, cut: true })
    case 'testPattern':
      return next({ testPattern: !s.testPattern, cut: false })
    case 'freeze': {
      if (s.frozen) return next({ frozen: null, cut: false })
      const { text, background, format, media, elements, build, transition, footer, alt } = computeView({ ...s, frozen: null })
      return next({ frozen: { text, background, format, media, elements, build, transition, ...(footer ? { footer } : {}), ...(alt ? { alt } : {}) }, cut: false })
    }
  }
}
