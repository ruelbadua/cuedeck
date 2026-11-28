import type { SlideElement, TransitionType } from './types'

// ---------- Slide-to-slide transitions ----------

export const TRANSITIONS: { type: TransitionType; label: string; short: string }[] = [
  { type: 'cut', label: 'Cut (instant)', short: 'Cut' },
  { type: 'dissolve', label: 'Dissolve (crossfade)', short: 'Dissolve' },
  { type: 'fade', label: 'Fade (through the background)', short: 'Fade' },
  { type: 'push', label: 'Push (slides in from the right)', short: 'Push' },
  { type: 'rise', label: 'Rise (slides up from below)', short: 'Rise' },
  { type: 'zoom', label: 'Zoom (settles in)', short: 'Zoom' },
  { type: 'wipe', label: 'Wipe (left to right)', short: 'Wipe' }
]

export const isTransitionType = (v: unknown): v is TransitionType => TRANSITIONS.some((t) => t.type === v)

/** A sensible length for each transition until the operator sets their own (a push needs a little longer than a dissolve to read well). */
export const DEFAULT_TRANSITION_MS: Record<TransitionType, number> = { cut: 0, dissolve: 400, fade: 600, push: 500, rise: 500, zoom: 450, wipe: 600 }

export type TransitionDurations = Partial<Record<TransitionType, number>>
export const isTransitionDurations = (x: unknown): x is TransitionDurations =>
  typeof x === 'object' && x !== null && !Array.isArray(x) &&
  Object.entries(x).every(([k, v]) => isTransitionType(k) && typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 5000)

/** How long a transition lasts: its own saved length, else its default. */
export const durationFor = (type: TransitionType, saved: TransitionDurations): number => saved[type] ?? DEFAULT_TRANSITION_MS[type]

/**
 * Each transition keeps its own length. `transitionMs` is always the length of the chosen transition, so every screen reads one number.
 * - Choosing a transition (control bar, Settings, a macro or a look) brings back that transition's length.
 * - Changing the length saves it for the transition that is chosen.
 */
export function transitionFollowUps(key: string, value: unknown, s: { transitionType: TransitionType; transitionDurations: TransitionDurations }): Record<string, unknown> {
  if (key === 'transitionType' && isTransitionType(value)) return { transitionMs: durationFor(value, s.transitionDurations) }
  if (key === 'transitionMs' && typeof value === 'number') return { transitionDurations: { ...s.transitionDurations, [s.transitionType]: value } }
  return {}
}

/**
 * CSS `animation` values for the layer that is leaving (`out`) and the one arriving (`in`).
 * `undefined` means "leave that layer alone". The keyframes live in index.css and in the browser-source page.
 * A layer being replaced stays underneath until the animation ends, so every transition below
 * still looks right if the animation of the old layer is skipped.
 */
export function transitionAnimations(type: TransitionType, ms: number): { out?: string; in?: string } {
  if (type === 'cut' || ms <= 0) return {}
  const half = Math.round(ms / 2)
  switch (type) {
    case 'dissolve': return { in: `fadein ${ms}ms ease both` }
    case 'fade': return { out: `fadeout ${half}ms ease both`, in: `fadein ${half}ms ease ${half}ms both` }
    case 'push': return { out: `pushout ${ms}ms ease both`, in: `pushin ${ms}ms ease both` }
    case 'rise': return { out: `fadeout ${ms}ms ease both`, in: `risein ${ms}ms ease both` }
    case 'zoom': return { out: `fadeout ${ms}ms ease both`, in: `zoomin ${ms}ms ease both` }
    case 'wipe': return { in: `wipein ${ms}ms ease both` }
  }
}

// ---------- Per-element build animations (presentation text boxes and pictures) ----------

export type ElementAnimType = 'none' | 'appear' | 'fade' | 'slide-up' | 'slide-down' | 'slide-left' | 'slide-right' | 'zoom' | 'pop' | 'wipe-from-left' | 'wipe-from-right' | 'wipe-from-top' | 'wipe-from-bottom'
export interface ElementAnimation {
  type: ElementAnimType
  delayMs: number // after its click (or after the slide appears, for step 0)
  durationMs: number
  /** Which click brings it in: 0 plays by itself when the slide goes live, 1 on the first Next, and so on. */
  step?: number
  /** Leaves instead of arriving: it is visible until its click, then fades away. */
  exit?: boolean
}

export const MAX_BUILD_STEPS = 60

export const ELEMENT_ANIMATIONS: { type: ElementAnimType; label: string }[] = [
  { type: 'none', label: 'None' },
  { type: 'appear', label: 'Appear (instantly)' },
  { type: 'fade', label: 'Fade in' },
  { type: 'slide-up', label: 'Slide up' },
  { type: 'slide-down', label: 'Slide down' },
  { type: 'slide-left', label: 'Slide in from the right' },
  { type: 'slide-right', label: 'Slide in from the left' },
  { type: 'zoom', label: 'Zoom in' },
  { type: 'pop', label: 'Pop' },
  { type: 'wipe-from-left', label: 'Wipe from the left' },
  { type: 'wipe-from-right', label: 'Wipe from the right' },
  { type: 'wipe-from-top', label: 'Wipe from the top' },
  { type: 'wipe-from-bottom', label: 'Wipe from the bottom' }
]

export const MAX_ANIM_DELAY_MS = 20000
export const MAX_ANIM_DURATION_MS = 5000
export const DEFAULT_ELEMENT_ANIMATION: ElementAnimation = { type: 'fade', delayMs: 0, durationMs: 500 }

export function isElementAnimation(x: unknown): x is ElementAnimation {
  if (typeof x !== 'object' || x === null) return false
  const a = x as Record<string, unknown>
  return ELEMENT_ANIMATIONS.some((t) => t.type === a.type) &&
    typeof a.delayMs === 'number' && Number.isInteger(a.delayMs) && a.delayMs >= 0 && a.delayMs <= MAX_ANIM_DELAY_MS &&
    typeof a.durationMs === 'number' && Number.isInteger(a.durationMs) && a.durationMs >= 50 && a.durationMs <= MAX_ANIM_DURATION_MS &&
    (a.step === undefined || (typeof a.step === 'number' && Number.isInteger(a.step) && a.step >= 0 && a.step <= MAX_BUILD_STEPS)) &&
    (a.exit === undefined || typeof a.exit === 'boolean')
}

/** The `animation` CSS value for one element, or undefined when it should simply appear. */
export function elementAnimationCss(a: ElementAnimation | null | undefined): string | undefined {
  if (!a || a.type === 'none') return undefined
  // `both` keeps the element hidden during its delay and leaves it in place afterwards.
  if (a.exit) return `el-exit ${a.durationMs}ms ease ${a.delayMs}ms both`
  return `el-${a.type} ${a.durationMs}ms cubic-bezier(.2,.7,.2,1) ${a.delayMs}ms both`
}

/** How many clicks a slide has: the highest click number among its animations. 0 when it builds by itself or not at all. */
export function maxBuildStep(elements: readonly SlideElement[] | null | undefined): number {
  return (elements ?? []).reduce((m, e) => (e.animation && e.animation.type !== 'none' ? Math.max(m, e.animation.step ?? 0) : m), 0)
}

/**
 * What one element does at click number `build`: whether it is hidden, and whether its animation plays right now.
 * Before its click it is hidden; at its click it plays; after it, it simply stays. An element that leaves does the reverse.
 */
export function buildState(a: ElementAnimation | null | undefined, build: number): { hidden: boolean; play: boolean } {
  if (!a || a.type === 'none') return { hidden: false, play: false }
  const step = a.step ?? 0
  if (a.exit) return { hidden: build > step, play: build === step && step > 0 }
  return { hidden: step > build, play: step === build }
}

// ---------- One slide's own transition (from a PowerPoint slide, or chosen in the editor) ----------

export interface SlideTransition { type: TransitionType; durationMs: number }
export const isSlideTransition = (x: unknown): x is SlideTransition => {
  if (typeof x !== 'object' || x === null) return false
  const t = x as Record<string, unknown>
  return isTransitionType(t.type) && typeof t.durationMs === 'number' && Number.isInteger(t.durationMs) && t.durationMs >= 0 && t.durationMs <= 3000
}

/** Total time until the last element has finished building in (so the operator knows when a slide is "done"). */
export function buildDurationMs(elements: readonly SlideElement[]): number {
  return elements.reduce((max, e) => (e.animation && e.animation.type !== 'none' ? Math.max(max, e.animation.delayMs + e.animation.durationMs) : max), 0)
}

/** Gives every element the same animation, one after another (top to bottom, then left to right). */
export function buildInOrder(elements: readonly SlideElement[], type: ElementAnimType, stepMs: number, durationMs = 500): SlideElement[] {
  const order = [...elements].sort((a, b) => a.y - b.y || a.x - b.x).map((e) => e.id)
  const step = Math.max(0, Math.min(Math.floor(MAX_ANIM_DELAY_MS / Math.max(1, elements.length)), Math.round(stepMs)))
  return elements.map((e) => ({ ...e, animation: type === 'none' ? null : { type, delayMs: order.indexOf(e.id) * step, durationMs } }))
}

/** Removes every animation from the elements. */
export const clearAnimations = (elements: readonly SlideElement[]): SlideElement[] => elements.map((e) => ({ ...e, animation: null }))

/**
 * The keyframes every renderer needs for the transitions and element animations above.
 * index.css carries a copy for the app windows; the browser-source page injects this string. A test keeps the two in step.
 */
export const ANIMATION_KEYFRAMES_CSS = `
@keyframes fadein { from { opacity: 0 } to { opacity: 1 } }
@keyframes fadeout { from { opacity: 1 } to { opacity: 0 } }
@keyframes pushin { from { transform: translateX(100%) } to { transform: translateX(0) } }
@keyframes pushout { from { transform: translateX(0) } to { transform: translateX(-100%) } }
@keyframes risein { from { transform: translateY(14%); opacity: 0 } to { transform: translateY(0); opacity: 1 } }
@keyframes zoomin { from { transform: scale(.92); opacity: 0 } to { transform: scale(1); opacity: 1 } }
@keyframes wipein { from { clip-path: inset(0 100% 0 0) } to { clip-path: inset(0 0 0 0) } }
@keyframes el-fade { from { opacity: 0 } to { opacity: 1 } }
@keyframes el-slide-up { from { opacity: 0; transform: translateY(12%) } to { opacity: 1; transform: translateY(0) } }
@keyframes el-slide-down { from { opacity: 0; transform: translateY(-12%) } to { opacity: 1; transform: translateY(0) } }
@keyframes el-slide-left { from { opacity: 0; transform: translateX(12%) } to { opacity: 1; transform: translateX(0) } }
@keyframes el-slide-right { from { opacity: 0; transform: translateX(-12%) } to { opacity: 1; transform: translateX(0) } }
@keyframes el-zoom { from { opacity: 0; transform: scale(.85) } to { opacity: 1; transform: scale(1) } }
@keyframes el-pop { 0% { opacity: 0; transform: scale(.7) } 70% { opacity: 1; transform: scale(1.06) } 100% { opacity: 1; transform: scale(1) } }
@keyframes el-appear { from { opacity: 0 } to { opacity: 1 } }
@keyframes el-exit { from { opacity: 1 } to { opacity: 0 } }
@keyframes el-wipe-from-left { from { clip-path: inset(0 100% 0 0) } to { clip-path: inset(0 0 0 0) } }
@keyframes el-wipe-from-right { from { clip-path: inset(0 0 0 100%) } to { clip-path: inset(0 0 0 0) } }
@keyframes el-wipe-from-top { from { clip-path: inset(0 0 100% 0) } to { clip-path: inset(0 0 0 0) } }
@keyframes el-wipe-from-bottom { from { clip-path: inset(100% 0 0 0) } to { clip-path: inset(0 0 0 0) } }
`
