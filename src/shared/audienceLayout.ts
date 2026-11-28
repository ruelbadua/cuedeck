/**
 * Where things sit on the audience screen, arranged in the Audience display editor. Percentages of the screen, so it fits any
 * resolution and both 16:9 and 4:3. A slide built from its own boxes (presentations, Scripture) keeps its own arrangement.
 */
export interface Box { x: number; y: number; w: number; h: number }

export interface AudienceLayout {
  textArea: Box | null // where plain lyrics and text slides go; null = the whole screen, inside each slide's own margin
  creditArea: Box | null // where the song credit (CCLI line) goes; null = along the bottom
}
export const DEFAULT_AUDIENCE_LAYOUT: AudienceLayout = { textArea: null, creditArea: null }

/** Starting points for the lyrics area. */
export const TEXT_AREA_PRESETS: { id: string; label: string; box: Box | null }[] = [
  { id: 'full', label: 'Whole screen', box: null },
  { id: 'lower', label: 'Lower third', box: { x: 5, y: 64, w: 90, h: 30 } },
  { id: 'upper', label: 'Upper third', box: { x: 5, y: 6, w: 90, h: 30 } },
  { id: 'middle', label: 'Middle band', box: { x: 8, y: 30, w: 84, h: 40 } },
  { id: 'left', label: 'Left half', box: { x: 4, y: 10, w: 44, h: 80 } },
  { id: 'right', label: 'Right half', box: { x: 52, y: 10, w: 44, h: 80 } }
]
export const DEFAULT_CREDIT_AREA: Box = { x: 10, y: 92, w: 80, h: 6 }

const pct = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100
export const isBox = (b: unknown): b is Box => {
  if (typeof b !== 'object' || b === null) return false
  const o = b as Record<string, unknown>
  return pct(o.x) && pct(o.y) && pct(o.w) && pct(o.h) && (o.w as number) >= 3 && (o.h as number) >= 2 && (o.x as number) + (o.w as number) <= 100.01 && (o.y as number) + (o.h as number) <= 100.01
}
export function isAudienceLayout(x: unknown): x is AudienceLayout {
  if (typeof x !== 'object' || x === null) return false
  const o = x as Record<string, unknown>
  return (o.textArea === null || isBox(o.textArea)) && (o.creditArea === null || isBox(o.creditArea))
}

/** Keeps a box on the screen and at least a little bigger than nothing, rounded to half a percent (what dragging produces). */
export function clampBox(b: Box, min = { w: 3, h: 2 }): Box {
  const r = (n: number) => Math.round(n * 2) / 2
  const w = Math.min(100, Math.max(min.w, r(b.w)))
  const h = Math.min(100, Math.max(min.h, r(b.h)))
  return { w, h, x: Math.min(100 - w, Math.max(0, r(b.x))), y: Math.min(100 - h, Math.max(0, r(b.y))) }
}
