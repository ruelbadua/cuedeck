/**
 * Output mapping: where the picture goes on each screen and in what shape. For LED walls (the picture in one part of the video
 * signal, at the wall's own size), shaped screens (rounded, oval, or any shape from a black-and-white picture), rear projection
 * (mirrored), and edge blending (one wide picture across two projectors, softly overlapped). Pure rules only, so every case can be
 * tested; the screens turn them into CSS.
 */

export interface Area { x: number; y: number; w: number; h: number } // percent of the screen
export type MaskShape = 'none' | 'rounded' | 'ellipse' | 'image'
export interface ScreenMapping {
  area: Area
  mask: MaskShape
  radius: number // rounded corners, percent of the shorter side (0..50)
  feather: number // soft edges, percent of each side (0..25)
  maskAssetId: number | null // a picture: white shows the slides, black hides them
  flipH: boolean // rear projection
  flipV: boolean
}
export interface EdgeBlend { on: boolean; overlap: number; gamma: number } // overlap: percent of one projector's width (5..40); gamma 1..3
export interface OutputMapping { audience: ScreenMapping; screen2: ScreenMapping; blend: EdgeBlend }

export const FULL_AREA: Area = { x: 0, y: 0, w: 100, h: 100 }
export const DEFAULT_SCREEN_MAP: ScreenMapping = { area: FULL_AREA, mask: 'none', radius: 6, feather: 0, maskAssetId: null, flipH: false, flipV: false }
export const DEFAULT_OUTPUT_MAPPING: OutputMapping = { audience: DEFAULT_SCREEN_MAP, screen2: DEFAULT_SCREEN_MAP, blend: { on: false, overlap: 15, gamma: 2.2 } }

const num = (v: unknown, a: number, b: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b
export function isArea(x: unknown): x is Area {
  if (typeof x !== 'object' || x === null) return false
  const a = x as Record<string, unknown>
  return num(a.x, 0, 99) && num(a.y, 0, 99) && num(a.w, 1, 100) && num(a.h, 1, 100) && (a.x as number) + (a.w as number) <= 100.001 && (a.y as number) + (a.h as number) <= 100.001
}
export function isScreenMapping(x: unknown): x is ScreenMapping {
  if (typeof x !== 'object' || x === null) return false
  const m = x as Record<string, unknown>
  return isArea(m.area) && ['none', 'rounded', 'ellipse', 'image'].includes(m.mask as string) && num(m.radius, 0, 50) && num(m.feather, 0, 25) &&
    (m.maskAssetId === null || (Number.isInteger(m.maskAssetId) && (m.maskAssetId as number) > 0)) && typeof m.flipH === 'boolean' && typeof m.flipV === 'boolean'
}
export function isOutputMapping(x: unknown): x is OutputMapping {
  if (typeof x !== 'object' || x === null) return false
  const o = x as Record<string, unknown>
  const b = o.blend as Record<string, unknown> | null
  return isScreenMapping(o.audience) && isScreenMapping(o.screen2) && !!b && typeof b.on === 'boolean' && num(b.overlap, 5, 40) && num(b.gamma, 1, 3)
}

/** Whether a screen's picture is mapped at all (if not, it is drawn exactly as before). */
export const isPlain = (m: ScreenMapping): boolean =>
  m.area.x === 0 && m.area.y === 0 && m.area.w === 100 && m.area.h === 100 && m.mask === 'none' && m.feather === 0 && !m.flipH && !m.flipV

// ---------- Edge blending ----------

export type Part = 'whole' | 'left' | 'right'
/** The share of the whole picture each projector shows: with an overlap of o (of one projector), the picture is 2 − o projectors wide. */
export const blendShare = (overlapPct: number): number => 1 / (2 - overlapPct / 100)
/** The whole picture's shape for two projectors of the given shape: wider by 2 − overlap. */
export const blendedAspect = (projectorAspect: number, overlapPct: number): number => projectorAspect * (2 - overlapPct / 100)
/** Where this projector's slice starts, as a share of the whole picture's width. */
export const sliceStart = (part: Part, overlapPct: number): number => (part === 'right' ? 1 - blendShare(overlapPct) : 0)

/**
 * The brightness ramp over the overlap, as CSS gradient stops for a mask (alpha). Each projector fades out across the overlap, and
 * the fade is corrected for the projector's gamma, so the two together give even light: alpha = (1 − t)^(1/γ) on the left one.
 */
export function blendRamp(part: 'left' | 'right', overlapPct: number, gamma: number, steps = 10): string {
  const o = overlapPct // percent of this projector's width, at its inner edge
  const stops: string[] = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps // 0 = start of the overlap, 1 = the far edge of this projector
    const a = Math.pow(1 - t, 1 / gamma)
    const pos = part === 'left' ? 100 - o + t * o : o - t * o
    stops.push(`rgba(0,0,0,${a.toFixed(3)}) ${pos.toFixed(2)}%`)
  }
  if (part === 'right') stops.reverse()
  return part === 'left'
    ? `linear-gradient(to right, #000 0%, ${stops.join(', ')})`
    : `linear-gradient(to right, ${stops.join(', ')}, #000 100%)`
}

/** Soft edges: two gradients (left-right and top-bottom) that fade the picture out over `f` percent at each side. */
export function featherMasks(f: number): string[] {
  if (f <= 0) return []
  return [
    `linear-gradient(to right, transparent 0%, #000 ${f}%, #000 ${100 - f}%, transparent 100%)`,
    `linear-gradient(to bottom, transparent 0%, #000 ${f}%, #000 ${100 - f}%, transparent 100%)`
  ]
}

/** Every mask layer for a screen (intersected): soft edges, the blend ramp, and a picture mask. */
export function maskLayers(m: ScreenMapping, part: Part, blend: EdgeBlend, pictureUrl: string | null): string[] {
  const layers = featherMasks(m.feather)
  if (part !== 'whole') layers.push(blendRamp(part, blend.overlap, blend.gamma))
  if (m.mask === 'image' && pictureUrl) layers.push(`url("${pictureUrl}")`)
  return layers
}

/** Presets for the picture area, for common LED wall and screen layouts. */
export const AREA_PRESETS: { name: string; area: Area }[] = [
  { name: 'Whole screen', area: FULL_AREA },
  { name: 'Top half', area: { x: 0, y: 0, w: 100, h: 50 } },
  { name: 'Bottom half', area: { x: 0, y: 50, w: 100, h: 50 } },
  { name: 'Left half', area: { x: 0, y: 0, w: 50, h: 100 } },
  { name: 'Top-left quarter', area: { x: 0, y: 0, w: 50, h: 50 } },
  { name: 'Centre, with a border', area: { x: 5, y: 5, w: 90, h: 90 } }
]
