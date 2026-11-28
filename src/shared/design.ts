/**
 * Shapes, fills and effects for slide objects. Pure: it turns a description into CSS values and checks that a description
 * read from disk is safe to draw. Used by the slide designer, the audience screen and the operator's thumbnails.
 */
import type { CSSProperties } from 'react'

export type ShapeKind = 'rect' | 'rounded' | 'ellipse' | 'triangle' | 'diamond'
export const SHAPES: { id: ShapeKind; label: string }[] = [
  { id: 'rect', label: 'Rectangle' }, { id: 'rounded', label: 'Rounded' }, { id: 'ellipse', label: 'Ellipse' }, { id: 'triangle', label: 'Triangle' }, { id: 'diamond', label: 'Diamond' }
]

export type Fill =
  | { type: 'solid'; color: string }
  | { type: 'gradient'; from: string; to: string; angle: number }
  | { type: 'image'; assetId: number; fit: 'cover' | 'contain' }
  | { type: 'video'; assetId: number }
  | { type: 'camera' }

/** Looks that can be put on any object. Every field is optional; missing means "none". */
export interface ElementFx {
  opacity?: number // 5..100
  rotate?: number // -180..180 degrees
  blur?: number // 0..24 px, blurs the object itself
  brightness?: number // 40..180 percent
  grayscale?: boolean
  shadow?: number // 0..40: soft drop shadow size
  glow?: number // 0..40: coloured halo size
  glowColor?: string
  outlineW?: number // 0..12: text outline (text objects)
  outlineColor?: string
  radius?: number // 0..50: corner roundness in percent (rounded shapes, pictures, boxes)
  borderW?: number // 0..20
  borderColor?: string
}

const HEX = /^#[0-9a-fA-F]{6}$/
const num = (v: unknown, lo: number, hi: number): boolean => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi
const id = (v: unknown): boolean => typeof v === 'number' && Number.isInteger(v) && v > 0

export const isShapeKind = (v: unknown): v is ShapeKind => typeof v === 'string' && SHAPES.some((s) => s.id === v)

export function isFill(x: unknown): x is Fill {
  if (typeof x !== 'object' || x === null) return false
  const f = x as Record<string, unknown>
  switch (f.type) {
    case 'solid': return typeof f.color === 'string' && HEX.test(f.color)
    case 'gradient': return typeof f.from === 'string' && HEX.test(f.from) && typeof f.to === 'string' && HEX.test(f.to) && num(f.angle, 0, 360)
    case 'image': return id(f.assetId) && (f.fit === 'cover' || f.fit === 'contain')
    case 'video': return id(f.assetId)
    case 'camera': return true
    default: return false
  }
}

export function isFx(x: unknown): x is ElementFx {
  if (typeof x !== 'object' || x === null) return false
  const f = x as Record<string, unknown>
  const opt = (k: string, ok: (v: unknown) => boolean) => f[k] === undefined || ok(f[k])
  const hex = (v: unknown) => typeof v === 'string' && HEX.test(v)
  return opt('opacity', (v) => num(v, 5, 100)) && opt('rotate', (v) => num(v, -180, 180)) && opt('blur', (v) => num(v, 0, 24)) && opt('brightness', (v) => num(v, 40, 180)) &&
    opt('grayscale', (v) => typeof v === 'boolean') && opt('shadow', (v) => num(v, 0, 40)) && opt('glow', (v) => num(v, 0, 40)) && opt('glowColor', hex) &&
    opt('outlineW', (v) => num(v, 0, 12)) && opt('outlineColor', hex) && opt('radius', (v) => num(v, 0, 50)) && opt('borderW', (v) => num(v, 0, 20)) && opt('borderColor', hex)
}

export const DEFAULT_FILL: Fill = { type: 'gradient', from: '#3aa6ff', to: '#7c3aed', angle: 135 }

/** The silhouette of a shape as CSS. A rounded box uses the object's own `radius` (default 18%). */
export function shapeCss(shape: ShapeKind, fx?: ElementFx): CSSProperties {
  switch (shape) {
    case 'ellipse': return { borderRadius: '50%' }
    case 'triangle': return { clipPath: 'polygon(50% 0, 100% 100%, 0 100%)' }
    case 'diamond': return { clipPath: 'polygon(50% 0, 100% 50%, 50% 100%, 0 50%)' }
    case 'rounded': return { borderRadius: `${fx?.radius ?? 18}%` }
    default: return fx?.radius ? { borderRadius: `${fx.radius}%` } : {}
  }
}

/** The colour part of a fill as a CSS background (images, video and camera are drawn as elements, so they give 'none' here). */
export function fillBackground(fill: Fill | undefined): string {
  if (!fill) return 'transparent'
  if (fill.type === 'solid') return fill.color
  if (fill.type === 'gradient') return `linear-gradient(${Math.round(fill.angle)}deg, ${fill.from}, ${fill.to})`
  return '#111827'
}

/** Whole-object effects: opacity, turn, blur, tone, shadow, glow and border. */
export function fxCss(fx: ElementFx | undefined, clipped = false): CSSProperties {
  if (!fx) return {}
  const filters: string[] = []
  if (fx.blur) filters.push(`blur(${fx.blur}px)`)
  if (fx.brightness !== undefined && fx.brightness !== 100) filters.push(`brightness(${fx.brightness}%)`)
  if (fx.grayscale) filters.push('grayscale(1)')
  // A clipped shape (triangle, diamond) cannot carry a box-shadow, so the shadow becomes a drop-shadow filter on the clip's parent.
  if (fx.shadow) filters.push(`drop-shadow(0 ${Math.round(fx.shadow / 3)}px ${fx.shadow}px rgba(0,0,0,0.65))`)
  if (fx.glow) filters.push(`drop-shadow(0 0 ${fx.glow}px ${fx.glowColor ?? '#ffffff'})`)
  const css: CSSProperties = {}
  if (fx.opacity !== undefined && fx.opacity < 100) css.opacity = fx.opacity / 100
  if (fx.rotate) css.transform = `rotate(${fx.rotate}deg)`
  if (filters.length) css.filter = filters.join(' ')
  if (fx.borderW && !clipped) css.border = `${fx.borderW}px solid ${fx.borderColor ?? '#ffffff'}`
  return css
}

/** Text effects: outline, shadow and glow drawn on the letters themselves. */
export function textFxCss(fx: ElementFx | undefined, baseShadow: boolean): CSSProperties {
  const shadows: string[] = []
  if (baseShadow) shadows.push('0 3px 10px rgba(0,0,0,0.7)')
  if (fx?.shadow) shadows.push(`0 ${Math.round(fx.shadow / 4)}px ${fx.shadow}px rgba(0,0,0,0.8)`)
  if (fx?.glow) shadows.push(`0 0 ${fx.glow}px ${fx.glowColor ?? '#ffffff'}`, `0 0 ${Math.round(fx.glow / 2)}px ${fx.glowColor ?? '#ffffff'}`)
  const css: CSSProperties = { textShadow: shadows.length ? shadows.join(', ') : 'none' }
  if (fx?.outlineW) {
    ;(css as Record<string, unknown>)['WebkitTextStroke'] = `${fx.outlineW}px ${fx.outlineColor ?? '#000000'}`
    ;(css as Record<string, unknown>)['paintOrder'] = 'stroke fill'
  }
  return css
}

// ---------- Pictures made inside the app ----------

export type ArtStyle = 'cuedeck' | 'gradient' | 'aurora' | 'bokeh' | 'rays' | 'waves'
export const ART_STYLES: { id: ArtStyle; label: string }[] = [
  { id: 'cuedeck', label: 'CueDeck' }, { id: 'gradient', label: 'Smooth gradient' }, { id: 'aurora', label: 'Aurora glow' }, { id: 'bokeh', label: 'Soft lights' }, { id: 'rays', label: 'Light rays' }, { id: 'waves', label: 'Flowing waves' }
]
/** The CueDeck slide background's colours: deep navy, the blue of its rings, and the warm light in the middle. */
export const CUEDECK_COLORS: [string, string, string] = ['#080c12', '#3c536b', '#f08a4b']
export interface ArtSpec { style: ArtStyle; colors: [string, string, string]; seed: number }

/** A small seeded random generator, so the same picture can be drawn again from the same settings. */
export function seeded(seed: number): () => number {
  let a = (seed >>> 0) || 1
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

export function isArtSpec(x: unknown): x is ArtSpec {
  if (typeof x !== 'object' || x === null) return false
  const a = x as Record<string, unknown>
  return typeof a.style === 'string' && ART_STYLES.some((s) => s.id === a.style) && Array.isArray(a.colors) && a.colors.length === 3 && a.colors.every((c) => typeof c === 'string' && HEX.test(c)) && typeof a.seed === 'number'
}
