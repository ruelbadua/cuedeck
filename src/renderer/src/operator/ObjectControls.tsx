import { useState } from 'react'
import { ART_STYLES, CUEDECK_COLORS, DEFAULT_FILL, seeded, SHAPES, type ArtSpec, type ArtStyle, type ElementFx, type Fill, type ShapeKind } from '@shared/design'
import type { SlideElement } from '@shared/types'
import { Chips, ColorInput, ed, Slider } from './EditorShell'
import { useMedia } from './mediaStore'

/** Effects that apply to any object: opacity, turn, blur, tone, shadow, glow, border, corners. Text objects also get an outline. */
export function FxControls({ el, onChange }: { el: SlideElement; onChange: (fx: ElementFx) => void }) {
  const fx = el.fx ?? {}
  const set = (p: ElementFx) => onChange({ ...fx, ...p })
  const isText = el.kind === 'text'
  const clipped = el.kind === 'shape' && (el.shape === 'triangle' || el.shape === 'diamond')
  return (
    <div className="flex flex-col gap-2.5">
      <Slider label="Opacity" value={fx.opacity ?? 100} min={5} max={100} step={5} unit="%" onChange={(v) => set({ opacity: v })} />
      <Slider label="Rotate" value={fx.rotate ?? 0} min={-180} max={180} step={5} unit="°" onChange={(v) => set({ rotate: v })} />
      <Slider label="Shadow" value={fx.shadow ?? 0} min={0} max={40} onChange={(v) => set({ shadow: v })} />
      <Slider label="Glow" value={fx.glow ?? 0} min={0} max={40} onChange={(v) => set({ glow: v })} />
      {(fx.glow ?? 0) > 0 && <ColorInput label="Glow color" value={fx.glowColor ?? '#ffffff'} onChange={(v) => set({ glowColor: v })} />}
      {isText && <Slider label="Outline" value={fx.outlineW ?? 0} min={0} max={12} onChange={(v) => set({ outlineW: v })} />}
      {isText && (fx.outlineW ?? 0) > 0 && <ColorInput label="Outline color" value={fx.outlineColor ?? '#000000'} onChange={(v) => set({ outlineColor: v })} />}
      {!isText && !clipped && <Slider label="Border" value={fx.borderW ?? 0} min={0} max={20} onChange={(v) => set({ borderW: v })} />}
      {!isText && !clipped && (fx.borderW ?? 0) > 0 && <ColorInput label="Border color" value={fx.borderColor ?? '#ffffff'} onChange={(v) => set({ borderColor: v })} />}
      {(el.kind === 'image' || el.kind === 'camera' || (el.kind === 'shape' && (el.shape === 'rounded' || el.shape === 'rect'))) && <Slider label="Corner roundness" value={fx.radius ?? (el.shape === 'rounded' ? 18 : 0)} min={0} max={50} unit="%" onChange={(v) => set({ radius: v })} />}
      {!isText && <Slider label="Blur" value={fx.blur ?? 0} min={0} max={24} unit=" px" onChange={(v) => set({ blur: v })} />}
      {!isText && <Slider label="Brightness" value={fx.brightness ?? 100} min={40} max={180} step={5} unit="%" onChange={(v) => set({ brightness: v })} />}
      {!isText && <label className="flex items-center gap-2 text-xs text-muted"><input type="checkbox" checked={!!fx.grayscale} onChange={(e) => set({ grayscale: e.target.checked })} /> Black and white</label>}
      <button className={ed.btn} onClick={() => onChange({})}>Remove all effects</button>
    </div>
  )
}

const FILL_TYPES: { id: Fill['type']; label: string }[] = [
  { id: 'solid', label: 'Color' }, { id: 'gradient', label: 'Gradient' }, { id: 'image', label: 'Picture' }, { id: 'video', label: 'Video' }, { id: 'camera', label: 'Camera' }
]

/** What fills a shape: a colour, a gradient, a picture, a video from the library, or the live camera. */
export function FillControls({ fill, onChange }: { fill: Fill | undefined; onChange: (f: Fill) => void }) {
  const f = fill ?? DEFAULT_FILL
  const library = useMedia((s) => s.library)
  const openPicker = useMedia((s) => s.openPicker)
  const change = (type: Fill['type']) => {
    if (type === f.type) return
    if (type === 'solid') onChange({ type: 'solid', color: f.type === 'gradient' ? f.from : '#3aa6ff' })
    else if (type === 'gradient') onChange(f.type === 'solid' ? { type: 'gradient', from: f.color, to: '#7c3aed', angle: 135 } : { ...DEFAULT_FILL })
    else if (type === 'camera') onChange({ type: 'camera' })
    else openPicker({ title: type === 'image' ? 'Choose a picture to fill the shape' : 'Choose a video to fill the shape', types: [type], onPick: (a) => onChange(type === 'image' ? { type: 'image', assetId: a.id, fit: 'cover' } : { type: 'video', assetId: a.id }) })
  }
  const asset = f.type === 'image' || f.type === 'video' ? library.find((a) => a.id === f.assetId) : undefined
  return (
    <div className="flex flex-col gap-2.5">
      <Chips label="Fill" value={f.type} options={FILL_TYPES} onChange={change} />
      {f.type === 'solid' && <ColorInput label="Color" value={f.color} onChange={(c) => onChange({ type: 'solid', color: c })} />}
      {f.type === 'gradient' && (
        <>
          <ColorInput label="From" value={f.from} onChange={(c) => onChange({ ...f, from: c })} />
          <ColorInput label="To" value={f.to} onChange={(c) => onChange({ ...f, to: c })} />
          <Slider label="Angle" value={f.angle} min={0} max={360} step={5} unit="°" onChange={(v) => onChange({ ...f, angle: v })} />
        </>
      )}
      {(f.type === 'image' || f.type === 'video') && (
        <div className="flex items-center gap-2 text-xs text-muted">
          <span className="min-w-0 flex-1 truncate text-ink">{asset ? asset.name : 'File removed from the library'}</span>
          <button className={ed.btn} onClick={() => openPicker({ title: 'Choose a file', types: [f.type as 'image' | 'video'], onPick: (a) => onChange(f.type === 'image' ? { type: 'image', assetId: a.id, fit: (f as Extract<Fill, { type: 'image' }>).fit } : { type: 'video', assetId: a.id }) })}>Change…</button>
        </div>
      )}
      {f.type === 'image' && (
        <label className={ed.label}>Fit
          <select className={ed.field} value={f.fit} onChange={(e) => onChange({ ...f, fit: e.target.value as 'cover' | 'contain' })}><option value="cover">Fill the shape</option><option value="contain">Show the whole picture</option></select>
        </label>
      )}
      {f.type === 'camera' && <p className="text-xs text-muted">The live camera from Settings shows inside the shape on the audience screen. Thumbnails show a label.</p>}
    </div>
  )
}

export function ShapePicker({ value, onChange }: { value: ShapeKind; onChange: (s: ShapeKind) => void }) {
  return <Chips label="Shape" value={value} options={SHAPES} onChange={onChange} />
}

// ---------------------------------------------------------------- pictures made in the app
const W = 1920, H = 1080

/** Draws a picture from its settings. The same settings always draw the same picture. */
const alpha = (hex: string, a: number) => hex + Math.round(Math.max(0, Math.min(1, a)) * 255).toString(16).padStart(2, '0')
/**
 * The CueDeck slide background (as cuedeck-slide-background-1920x1080): deep navy darkening to the edges, a soft blue halo, a warm
 * light in the middle and three thin rings. Drawn at any size; sizes are shares of the width, so it matches the 1920 × 1080 original.
 */
export function drawCueDeck(ctx: CanvasRenderingContext2D, [bg, ring, warm]: [string, string, string], w: number, h: number): void {
  const cx = w / 2, cy = h / 2, u = w / 1920
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h)
  const halo = ctx.createRadialGradient(cx, cy, 0, cx, cy, 720 * u)
  halo.addColorStop(0, alpha(ring, 0.42)); halo.addColorStop(0.42, alpha(ring, 0.27)); halo.addColorStop(0.75, alpha(ring, 0.1)); halo.addColorStop(1, alpha(ring, 0))
  ctx.fillStyle = halo; ctx.fillRect(0, 0, w, h)
  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, 330 * u)
  glow.addColorStop(0, alpha(warm, 0.31)); glow.addColorStop(0.45, alpha(warm, 0.14)); glow.addColorStop(1, alpha(warm, 0))
  ctx.fillStyle = glow; ctx.fillRect(0, 0, w, h)
  const vignette = ctx.createRadialGradient(cx, cy, 500 * u, cx, cy, 1150 * u)
  vignette.addColorStop(0, alpha(bg, 0)); vignette.addColorStop(1, alpha(bg, 0.85))
  ctx.fillStyle = vignette; ctx.fillRect(0, 0, w, h)
  for (const [r, a, blur] of [[300, 0.6, 10], [470, 0.32, 0], [660, 0.16, 0]] as const) {
    ctx.save(); ctx.strokeStyle = alpha(ring, a); ctx.lineWidth = Math.max(1, 1.6 * u)
    if (blur) { ctx.shadowColor = alpha(ring, 0.5); ctx.shadowBlur = blur * u }
    ctx.beginPath(); ctx.arc(cx, cy, r * u, 0, Math.PI * 2); ctx.stroke(); ctx.restore()
  }
}

export function drawArt(ctx: CanvasRenderingContext2D, spec: ArtSpec, w = W, h = H): void {
  const rnd = seeded(spec.seed)
  const [c1, c2, c3] = spec.colors
  const base = ctx.createLinearGradient(0, 0, w, h)
  base.addColorStop(0, c1); base.addColorStop(1, c2)
  ctx.fillStyle = base; ctx.fillRect(0, 0, w, h)
  if (spec.style === 'cuedeck') { drawCueDeck(ctx, spec.colors, w, h); return }
  if (spec.style === 'gradient') {
    const g = ctx.createRadialGradient(w * (0.2 + rnd() * 0.6), h * (0.2 + rnd() * 0.6), 0, w / 2, h / 2, w * 0.8)
    g.addColorStop(0, c3 + 'cc'); g.addColorStop(1, c3 + '00')
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h)
  } else if (spec.style === 'aurora') {
    ctx.globalCompositeOperation = 'screen'
    for (let i = 0; i < 5; i++) {
      const y = h * (0.15 + rnd() * 0.6), amp = h * (0.08 + rnd() * 0.18), ph = rnd() * 6.28
      const g = ctx.createLinearGradient(0, y - amp, 0, y + amp * 2)
      g.addColorStop(0, c3 + '00'); g.addColorStop(0.5, (i % 2 ? c3 : c1) + '88'); g.addColorStop(1, c3 + '00')
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, h)
      for (let x = 0; x <= w; x += 20) ctx.lineTo(x, y + Math.sin(x / w * 5 + ph) * amp)
      ctx.lineTo(w, h); ctx.closePath(); ctx.fill()
    }
    ctx.globalCompositeOperation = 'source-over'
  } else if (spec.style === 'bokeh') {
    for (let i = 0; i < 46; i++) {
      const r = 30 + rnd() * 150, x = rnd() * w, y = rnd() * h
      const g = ctx.createRadialGradient(x, y, 0, x, y, r)
      const col = [c1, c2, c3][i % 3]
      g.addColorStop(0, col + 'aa'); g.addColorStop(0.7, col + '33'); g.addColorStop(1, col + '00')
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill()
    }
  } else if (spec.style === 'rays') {
    const cx = w * (0.3 + rnd() * 0.4), cy = h * (-0.1 + rnd() * 0.3)
    for (let i = 0; i < 16; i++) {
      const a = (rnd() * 0.9 + 0.55) * Math.PI, wd = 0.04 + rnd() * 0.08
      ctx.fillStyle = c3 + '30'; ctx.beginPath(); ctx.moveTo(cx, cy)
      ctx.lineTo(cx + Math.cos(a - wd) * w * 2, cy + Math.sin(a - wd) * w * 2); ctx.lineTo(cx + Math.cos(a + wd) * w * 2, cy + Math.sin(a + wd) * w * 2); ctx.closePath(); ctx.fill()
    }
  } else {
    for (let i = 0; i < 7; i++) {
      const y = h * (0.3 + i * 0.09), amp = 30 + rnd() * 70, ph = rnd() * 6.28
      ctx.fillStyle = (i % 2 ? c3 : c1) + '55'; ctx.beginPath(); ctx.moveTo(0, h)
      for (let x = 0; x <= w; x += 16) ctx.lineTo(x, y + Math.sin(x / w * 4.5 + ph) * amp)
      ctx.lineTo(w, h); ctx.closePath(); ctx.fill()
    }
  }
}

/** Makes a background picture inside the app: choose a style and three colors, draw it, and save it to the media library. */
export function ArtGenerator({ onUse, aspect = 16 / 9 }: { onUse: (assetId: number) => void; aspect?: number }) {
  const [style, setStyle] = useState<ArtStyle>('cuedeck')
  const [colors, setColors] = useState<[string, string, string]>(CUEDECK_COLORS)
  // Choosing CueDeck brings back its own colours; another style keeps what you picked.
  const pickStyle = (st: ArtStyle) => { setStyle(st); if (st === 'cuedeck') setColors(CUEDECK_COLORS) }
  const [seed, setSeed] = useState(7)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const spec: ArtSpec = { style, colors, seed }
  const paint = (el: HTMLCanvasElement | null) => {
    const ctx = el?.getContext('2d')
    if (el && ctx) drawArt(ctx, spec, el.width, el.height)
  }
  const save = async () => {
    const c = document.createElement('canvas'); c.width = W; c.height = Math.round(W / aspect)
    const ctx = c.getContext('2d'); if (!ctx) return
    drawArt(ctx, spec, c.width, c.height)
    setBusy(true); setNote('')
    try {
      const blob: Blob | null = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.92))
      if (!blob) throw new Error('The picture could not be made.')
      const r = await window.api.slides.savePicture(style === 'cuedeck' ? 'CueDeck slide background' : `Generated ${ART_STYLES.find((a) => a.id === style)?.label ?? 'background'} ${seed}`, new Uint8Array(await blob.arrayBuffer()))
      await useMedia.getState().load()
      setNote('Saved to your media library.')
      onUse(r.asset.id)
    } catch (e) { setNote((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <div className="flex flex-col gap-2.5">
      <canvas key={`${style}${colors.join()}${seed}`} ref={paint} width={480} height={Math.round(480 / aspect)} aria-label="Generated picture preview" className="w-full rounded-lg border border-line" />
      <Chips label="Style" value={style} options={ART_STYLES} onChange={pickStyle} />
      <div className="grid grid-cols-3 gap-2">
        {colors.map((c, i) => <input key={i} type="color" aria-label={`Color ${i + 1}`} value={c} onChange={(e) => setColors((p) => p.map((x, j) => (j === i ? e.target.value : x)) as [string, string, string])} className="h-8 w-full cursor-pointer rounded border border-line bg-base p-0.5" />)}
      </div>
      <div className="flex gap-2">
        <button className={ed.btn} onClick={() => setSeed((n) => n + 1 + Math.floor(Math.random() * 90))}>Shuffle</button>
        <button className={ed.primary} disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Use as background'}</button>
      </div>
      {note && <p role="status" className="text-xs text-muted">{note}</p>}
    </div>
  )
}
