/**
 * Built-in motion loops: moving backgrounds drawn by the app itself (no video files), so they cost nothing to ship,
 * look sharp at any resolution, never stutter on a slow computer, and loop forever without a visible seam.
 *
 * Each loop is soft light shapes drifting over a gradient, plus an optional effect (stars, light rays, waves, embers).
 * Everything moves with transforms and opacity only, which the graphics card handles without touching the slide text.
 * The same HTML is used by the audience screen, the second screen, the operator previews and the OBS / vMix page.
 */

export type MotionEffect = 'none' | 'cuedeck' | 'stars' | 'rays' | 'waves' | 'embers' | 'bokeh' | 'ribbons' | 'dust' | 'grid' | 'streaks' | 'rings' | 'clouds' | 'lattice' | 'leaks' | 'snow' | 'kaleido' | 'shimmer'
type Anim = 'drift1' | 'drift2' | 'drift3' | 'orbit' | 'pulse'
interface Blob { color: string; size: number; x: number; y: number; anim: Anim; sec: number; delay?: number; opacity?: number }
export interface MotionLoop { id: string; name: string; mood: string; base: [string, string, number]; blobs: Blob[]; effect: MotionEffect; effectColor?: string; effectColor2?: string }

const b = (color: string, size: number, x: number, y: number, anim: Anim, sec: number, delay = 0, opacity = 0.9): Blob => ({ color, size, x, y, anim, sec, delay, opacity })

export const MOTION_LOOPS: MotionLoop[] = [
  // The CueDeck slide background: a warm light in the middle, a soft blue halo and thin rings that breathe, on deep navy.
  { id: 'cuedeck', name: 'CueDeck', mood: 'Signature', base: ['#0a0f16', '#0c121a', 180], effect: 'cuedeck', effectColor: '#3f6488', effectColor2: '#f08a4b',
    blobs: [b('#1a3550', 80, 50, 50, 'pulse', 16, 0, 0.5), b('#6a4a42', 36, 50, 50, 'pulse', 10, -3, 0.75)] },
  { id: 'sunset-horizon', name: 'Sunset Horizon', mood: 'Warm', base: ['#2b1055', '#d1495b', 160], effect: 'none', blobs: [b('#ff9a3c', 70, 20, 80, 'drift1', 26), b('#ff5e62', 60, 80, 70, 'drift2', 31), b('#7b2ff7', 65, 60, 15, 'drift3', 37)] },
  { id: 'emerald-mesh', name: 'Emerald Mesh', mood: 'Fresh', base: ['#03211c', '#0b5d4b', 135], effect: 'none', blobs: [b('#19c98a', 60, 25, 30, 'drift2', 28), b('#0fb5ae', 70, 75, 70, 'drift1', 34), b('#a3e635', 40, 70, 20, 'orbit', 42, 0, 0.55)] },
  { id: 'ocean-depths', name: 'Ocean Depths', mood: 'Calm', base: ['#020b1f', '#0a3d62', 180], effect: 'waves', effectColor: '#4fc3f7', blobs: [b('#1e88e5', 75, 30, 60, 'drift1', 36), b('#00acc1', 60, 75, 40, 'drift3', 30, -8)] },
  { id: 'aurora', name: 'Aurora', mood: 'Majestic', base: ['#030712', '#0b1d2a', 180], effect: 'stars', effectColor: '#ffffff', blobs: [b('#22d3a0', 80, 30, 25, 'drift2', 22, 0, 0.7), b('#8b5cf6', 70, 70, 30, 'drift1', 27, -5, 0.7), b('#38bdf8', 55, 50, 15, 'orbit', 33, 0, 0.5)] },
  { id: 'royal-velvet', name: 'Royal Velvet', mood: 'Regal', base: ['#1a0533', '#3b0a57', 150], effect: 'bokeh', effectColor: '#f5c542', blobs: [b('#7c3aed', 70, 25, 70, 'drift1', 32), b('#c026d3', 55, 80, 30, 'drift3', 38), b('#f5c542', 35, 60, 75, 'pulse', 14, 0, 0.45)] },
  { id: 'midnight-stars', name: 'Midnight Stars', mood: 'Quiet', base: ['#02030a', '#0f172a', 180], effect: 'stars', effectColor: '#e2e8f0', blobs: [b('#1e3a8a', 70, 50, 90, 'drift2', 45, 0, 0.6), b('#312e81', 55, 15, 20, 'drift1', 50, 0, 0.5)] },
  { id: 'golden-hour', name: 'Golden Hour', mood: 'Hopeful', base: ['#3a1c00', '#b45309', 170], effect: 'rays', effectColor: '#fde68a', blobs: [b('#f59e0b', 70, 50, 20, 'pulse', 12), b('#fb923c', 60, 20, 80, 'drift2', 30), b('#fcd34d', 45, 85, 70, 'drift3', 35, 0, 0.6)] },
  { id: 'crimson-grace', name: 'Crimson Grace', mood: 'Reverent', base: ['#1f0306', '#5c0a14', 160], effect: 'bokeh', effectColor: '#fca5a5', blobs: [b('#b91c1c', 70, 30, 40, 'drift1', 30), b('#e11d48', 55, 75, 75, 'drift2', 36), b('#7f1d1d', 60, 80, 15, 'orbit', 44)] },
  { id: 'morning-mist', name: 'Morning Mist', mood: 'Gentle', base: ['#334155', '#64748b', 180], effect: 'none', blobs: [b('#cbd5e1', 70, 25, 70, 'drift1', 40, 0, 0.55), b('#94a3b8', 65, 75, 30, 'drift2', 46, 0, 0.6), b('#e2e8f0', 45, 60, 85, 'drift3', 38, 0, 0.4)] },
  { id: 'heavenly-light', name: 'Heavenly Light', mood: 'Glory', base: ['#0b1d3a', '#335c99', 180], effect: 'rays', effectColor: '#ffffff', blobs: [b('#e0f2fe', 55, 50, 5, 'pulse', 10, 0, 0.75), b('#60a5fa', 70, 20, 80, 'drift2', 34), b('#a5b4fc', 60, 85, 75, 'drift1', 39, 0, 0.6)] },
  { id: 'deep-space', name: 'Deep Space', mood: 'Wonder', base: ['#05010f', '#120626', 135], effect: 'stars', effectColor: '#f5d0fe', blobs: [b('#7e22ce', 60, 30, 35, 'drift3', 40, 0, 0.65), b('#db2777', 50, 70, 65, 'drift1', 44, 0, 0.5), b('#2563eb', 55, 80, 20, 'orbit', 52, 0, 0.45)] },
  { id: 'calm-waters', name: 'Calm Waters', mood: 'Peace', base: ['#022c3a', '#0e7490', 180], effect: 'waves', effectColor: '#a5f3fc', blobs: [b('#06b6d4', 65, 70, 30, 'drift2', 32), b('#0ea5e9', 60, 25, 65, 'drift1', 38, 0, 0.7)] },
  { id: 'lavender-fields', name: 'Lavender Fields', mood: 'Soft', base: ['#2e1065', '#6d28d9', 160], effect: 'bokeh', effectColor: '#ede9fe', blobs: [b('#a78bfa', 65, 25, 30, 'drift1', 33), b('#f0abfc', 50, 75, 70, 'drift3', 37, 0, 0.6), b('#c4b5fd', 55, 60, 10, 'drift2', 41, 0, 0.5)] },
  { id: 'warm-embers', name: 'Warm Embers', mood: 'Intimate', base: ['#120400', '#3b1100', 180], effect: 'embers', effectColor: '#fdba74', blobs: [b('#ea580c', 65, 50, 100, 'pulse', 9, 0, 0.7), b('#9a3412', 70, 20, 60, 'drift2', 34, 0, 0.6)] },
  { id: 'glacier', name: 'Glacier', mood: 'Clear', base: ['#0c2340', '#1e5a8c', 160], effect: 'none', blobs: [b('#bae6fd', 60, 20, 25, 'drift1', 35, 0, 0.6), b('#e0f2fe', 50, 80, 75, 'drift2', 40, 0, 0.5), b('#38bdf8', 65, 70, 20, 'drift3', 30, 0, 0.55)] },
  { id: 'forest-canopy', name: 'Forest Canopy', mood: 'Grounded', base: ['#03140b', '#14532d', 180], effect: 'rays', effectColor: '#d9f99d', blobs: [b('#16a34a', 65, 30, 70, 'drift1', 36), b('#65a30d', 50, 75, 20, 'drift2', 31, 0, 0.6)] },
  { id: 'rose-dawn', name: 'Rose Dawn', mood: 'Joyful', base: ['#3b0d2a', '#be5a7a', 165], effect: 'bokeh', effectColor: '#fff1f2', blobs: [b('#fb7185', 65, 25, 70, 'drift2', 30), b('#fdba74', 55, 75, 25, 'drift1', 35, 0, 0.7), b('#f9a8d4', 50, 60, 85, 'orbit', 42, 0, 0.55)] },
  { id: 'holy-fire', name: 'Holy Fire', mood: 'Powerful', base: ['#1a0300', '#4a0d00', 180], effect: 'embers', effectColor: '#fde047', blobs: [b('#f97316', 70, 50, 95, 'pulse', 6), b('#dc2626', 60, 20, 80, 'drift3', 18, 0, 0.75), b('#facc15', 45, 80, 85, 'drift1', 15, 0, 0.6)] },
  { id: 'graphite-flow', name: 'Graphite Flow', mood: 'Neutral', base: ['#0b0d12', '#1f2430', 160], effect: 'none', blobs: [b('#475569', 70, 25, 30, 'drift1', 40, 0, 0.55), b('#334155', 65, 75, 70, 'drift2', 46, 0, 0.6), b('#64748b', 40, 60, 15, 'drift3', 50, 0, 0.35)] },
  { id: 'cross-of-light', name: 'Cross of Light', mood: 'Worship', base: ['#060b1a', '#14213d', 180], effect: 'rays', effectColor: '#fef3c7', blobs: [b('#fde68a', 45, 50, 45, 'pulse', 8, 0, 0.55), b('#1d4ed8', 70, 15, 85, 'drift2', 38, 0, 0.6), b('#7c3aed', 60, 85, 85, 'drift1', 42, 0, 0.5)] },
  // Motion graphics in the style of professional worship packs: ribbons, particles, grids, streaks, halos, clouds, light leaks…
  { id: 'silk-ribbons', name: 'Silk Ribbons', mood: 'Flowing', base: ['#07051a', '#1a1450', 160], effect: 'ribbons', effectColor: '#8b5cf6', effectColor2: '#22d3ee', blobs: [b('#4c1d95', 70, 25, 60, 'drift1', 40, 0, 0.5), b('#0e7490', 60, 80, 35, 'drift2', 44, 0, 0.45)] },
  { id: 'golden-dust', name: 'Golden Dust', mood: 'Elegant', base: ['#040302', '#1c1305', 180], effect: 'dust', effectColor: '#fcd34d', effectColor2: '#fff7d6', blobs: [b('#a16207', 70, 50, 85, 'pulse', 14, 0, 0.35), b('#78350f', 60, 15, 20, 'drift2', 40, 0, 0.35)] },
  { id: 'neon-grid', name: 'Neon Grid', mood: 'Youth', base: ['#0b0221', '#2d0a4e', 180], effect: 'grid', effectColor: '#e879f9', effectColor2: '#22d3ee', blobs: [b('#c026d3', 80, 50, 55, 'pulse', 10, 0, 0.45), b('#0891b2', 55, 15, 15, 'drift1', 36, 0, 0.35)] },
  { id: 'light-streaks', name: 'Light Streaks', mood: 'Energy', base: ['#020617', '#0c1a3a', 180], effect: 'streaks', effectColor: '#7dd3fc', effectColor2: '#e0f2fe', blobs: [b('#1d4ed8', 70, 30, 50, 'drift2', 30, 0, 0.5), b('#0ea5e9', 50, 80, 60, 'drift1', 26, 0, 0.4)] },
  { id: 'halo-rings', name: 'Halo Rings', mood: 'Holy', base: ['#05070f', '#1e1b4b', 180], effect: 'rings', effectColor: '#fde68a', blobs: [b('#fde68a', 35, 50, 50, 'pulse', 9, 0, 0.45), b('#4338ca', 70, 20, 80, 'drift2', 40, 0, 0.45)] },
  { id: 'soft-clouds', name: 'Soft Clouds', mood: 'Heavenly', base: ['#1e3a8a', '#7dd3fc', 180], effect: 'clouds', effectColor: '#ffffff', blobs: [b('#fef9c3', 50, 75, 10, 'pulse', 16, 0, 0.5), b('#bfdbfe', 70, 20, 70, 'drift2', 50, 0, 0.4)] },
  { id: 'prism-lattice', name: 'Prism Lattice', mood: 'Modern', base: ['#031b1f', '#0f4c5c', 150], effect: 'lattice', effectColor: '#5eead4', blobs: [b('#14b8a6', 65, 30, 40, 'drift1', 34, 0, 0.5), b('#6366f1', 55, 80, 70, 'drift3', 40, 0, 0.45)] },
  { id: 'light-leaks', name: 'Light Leaks', mood: 'Cinematic', base: ['#120703', '#2b0f05', 170], effect: 'leaks', effectColor: '#fb923c', effectColor2: '#fde047', blobs: [b('#9a3412', 70, 25, 70, 'drift2', 36, 0, 0.45), b('#be185d', 55, 85, 30, 'drift1', 42, 0, 0.35)] },
  { id: 'winter-snow', name: 'Winter Snow', mood: 'Christmas', base: ['#0b1531', '#1e3a5f', 180], effect: 'snow', effectColor: '#ffffff', blobs: [b('#3b82f6', 70, 50, 100, 'drift2', 44, 0, 0.35), b('#dbeafe', 40, 80, 20, 'pulse', 18, 0, 0.25)] },
  { id: 'stained-glass', name: 'Stained Glass', mood: 'Sacred', base: ['#0b0612', '#1b0f2e', 180], effect: 'kaleido', effectColor: '#be123c', effectColor2: '#1d4ed8', blobs: [b('#f59e0b', 40, 50, 50, 'pulse', 12, 0, 0.35)] },
  { id: 'cosmic-nebula', name: 'Cosmic Nebula', mood: 'Creation', base: ['#03010a', '#0d0623', 160], effect: 'stars', effectColor: '#ffffff', blobs: [b('#c026d3', 75, 30, 45, 'drift1', 48, 0, 0.55), b('#0d9488', 70, 75, 55, 'drift2', 52, -10, 0.5), b('#f97316', 40, 60, 20, 'drift3', 60, 0, 0.35)] },
  { id: 'gold-shimmer', name: 'Gold Shimmer', mood: 'Celebration', base: ['#060403', '#1a1206', 180], effect: 'shimmer', effectColor: '#fbbf24', effectColor2: '#fff7d6', blobs: [b('#b45309', 65, 50, 60, 'pulse', 12, 0, 0.4)] },
  { id: 'easter-sunrise', name: 'Easter Sunrise', mood: 'Resurrection', base: ['#1e1b4b', '#f59e0b', 175], effect: 'rays', effectColor: '#fff7d6', blobs: [b('#fde68a', 60, 50, 95, 'pulse', 10, 0, 0.75), b('#fb7185', 60, 15, 70, 'drift2', 34, 0, 0.5), b('#a78bfa', 55, 85, 25, 'drift1', 40, 0, 0.45)] }
]

export const isMotionId = (x: unknown): x is string => typeof x === 'string' && MOTION_LOOPS.some((m) => m.id === x)
export const motionLoop = (id: string): MotionLoop | undefined => MOTION_LOOPS.find((m) => m.id === id)

/** Keyframes shared by every loop. Each one returns to where it started, so the loop never jumps. */
export const MOTION_CSS = `
@keyframes ml-drift1{0%,100%{transform:translate(0,0) scale(1)}33%{transform:translate(8%,-6%) scale(1.12)}66%{transform:translate(-6%,5%) scale(.92)}}
@keyframes ml-drift2{0%,100%{transform:translate(0,0) scale(1.05)}50%{transform:translate(-10%,7%) scale(.9)}}
@keyframes ml-drift3{0%,100%{transform:translate(0,0) rotate(0deg)}25%{transform:translate(6%,6%) rotate(20deg)}75%{transform:translate(-7%,-4%) rotate(-15deg)}}
@keyframes ml-orbit{from{transform:rotate(0deg) translateX(12%) rotate(0deg)}to{transform:rotate(360deg) translateX(12%) rotate(-360deg)}}
@keyframes ml-pulse{0%,100%{transform:scale(.85);opacity:.55}50%{transform:scale(1.15);opacity:1}}
@keyframes ml-twinkle{0%,100%{opacity:.25}50%{opacity:.9}}
@keyframes ml-rays{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}
@keyframes ml-wave{from{transform:translateX(0)}to{transform:translateX(-50%)}}
@keyframes ml-rise{from{transform:translateY(0)}to{transform:translateY(-50%)}}
@keyframes ml-fall{from{transform:translateY(-50%)}to{transform:translateY(0)}}
@keyframes ml-ring{0%{transform:scale(.15);opacity:0}15%{opacity:.75}100%{transform:scale(1.9);opacity:0}}
@keyframes ml-breathe{0%,100%{transform:scale(1);opacity:var(--o)}50%{transform:scale(1.035);opacity:calc(var(--o) * .55)}}
@keyframes ml-grid{from{background-position:0 0}to{background-position:0 64px}}
@keyframes ml-sweep{0%,100%{transform:translateX(-70%) rotate(-20deg);opacity:0}45%{opacity:.85}55%{opacity:.85}90%{transform:translateX(70%) rotate(-20deg);opacity:0}}
.ml-still *{animation-play-state:paused!important}
`

/** A soft round light. Its size is a share of the screen width; margins in % are also of the width, so it stays round and centred. */
const blobCss = (o: Blob): string => {
  const half = o.size / 2
  return `position:absolute;left:${o.x - half}%;top:${o.y}%;width:${o.size}%;aspect-ratio:1;margin-top:-${half}%;` +
    `background:radial-gradient(circle,${o.color} 0%,${o.color}99 25%,transparent 68%);opacity:${o.opacity ?? 0.9};` +
    `animation:ml-${o.anim} ${o.sec}s ease-in-out ${o.delay ?? 0}s infinite;will-change:transform`
}

/** A field of small dots at fixed places (stable between renders, so nothing jumps when the slide changes). */
function dots(color: string, n: number, seed: number, maxPx: number): string {
  let s = seed
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280)
  const parts: string[] = []
  for (let i = 0; i < n; i++) parts.push(`radial-gradient(circle at ${(rnd() * 100).toFixed(1)}% ${(rnd() * 100).toFixed(1)}%,${color} 0,${color} ${(0.6 + rnd() * maxPx).toFixed(1)}px,transparent ${(1.6 + rnd() * maxPx).toFixed(1)}px)`)
  return parts.join(',')
}

function effectCss(m: MotionLoop): string[] {
  const c = m.effectColor ?? '#ffffff'
  switch (m.effect) {
    case 'stars':
      return [`position:absolute;inset:0;background:${dots(c, 70, 7, 1.4)};animation:ml-twinkle 6s ease-in-out infinite`,
        `position:absolute;inset:0;background:${dots(c, 50, 31, 1)};animation:ml-twinkle 9s ease-in-out 3s infinite`]
    case 'bokeh':
      return [`position:absolute;inset:-10%;background:${dots(c + '55', 18, 13, 26)};animation:ml-drift2 40s ease-in-out infinite`]
    case 'rays':
      return [`position:absolute;left:50%;top:-60%;width:160%;aspect-ratio:1;margin-left:-80%;opacity:.16;` +
        `background:repeating-conic-gradient(from 0deg,${c} 0deg 4deg,transparent 4deg 18deg);` +
        `-webkit-mask-image:radial-gradient(circle,#000 0%,transparent 62%);mask-image:radial-gradient(circle,#000 0%,transparent 62%);animation:ml-rays 120s linear infinite`]
    case 'waves':
      return [0, 1, 2].map((i) => `position:absolute;left:0;bottom:${-8 + i * 7}%;width:200%;height:${34 - i * 6}%;opacity:${0.18 - i * 0.04};` +
        `background:radial-gradient(ellipse 25% 60% at 25% 100%,${c} 0,transparent 70%),radial-gradient(ellipse 25% 60% at 75% 100%,${c} 0,transparent 70%);` +
        `animation:ml-wave ${22 + i * 9}s linear infinite${i % 2 ? ' reverse' : ''}`)
    case 'embers':
      return [`position:absolute;left:0;top:0;width:100%;height:200%;background:${dots(c, 40, 19, 2.2)};opacity:.75;animation:ml-rise 18s linear infinite`,
        `position:absolute;left:0;top:0;width:100%;height:200%;background:${dots(c, 25, 47, 3)};opacity:.5;animation:ml-rise 27s linear infinite`]
    case 'ribbons': {
      // Wide soft arcs: thick ellipse edges, blurred, turning slowly against each other.
      const c2 = m.effectColor2 ?? c
      return [0, 1, 2, 3].map((i) => `position:absolute;left:-35%;top:${8 + i * 14}%;width:170%;height:${70 - i * 8}%;border-radius:50%;` +
        `border:${2.2 + i * 0.6}vw solid transparent;border-top-color:${i % 2 ? c2 : c};border-left-color:${i % 2 ? c : c2}66;filter:blur(${10 + i * 5}px);opacity:${0.55 - i * 0.07};` +
        `animation:ml-rays ${70 + i * 25}s linear infinite${i % 2 ? ' reverse' : ''}`)
    }
    case 'dust':
    case 'shimmer': {
      // Tiny particles drifting upward; the pattern repeats every half of the layer, so the loop has no seam.
      const c2 = m.effectColor2 ?? c
      const field = (col: string, n: number, seed: number, px: number, sec: number, op: number) =>
        `position:absolute;left:0;top:0;width:100%;height:200%;background:${dots(col, n, seed, px)};background-size:100% 50%;background-repeat:repeat-y;opacity:${op};animation:ml-rise ${sec}s linear infinite`
      const twinkle = m.effect === 'shimmer'
        ? [`position:absolute;inset:0;background:${dots(c2, 28, 71, 3.5)};animation:ml-twinkle 3.5s ease-in-out infinite`, `position:absolute;inset:0;background:${dots(c, 24, 83, 4)};animation:ml-twinkle 5s ease-in-out 1.7s infinite`]
        : []
      return [field(c, 60, 23, 1.6, 60, 0.7), field(c2, 35, 59, 1, 90, 0.5), field(c, 18, 97, 2.6, 45, 0.45), ...twinkle]
    }
    case 'snow':
      return [
        `position:absolute;left:0;top:0;width:100%;height:200%;background:${dots(c, 70, 5, 2)};background-size:100% 50%;background-repeat:repeat-y;opacity:.85;animation:ml-fall 26s linear infinite`,
        `position:absolute;left:-5%;top:0;width:110%;height:200%;background:${dots(c, 40, 41, 3.4)};background-size:100% 50%;background-repeat:repeat-y;opacity:.6;filter:blur(1px);animation:ml-fall 17s linear infinite`,
        `position:absolute;left:0;top:0;width:100%;height:200%;background:${dots(c, 25, 77, 5)};background-size:100% 50%;background-repeat:repeat-y;opacity:.35;filter:blur(2px);animation:ml-fall 11s linear infinite`
      ]
    case 'grid': {
      // A glowing floor running towards the viewer, under a soft horizon.
      const c2 = m.effectColor2 ?? c
      return [
        `position:absolute;left:-50%;top:52%;width:200%;height:90%;transform:perspective(300px) rotateX(62deg);transform-origin:50% 0;` +
        `background-image:linear-gradient(${c}cc 2px,transparent 2px),linear-gradient(90deg,${c2}aa 2px,transparent 2px);background-size:64px 64px;` +
        `-webkit-mask-image:linear-gradient(to bottom,transparent,#000 35%);mask-image:linear-gradient(to bottom,transparent,#000 35%);animation:ml-grid 1.6s linear infinite`,
        `position:absolute;left:0;top:44%;width:100%;height:16%;background:radial-gradient(ellipse 60% 50% at 50% 50%,${c}88,transparent 70%);filter:blur(8px)`
      ]
    }
    case 'streaks': {
      const c2 = m.effectColor2 ?? c
      const lines = (col: string, n: number, seed: number) => {
        let s = seed
        const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280)
        return Array.from({ length: n }, () => `radial-gradient(ellipse ${(4 + rnd() * 10).toFixed(1)}% ${(0.18 + rnd() * 0.25).toFixed(2)}% at ${(rnd() * 100).toFixed(1)}% ${(rnd() * 100).toFixed(1)}%,${col},transparent)`).join(',')
      }
      return [
        `position:absolute;left:0;top:0;width:200%;height:100%;background:${lines(c, 26, 3)};background-size:50% 100%;background-repeat:repeat-x;opacity:.9;animation:ml-wave 7s linear infinite`,
        `position:absolute;left:0;top:0;width:200%;height:100%;background:${lines(c2, 18, 37)};background-size:50% 100%;background-repeat:repeat-x;opacity:.55;filter:blur(1px);animation:ml-wave 12s linear infinite`
      ]
    }
    case 'cuedeck': {
      // Three thin rings round the centre (as on the CueDeck slide background), breathing slowly out of step, and a faint ripple.
      const ring = (d: number, o: number, sec: number, delay: number, glow: boolean) => `position:absolute;left:50%;top:50%;width:${d}%;aspect-ratio:1;margin-left:-${d / 2}%;margin-top:-${d / 2}%;border-radius:50%;` +
        `border:1.5px solid ${c};--o:${o};opacity:${o};${glow ? `box-shadow:0 0 24px ${c}55,inset 0 0 24px ${c}33;` : ''}animation:ml-breathe ${sec}s ease-in-out ${delay}s infinite`
      return [ring(31.25, 0.75, 9, 0, true), ring(48.96, 0.4, 12, -4, false), ring(68.75, 0.2, 15, -8, false),
        `position:absolute;left:50%;top:50%;width:31.25%;aspect-ratio:1;margin-left:-15.625%;margin-top:-15.625%;border-radius:50%;border:1px solid ${c};opacity:0;animation:ml-ring 18s ease-out infinite`]
    }
    case 'rings':
      return [0, 1, 2, 3].map((i) => `position:absolute;left:50%;top:50%;width:70%;aspect-ratio:1;margin-left:-35%;margin-top:-35%;border-radius:50%;` +
        `border:${2 + (i % 2)}px solid ${c};box-shadow:0 0 30px ${c}88,inset 0 0 30px ${c}44;opacity:0;animation:ml-ring 12s ease-out ${-i * 3}s infinite`)
    case 'clouds':
      return [0, 1].map((i) => {
        let s = 11 + i * 29
        const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280)
        const puffs = Array.from({ length: 9 }, () => `radial-gradient(ellipse ${(10 + rnd() * 14).toFixed(1)}% ${(6 + rnd() * 8).toFixed(1)}% at ${(rnd() * 100).toFixed(1)}% ${(15 + rnd() * 70).toFixed(1)}%,${c}${i ? '99' : 'cc'},transparent 70%)`).join(',')
        return `position:absolute;left:0;top:${i * 8}%;width:200%;height:100%;background:${puffs};background-size:50% 100%;background-repeat:repeat-x;filter:blur(${14 + i * 10}px);opacity:${0.8 - i * 0.25};animation:ml-wave ${150 + i * 70}s linear infinite`
      })
    case 'lattice':
      return [`position:absolute;left:-50%;top:-50%;width:200%;height:200%;opacity:.22;` +
        `background:repeating-linear-gradient(60deg,${c} 0 1.5px,transparent 1.5px 70px),repeating-linear-gradient(-60deg,${c} 0 1.5px,transparent 1.5px 70px),repeating-linear-gradient(0deg,${c} 0 1.5px,transparent 1.5px 60.6px);` +
        `-webkit-mask-image:radial-gradient(circle,#000 10%,transparent 55%);mask-image:radial-gradient(circle,#000 10%,transparent 55%);animation:ml-rays 240s linear infinite`]
    case 'leaks': {
      const c2 = m.effectColor2 ?? c
      return [0, 1, 2].map((i) => `position:absolute;left:-20%;top:-30%;width:${70 - i * 10}%;height:160%;` +
        `background:linear-gradient(90deg,transparent,${i % 2 ? c2 : c}bb 45%,${i % 2 ? c : c2}88 55%,transparent);filter:blur(40px);mix-blend-mode:screen;` +
        `animation:ml-sweep ${16 + i * 7}s ease-in-out ${-i * 6}s infinite`)
    }
    case 'kaleido': {
      const c2 = m.effectColor2 ?? c
      return [`position:absolute;left:50%;top:50%;width:160%;aspect-ratio:1;margin-left:-80%;margin-top:-80%;opacity:.5;` +
        `background:conic-gradient(from 0deg,${c},#f59e0b,${c2},#059669,${c},#7c3aed,${c2},${c});filter:blur(30px);animation:ml-rays 90s linear infinite`,
      `position:absolute;left:50%;top:50%;width:160%;aspect-ratio:1;margin-left:-80%;margin-top:-80%;opacity:.25;` +
        `background:repeating-conic-gradient(from 0deg,#000 0deg 1.2deg,transparent 1.2deg 15deg);animation:ml-rays 160s linear infinite reverse`]
    }
    default:
      return []
  }
}

/** The loop as styles: the backdrop, then each moving layer. Built only from the presets above, never from user text. */
export function motionLayers(id: string): { root: string; layers: string[] } | null {
  const m = motionLoop(id)
  if (!m) return null
  const [a, c, angle] = m.base
  return { root: `position:absolute;inset:0;overflow:hidden;background:linear-gradient(${angle}deg,${a},${c})`, layers: [...m.blobs.map(blobCss), ...effectCss(m)] }
}

/**
 * The loop as static HTML (built only from the presets above, never from user text). `still` freezes it, for thumbnails and
 * the operator's monitors, so the operator window never spends effort animating what only the projector needs to move.
 */
export function motionHtml(id: string, still = false): string {
  const l = motionLayers(id)
  if (!l) return ''
  return `<div class="ml-root${still ? ' ml-still' : ''}" style="${l.root}">${l.layers.map((x) => `<div style="${x}"></div>`).join('')}</div>`
}
