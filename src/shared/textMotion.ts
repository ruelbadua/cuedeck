/**
 * How a slide's words arrive (IN) and leave (OUT): fades, slides and zooms of the whole text, effects that run line by line, word by
 * word or letter by letter (Word Rise, Type On, Character Cascade…), and emphasis effects (Pulse, Shimmer, Shake). Used by songs and
 * presentation slides, drawn the same way on every screen, and set in the Motion tab of the song editor and the slide designer.
 */
export type MotionType =
  | 'none' | 'fade' | 'slide-up' | 'slide-down' | 'slide-left' | 'slide-right' | 'zoom-in' | 'zoom-out'
  | 'word-fade' | 'word-rise' | 'line-reveal' | 'type-on' | 'char-cascade' | 'pulse' | 'shimmer' | 'blur-in' | 'shake'
  | 'bounce' | 'roll' | 'skate' | 'clarify' | 'ascend' | 'shift' | 'merge' | 'drop' | 'flip' | 'swing' | 'glow' | 'wipe'

export type MotionSpeed = 'slow' | 'medium' | 'fast' | 'custom'
export type MotionEasing = 'smooth' | 'linear' | 'spring' | 'ease-in' | 'ease-out'
export interface MotionFx {
  type: MotionType
  speed: MotionSpeed
  durationMs: number // 100..10000; the whole effect, however many words or letters it moves
  delayMs: number // 0..10000, after the slide arrives (IN) or before it leaves (OUT)
  easing: MotionEasing
  loop: boolean // play once, or keep repeating while the slide is on screen (IN only)
}
export interface TextMotion { in?: MotionFx; out?: MotionFx }

type Unit = 'block' | 'line' | 'word' | 'char'
interface Spec { label: string; unit: Unit; kf: string; emphasis?: boolean }

/** Every effect, in the order the Motion tab shows them. */
export const MOTIONS: Record<MotionType, Spec> = {
  none: { label: 'None', unit: 'block', kf: '' },
  fade: { label: 'Fade', unit: 'block', kf: 'tm-fade' },
  'slide-up': { label: 'Slide Up', unit: 'block', kf: 'tm-slide-up' },
  'slide-down': { label: 'Slide Down', unit: 'block', kf: 'tm-slide-down' },
  'slide-left': { label: 'Slide Left', unit: 'block', kf: 'tm-slide-left' },
  'slide-right': { label: 'Slide Right', unit: 'block', kf: 'tm-slide-right' },
  'zoom-in': { label: 'Zoom In', unit: 'block', kf: 'tm-zoom-in' },
  'zoom-out': { label: 'Zoom Out', unit: 'block', kf: 'tm-zoom-out' },
  'word-fade': { label: 'Word Fade', unit: 'word', kf: 'tm-fade' },
  'word-rise': { label: 'Word Rise', unit: 'word', kf: 'tm-rise' },
  'line-reveal': { label: 'Line Reveal', unit: 'line', kf: 'tm-reveal' },
  'type-on': { label: 'Type On', unit: 'char', kf: 'tm-type' },
  'char-cascade': { label: 'Character Cascade', unit: 'char', kf: 'tm-cascade' },
  pulse: { label: 'Pulse', unit: 'block', kf: 'tm-pulse', emphasis: true },
  shimmer: { label: 'Shimmer', unit: 'char', kf: 'tm-shimmer', emphasis: true },
  'blur-in': { label: 'Blur In', unit: 'block', kf: 'tm-blur' },
  shake: { label: 'Shake', unit: 'block', kf: 'tm-shake', emphasis: true },
  bounce: { label: 'Bounce', unit: 'block', kf: 'tm-bounce' },
  roll: { label: 'Roll', unit: 'word', kf: 'tm-roll' },
  skate: { label: 'Skate', unit: 'line', kf: 'tm-skate' },
  clarify: { label: 'Clarify', unit: 'block', kf: 'tm-clarify' },
  ascend: { label: 'Ascend', unit: 'line', kf: 'tm-ascend' },
  shift: { label: 'Shift', unit: 'word', kf: 'tm-shift' },
  merge: { label: 'Merge', unit: 'block', kf: 'tm-merge' },
  drop: { label: 'Drop', unit: 'word', kf: 'tm-drop' },
  flip: { label: 'Flip', unit: 'line', kf: 'tm-flip' },
  swing: { label: 'Swing', unit: 'word', kf: 'tm-swing' },
  glow: { label: 'Glow', unit: 'block', kf: 'tm-glow', emphasis: true },
  wipe: { label: 'Wipe', unit: 'line', kf: 'tm-wipe' }
}
export const MOTION_TYPES = Object.keys(MOTIONS) as MotionType[]
export const SPEEDS: Record<Exclude<MotionSpeed, 'custom'>, number> = { slow: 1200, medium: 600, fast: 300 }
const EASE: Record<MotionEasing, string> = {
  smooth: 'cubic-bezier(.2,.7,.2,1)', linear: 'linear', spring: 'cubic-bezier(.34,1.56,.64,1)', 'ease-in': 'cubic-bezier(.5,0,.75,0)', 'ease-out': 'cubic-bezier(.25,1,.5,1)'
}

export const DEFAULT_MOTION_FX: MotionFx = { type: 'fade', speed: 'medium', durationMs: 600, delayMs: 0, easing: 'smooth', loop: false }

export function isMotionFx(x: unknown): x is MotionFx {
  if (typeof x !== 'object' || x === null) return false
  const m = x as Record<string, unknown>
  const int = (v: unknown, lo: number, hi: number) => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi
  return MOTION_TYPES.includes(m.type as MotionType) && ['slow', 'medium', 'fast', 'custom'].includes(m.speed as string) &&
    int(m.durationMs, 100, 10000) && int(m.delayMs, 0, 10000) && Object.keys(EASE).includes(m.easing as string) && typeof m.loop === 'boolean'
}
export function isTextMotion(x: unknown): x is TextMotion {
  if (typeof x !== 'object' || x === null || Array.isArray(x)) return false
  const t = x as Record<string, unknown>
  return Object.keys(t).every((k) => k === 'in' || k === 'out') && (t.in === undefined || isMotionFx(t.in)) && (t.out === undefined || isMotionFx(t.out))
}
/** A motion that actually does something (a missing one, or None both ways, is no motion). */
export const hasMotion = (m: TextMotion | null | undefined): m is TextMotion => !!m && ((!!m.in && m.in.type !== 'none') || (!!m.out && m.out.type !== 'none'))

export const unitOf = (t: MotionType): Unit => MOTIONS[t].unit

/**
 * The CSS `animation` for one piece of text: the whole block, or the n-th of `count` lines, words or letters. Pieces start one after
 * another so the whole effect takes `durationMs`. OUT plays the same movement backwards; an emphasis effect (Pulse, Shake…) leaves
 * with a fade. `loop` repeats an IN effect for as long as the slide shows.
 */
export function motionCss(fx: MotionFx, phase: 'in' | 'out', index = 0, count = 1): string | undefined {
  if (fx.type === 'none') return undefined
  const spec = MOTIONS[fx.type]
  const n = Math.max(1, count)
  // Each piece moves for a share of the time; they overlap so a long line does not crawl.
  const piece = spec.unit === 'block' ? fx.durationMs : fx.type === 'type-on' ? Math.max(30, fx.durationMs / n) : Math.max(120, (fx.durationMs * 2.2) / (n + 1.2))
  const step = spec.unit === 'block' || n === 1 ? 0 : (fx.durationMs - piece) / (n - 1)
  const order = phase === 'out' ? n - 1 - index : index
  const delay = Math.round(fx.delayMs + Math.max(0, step) * order)
  const kf = phase === 'out' && spec.emphasis ? 'tm-fade' : spec.kf
  const ease = fx.type === 'type-on' ? 'steps(1, end)' : EASE[fx.easing]
  const loop = phase === 'in' && fx.loop
  const iter = loop ? 'infinite' : '1'
  // Emphasis effects loop on visible text; everything else fills `both` so the text waits, hidden, for its turn.
  const dir = phase === 'out' ? 'reverse' : loop && !spec.emphasis ? 'alternate' : 'normal'
  return `${kf} ${Math.round(piece)}ms ${ease} ${delay}ms ${iter} ${dir} both`
}

/** How long OUT takes, all pieces included: the old words stay on screen that long. */
export const outDurationMs = (m: TextMotion | null | undefined): number => (m?.out && m.out.type !== 'none' ? m.out.delayMs + m.out.durationMs + 60 : 0)

/** The keyframes, carried by every window that draws slides (and the browser-source page). */
export const TEXT_MOTION_CSS = `
@keyframes tm-fade{from{opacity:0}to{opacity:1}}
@keyframes tm-slide-up{from{opacity:0;transform:translateY(18%)}to{opacity:1;transform:none}}
@keyframes tm-slide-down{from{opacity:0;transform:translateY(-18%)}to{opacity:1;transform:none}}
@keyframes tm-slide-left{from{opacity:0;transform:translateX(12%)}to{opacity:1;transform:none}}
@keyframes tm-slide-right{from{opacity:0;transform:translateX(-12%)}to{opacity:1;transform:none}}
@keyframes tm-zoom-in{from{opacity:0;transform:scale(.6)}to{opacity:1;transform:none}}
@keyframes tm-zoom-out{from{opacity:0;transform:scale(1.45)}to{opacity:1;transform:none}}
@keyframes tm-rise{from{opacity:0;transform:translateY(.7em)}to{opacity:1;transform:none}}
@keyframes tm-reveal{from{opacity:0;clip-path:inset(0 0 100% 0);transform:translateY(.4em)}to{opacity:1;clip-path:inset(0 0 0 0);transform:none}}
@keyframes tm-type{from{opacity:0}to{opacity:1}}
@keyframes tm-cascade{from{opacity:0;transform:translateY(-.8em) rotate(-8deg)}to{opacity:1;transform:none}}
@keyframes tm-pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.07)}}
@keyframes tm-shimmer{0%,100%{opacity:1;text-shadow:none}50%{opacity:.55;text-shadow:0 0 .35em currentColor}}
@keyframes tm-blur{from{opacity:0;filter:blur(14px)}to{opacity:1;filter:none}}
@keyframes tm-shake{0%,100%{transform:none}15%{transform:translateX(-3%)}30%{transform:translateX(3%)}45%{transform:translateX(-2%)}60%{transform:translateX(2%)}75%{transform:translateX(-1%)}}
@keyframes tm-bounce{0%{opacity:0;transform:scale(.3)}55%{opacity:1;transform:scale(1.08)}75%{transform:scale(.96)}100%{opacity:1;transform:none}}
@keyframes tm-roll{from{opacity:0;transform:translateX(-1.2em) rotate(-120deg)}to{opacity:1;transform:none}}
@keyframes tm-skate{from{opacity:0;transform:translateX(-25%) skewX(-24deg)}70%{transform:translateX(2%) skewX(6deg)}to{opacity:1;transform:none}}
@keyframes tm-clarify{from{opacity:0;filter:blur(8px);letter-spacing:.35em}to{opacity:1;filter:none}}
@keyframes tm-ascend{from{opacity:0;transform:translateY(90%) scale(.92)}to{opacity:1;transform:none}}
@keyframes tm-shift{from{opacity:0;transform:translateX(1.4em)}to{opacity:1;transform:none}}
@keyframes tm-merge{from{opacity:0;letter-spacing:.9em;filter:blur(2px)}to{opacity:1;filter:none}}
@keyframes tm-drop{0%{opacity:0;transform:translateY(-1.3em)}60%{opacity:1;transform:translateY(.12em)}100%{opacity:1;transform:none}}
@keyframes tm-flip{from{opacity:0;transform:perspective(600px) rotateX(-90deg)}to{opacity:1;transform:none}}
@keyframes tm-swing{0%{opacity:0;transform:rotate(-14deg)}60%{opacity:1;transform:rotate(5deg)}100%{opacity:1;transform:none}}
@keyframes tm-glow{0%,100%{text-shadow:0 0 0 transparent}50%{text-shadow:0 0 .25em currentColor,0 0 .7em currentColor}}
@keyframes tm-wipe{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 0 0 0)}}
.tm-u{display:inline-block;white-space:pre}
.tm-l{display:block}
`
