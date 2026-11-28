import type { CountdownAnimation } from './types'

/** The ways the countdown's time can move, in the order the editor offers them. */
export const COUNTDOWN_FX: { id: CountdownAnimation; name: string; hint: string }[] = [
  { id: 'none', name: 'None', hint: 'The time stays still.' },
  { id: 'ring', name: 'Progress ring', hint: 'A ring around the time empties as it counts down.' },
  { id: 'pulse', name: 'Pulse', hint: 'A soft swell every second.' },
  { id: 'heartbeat', name: 'Heartbeat', hint: 'A double beat every second, like a heart.' },
  { id: 'tick', name: 'Tick', hint: 'Each new second drops gently into place.' },
  { id: 'flip', name: 'Flip', hint: 'Each new second flips in, like a flip clock.' },
  { id: 'glow', name: 'Glow', hint: 'A slow glow in the text color.' },
  { id: 'breathe', name: 'Breathe', hint: 'A calm, slow rise and fall.' },
  { id: 'bounce', name: 'Bounce', hint: 'Each new second drops in with a little bounce.' },
  { id: 'zoom', name: 'Zoom', hint: 'Each new second zooms in from larger.' },
  { id: 'slide', name: 'Slide up', hint: 'Each new second slides up into place.' },
  { id: 'blur', name: 'Focus', hint: 'Each new second comes into focus from a soft blur.' },
  { id: 'swing', name: 'Swing', hint: 'Each new second swings in, like a sign on a hinge.' },
  { id: 'neon', name: 'Neon', hint: 'A bright neon glow that flickers now and then.' },
  { id: 'float', name: 'Float', hint: 'The time drifts gently up and down.' },
  { id: 'rainbow', name: 'Colour shift', hint: 'The time slowly moves through the colours.' }
]

/** Animations that play once on every new second (the element is redrawn each second); the others run on a loop. */
export const PER_SECOND: CountdownAnimation[] = ['pulse', 'heartbeat', 'tick', 'flip', 'bounce', 'zoom', 'slide', 'blur', 'swing']

/** How much of the ring is left: the share of the duration still to go, or the seconds left in this minute for target time and clock. */
export function ringFraction(mode: 'duration' | 'toTime' | 'clock', ms: number, durationSec: number, now: number): number {
  if (mode === 'duration') return Math.max(0, Math.min(1, ms / (durationSec * 1000)))
  if (mode === 'toTime') return ms <= 0 ? 0 : ((ms - 1) % 60000) / 60000
  return 1 - (now % 60000) / 60000
}

/** Whether the last-ten-seconds alert is on: a countdown (not the clock) with 0 < time left ≤ 10 s. */
export const inFinalSeconds = (mode: 'duration' | 'toTime' | 'clock', ms: number): boolean => mode !== 'clock' && ms > 0 && ms <= 10_000

/** Keyframes for the countdown, carried by the countdown itself so every window (audience, stage, previews) has them. */
export const COUNTDOWN_CSS = `
@keyframes cd-pulse { 0% { transform: scale(1.06); opacity: .85; } 100% { transform: scale(1); opacity: 1; } }
@keyframes cd-heartbeat { 0% { transform: scale(1); } 14% { transform: scale(1.09); } 28% { transform: scale(1); } 42% { transform: scale(1.06); } 70%, 100% { transform: scale(1); } }
@keyframes cd-tick { 0% { transform: translateY(-.08em); opacity: .35; } 60% { transform: translateY(.01em); opacity: 1; } 100% { transform: none; opacity: 1; } }
@keyframes cd-flip { 0% { transform: perspective(8em) rotateX(-75deg); opacity: .2; } 100% { transform: none; opacity: 1; } }
@keyframes cd-glow { 0%, 100% { text-shadow: 0 0 .04em currentColor; } 50% { text-shadow: 0 0 .12em currentColor, 0 0 .4em currentColor; } }
@keyframes cd-breathe { 0%, 100% { transform: scale(.985); opacity: .82; } 50% { transform: scale(1.025); opacity: 1; } }
@keyframes cd-alert { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.12); } }
.cd-pulse { animation: cd-pulse .6s ease-out both; }
.cd-heartbeat { animation: cd-heartbeat 1s ease-in-out both; }
.cd-tick { animation: cd-tick .45s cubic-bezier(.2,.8,.3,1) both; }
.cd-flip { animation: cd-flip .4s cubic-bezier(.2,.8,.3,1) both; transform-origin: 50% 50%; }
.cd-glow { animation: cd-glow 2.2s ease-in-out infinite; }
.cd-breathe { animation: cd-breathe 4s ease-in-out infinite; }
.cd-alert { animation: cd-alert .5s ease-in-out infinite; }
.cd-ring-arc { transition: stroke-dashoffset .3s linear; }
@keyframes cd-bounce { 0% { transform: translateY(-.25em); opacity: .3; } 55% { transform: translateY(.04em); opacity: 1; } 75% { transform: translateY(-.03em); } 100% { transform: none; } }
@keyframes cd-zoom { 0% { transform: scale(1.35); opacity: 0; } 100% { transform: scale(1); opacity: 1; } }
@keyframes cd-slide { 0% { transform: translateY(.45em); opacity: 0; } 100% { transform: none; opacity: 1; } }
@keyframes cd-blur { 0% { filter: blur(.12em); opacity: .4; transform: scale(1.04); } 100% { filter: none; opacity: 1; transform: none; } }
@keyframes cd-swing { 0% { transform: perspective(8em) rotateY(-60deg); opacity: .2; } 60% { transform: perspective(8em) rotateY(12deg); opacity: 1; } 100% { transform: none; } }
@keyframes cd-neon { 0%, 18%, 22%, 25%, 53%, 57%, 100% { text-shadow: 0 0 .03em #fff, 0 0 .08em currentColor, 0 0 .22em currentColor, 0 0 .5em currentColor; opacity: 1; } 20%, 24%, 55% { text-shadow: none; opacity: .82; } }
@keyframes cd-float { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-.06em); } }
@keyframes cd-rainbow { from { filter: hue-rotate(0deg); } to { filter: hue-rotate(360deg); } }
@keyframes cd-grad { 0% { background-position: 0% 50%; } 50% { background-position: 100% 50%; } 100% { background-position: 0% 50%; } }
.cd-bounce { animation: cd-bounce .55s cubic-bezier(.3,.7,.4,1) both; }
.cd-zoom { animation: cd-zoom .45s cubic-bezier(.2,.8,.3,1) both; }
.cd-slide { animation: cd-slide .45s cubic-bezier(.2,.8,.3,1) both; }
.cd-blur { animation: cd-blur .5s ease-out both; }
.cd-swing { animation: cd-swing .6s cubic-bezier(.2,.8,.3,1) both; transform-origin: 50% 50%; }
.cd-neon { animation: cd-neon 3.2s linear infinite; }
.cd-float { animation: cd-float 3.4s ease-in-out infinite; }
.cd-rainbow { animation: cd-rainbow 9s linear infinite; }
.cd-grad { background-size: 300% 300% !important; animation: cd-grad 18s ease-in-out infinite; }
@media (prefers-reduced-motion: reduce) { .cd-grad, .cd-rainbow, .cd-neon, .cd-float { animation: none; } }
`

/** The countdown background's colours as CSS: one colour, or a straight or round blend of two or three. */
export function countdownBackground(cd: { bgColor: string; bgColor2: string | null; bgGradient?: { type: 'linear' | 'radial'; angle: number; color3: string | null } }): string {
  if (!cd.bgColor2) return cd.bgColor
  const stops = [cd.bgColor, cd.bgColor2, cd.bgGradient?.color3].filter(Boolean).join(', ')
  return cd.bgGradient?.type === 'radial' ? `radial-gradient(circle at 50% 45%, ${stops})` : `linear-gradient(${cd.bgGradient?.angle ?? 135}deg, ${stops})`
}

/** Ready-made colour blends for the countdown background. */
export const GRADIENT_PRESETS: { name: string; colors: [string, string, string | null]; type?: 'linear' | 'radial'; angle?: number }[] = [
  { name: 'Midnight', colors: ['#0b1220', '#1e3a8a', null] },
  { name: 'Sunrise', colors: ['#ff7e5f', '#feb47b', '#ffd86f'], angle: 160 },
  { name: 'Ocean', colors: ['#0f2027', '#203a43', '#2c5364'] },
  { name: 'Royal', colors: ['#141e30', '#3a1c71', '#d76d77'], angle: 120 },
  { name: 'Forest', colors: ['#0b3d2e', '#1d6b4a', '#a8e063'], angle: 150 },
  { name: 'Ember', colors: ['#1f0b05', '#8e2400', '#ff8a00'], type: 'radial' },
  { name: 'Aurora', colors: ['#00c9a7', '#3b5bdb', '#8e44ad'], angle: 110 },
  { name: 'Rose', colors: ['#2b1331', '#c94b7c', '#f7b7a3'], angle: 145 },
  { name: 'Glow', colors: ['#3a0ca3', '#120024', null], type: 'radial' },
  { name: 'Slate', colors: ['#232526', '#414345', null], angle: 180 }
]
