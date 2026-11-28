/**
 * The operator window's look is two independent choices:
 *   - the window style (Graphite, Slate, Midnight, Dusk, Daylight): the surfaces, lines and text
 *   - the accent theme (13 of them, or your own colour): icons, active states, highlights and primary buttons
 * Any style works with any accent. Nothing here ties one to the other; `styleVars` only adjusts an accent that would be hard to
 * read on the chosen surfaces (a light lime on Daylight, a dark indigo on Midnight) so every pairing stays legible.
 * Pure: it returns CSS variable values; the renderer writes them onto the window.
 */

export type RGB = [number, number, number]

// ---------- Window styles ----------

export type AppearanceId = 'night' | 'graphite' | 'slate' | 'midnight' | 'dusk' | 'daylight'

export interface AppearanceDef {
  id: AppearanceId
  name: string
  blurb: string
  dark: boolean
  /** Surfaces and text as "r g b" so Tailwind can add opacity. */
  base: RGB; panel: RGB; raised: RGB; line: RGB; ink: RGB; muted: RGB
  live: RGB; ok: RGB; warn: RGB
}

export const APPEARANCES: readonly AppearanceDef[] = [
  // The CueDeck brand kit: App Night #0f141c behind everything, Mist #a9bbd0 for secondary text.
  { id: 'night', name: 'CueDeck Night', blurb: 'The CueDeck look: App Night navy with Mist text. The default.', dark: true,
    base: [15, 20, 28], panel: [21, 28, 39], raised: [30, 39, 54], line: [45, 58, 78], ink: [236, 241, 247], muted: [169, 187, 208],
    live: [255, 92, 92], ok: [62, 207, 142], warn: [240, 138, 75] },
  { id: 'graphite', name: 'Graphite', blurb: 'Neutral charcoal with soft edges.', dark: true,
    base: [17, 17, 19], panel: [26, 26, 29], raised: [37, 37, 42], line: [54, 54, 60], ink: [236, 236, 240], muted: [152, 152, 164],
    live: [255, 85, 85], ok: [62, 207, 142], warn: [245, 165, 36] },
  { id: 'slate', name: 'Slate', blurb: 'Cool blue-grey, close to the original look.', dark: true,
    base: [15, 20, 28], panel: [22, 29, 40], raised: [31, 40, 55], line: [47, 58, 77], ink: [226, 232, 242], muted: [140, 152, 172],
    live: [255, 90, 90], ok: [62, 207, 142], warn: [245, 165, 36] },
  { id: 'midnight', name: 'Midnight', blurb: 'Deepest navy-black. Best in a dark sanctuary.', dark: true,
    base: [6, 9, 20], panel: [11, 16, 32], raised: [18, 26, 48], line: [33, 45, 76], ink: [228, 234, 250], muted: [130, 144, 178],
    live: [255, 92, 92], ok: [60, 210, 150], warn: [250, 170, 40] },
  { id: 'dusk', name: 'Dusk', blurb: 'Dark plum with a gentle violet tint.', dark: true,
    base: [20, 14, 28], panel: [29, 21, 40], raised: [41, 30, 57], line: [64, 49, 85], ink: [240, 232, 248], muted: [165, 148, 184],
    live: [255, 96, 108], ok: [76, 211, 150], warn: [250, 172, 50] },
  { id: 'daylight', name: 'Daylight', blurb: 'Clean, bright interface for well-lit booths.', dark: false,
    base: [241, 244, 250], panel: [255, 255, 255], raised: [235, 239, 248], line: [212, 219, 232], ink: [23, 32, 51], muted: [88, 99, 120],
    live: [206, 36, 36], ok: [12, 128, 82], warn: [160, 88, 0] }
]
export const APPEARANCE_IDS: readonly AppearanceId[] = APPEARANCES.map((a) => a.id)
export const isAppearanceId = (v: unknown): v is AppearanceId => APPEARANCE_IDS.includes(v as AppearanceId)
export const appearanceOf = (id: AppearanceId): AppearanceDef => APPEARANCES.find((a) => a.id === id) ?? APPEARANCES[0]

// ---------- Accent themes ----------

export type AccentThemeId =
  | 'cuedeck' | 'emerald' | 'midnight-blue' | 'amber' | 'rose-slate' | 'prism-slate' | 'violet-dusk' | 'ocean-teal'
  | 'sunset-coral' | 'royal-indigo' | 'spring-lime' | 'graphite-mono' | 'aurora-prism' | 'custom'

export interface AccentThemeDef {
  id: AccentThemeId
  name: string
  color: string // #rrggbb, the main accent
  blurb: string
  stops?: readonly string[] // more colours for the prism themes: buttons and active bars show them as a gradient
  /** 'function': every kind of icon gets its own rainbow colour (see ICON_COLORS), the same everywhere. Otherwise icons use the accent. */
  iconMode?: 'accent' | 'function'
}

export const ACCENT_THEMES: readonly AccentThemeDef[] = [
  { id: 'cuedeck', blurb: 'The CueDeck brand: Cue Blue, with the Sky to Deep Blue gradient on the main buttons, and icons coloured by what they do.', name: 'CueDeck Blue', color: '#1e88d9', stops: ['#3aa0ee', '#1768b4'], iconMode: 'function' },
  { id: 'emerald', blurb: "The original focused green accent.", name: 'Studio Emerald', color: '#19c98a' },
  { id: 'midnight-blue', blurb: "Cool blue accents for a modern control room.", name: 'Midnight Blue', color: '#4f7cff' },
  { id: 'amber', blurb: "Soft gold accents with a warm worship feel.", name: 'Warm Amber', color: '#f5a524' },
  { id: 'rose-slate', blurb: "Restrained rose accents on the dark slate UI.", name: 'Rose Slate', color: '#e0829a' },
  { id: 'prism-slate', blurb: "Every kind of icon gets its own color, so the same function looks the same everywhere.", name: 'Prism Slate', color: '#8fa3d6', iconMode: 'function' },
  { id: 'violet-dusk', blurb: "Calm purple accents with a creative studio mood.", name: 'Violet Dusk', color: '#9b7bff' },
  { id: 'ocean-teal', blurb: "Fresh teal accents that stay easy on the eyes.", name: 'Ocean Teal', color: '#14b8c4' },
  { id: 'sunset-coral', blurb: "Warm coral accents that feel friendly and energetic.", name: 'Sunset Coral', color: '#ff7a59' },
  { id: 'royal-indigo', blurb: "Deep indigo accents with a classic, regal tone.", name: 'Royal Indigo', color: '#6366f1' },
  { id: 'spring-lime', blurb: "Bright lime accents for a fresh, lively desk.", name: 'Spring Lime', color: '#a3e635' },
  { id: 'graphite-mono', blurb: "Neutral silver icons with no color to distract you.", name: 'Graphite Mono', color: '#c3cad6' },
  { id: 'aurora-prism', blurb: "A cool, northern-lights palette that fades from cyan through violet to pink.", name: 'Aurora Prism', color: '#a78bfa', stops: ['#22d3ee', '#a78bfa', '#f472b6'] },
  { id: 'custom', blurb: "Pick any colour you like.", name: 'Custom colour', color: '#19c98a' }
]
export const ACCENT_THEME_IDS: readonly AccentThemeId[] = ACCENT_THEMES.map((a) => a.id)
export const isAccentThemeId = (v: unknown): v is AccentThemeId => ACCENT_THEME_IDS.includes(v as AccentThemeId)
export const isHexColor = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v)

// ---------- Colour maths ----------

export function channels(hex: string): RGB | null {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex ?? '')
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : null
}
export const toHex = ([r, g, b]: RGB): string => '#' + [r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')

/** Relative luminance 0..1 (WCAG). */
export function brightness([r, g, b]: RGB): number {
  const f = (v: number) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}
/** WCAG contrast ratio 1..21. */
export function contrast(a: RGB, b: RGB): number {
  const [hi, lo] = [brightness(a), brightness(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]

/** Moves a colour toward white (on a dark surface) or black (on a light one) just far enough to reach `min` contrast against it. */
export function ensureContrast(color: RGB, surface: RGB, min = 4.5): RGB {
  if (contrast(color, surface) >= min) return color
  const toward: RGB = brightness(surface) < 0.4 ? [255, 255, 255] : [0, 0, 0]
  let lo = 0, hi = 1
  for (let i = 0; i < 14; i++) { const mid = (lo + hi) / 2; if (contrast(mix(color, toward, mid), surface) >= min) hi = mid; else lo = mid }
  return mix(color, toward, hi)
}

const NEAR_BLACK: RGB = [15, 18, 28]
const WHITE: RGB = [255, 255, 255]
/** The text colour that reads on every colour given (a single accent, or each stop of a gradient). */
export function onAccentChannels(hexOrStops: string | readonly string[]): RGB {
  const stops = (Array.isArray(hexOrStops) ? hexOrStops : [hexOrStops as string]).map((h) => channels(h)).filter((c): c is RGB => !!c)
  if (stops.length === 0) return WHITE
  const worst = (text: RGB) => Math.min(...stops.map((s) => contrast(text, s)))
  return worst(NEAR_BLACK) >= worst(WHITE) ? NEAR_BLACK : WHITE
}

// ---------- Icon colours by function (Prism Slate) ----------

export type IconHue = 'red' | 'orange' | 'yellow' | 'green' | 'blue' | 'indigo' | 'violet'
/** The rainbow, red to violet. Each kind of icon has one hue (src/index.css maps the icons), so a function looks the same in every panel. */
export const ICON_COLORS: Record<IconHue, string> = {
  red: '#ef4444', orange: '#f97316', yellow: '#eab308', green: '#22c55e', blue: '#3b82f6', indigo: '#6366f1', violet: '#a855f7'
}
export const ICON_HUES = Object.keys(ICON_COLORS) as IconHue[]
/** What each hue stands for, shown in Settings. */
export const ICON_MEANING: Record<IconHue, string> = {
  red: 'Live, stop, delete', orange: 'Video, timers, playback', yellow: 'Settings, help, quick actions', green: 'Music, audio, add, confirm',
  blue: 'Screens, preview, search, layout', indigo: 'Bible and text', violet: 'Images, groups, folders, undo'
}

// ---------- The combination ----------

export interface Look { appearance: AppearanceId; accentTheme: AccentThemeId; accentColor: string }

export interface ResolvedAccent { color: RGB; stops: RGB[] | null; onAccent: RGB; adjusted: boolean }

/** Moves a colour away from `text` (lighter for dark text, darker for white text) only as far as needed for `min` contrast with it. */
function settle(color: RGB, text: RGB, min = 4.5): RGB {
  if (contrast(text, color) >= min) return color
  const away: RGB = brightness(text) < 0.5 ? [255, 255, 255] : [0, 0, 0]
  let lo = 0, hi = 1
  for (let i = 0; i < 14; i++) { const mid = (lo + hi) / 2; if (contrast(text, mix(color, away, mid)) >= min) hi = mid; else lo = mid }
  return mix(color, away, hi)
}

/** The accent as it will actually be drawn on this window style (lightened or darkened only if it would be hard to read). */
export function resolveAccent(look: Look): ResolvedAccent {
  const def = ACCENT_THEMES.find((a) => a.id === look.accentTheme) ?? ACCENT_THEMES[0]
  const chosen = def.id === 'custom' ? (isHexColor(look.accentColor) ? look.accentColor : def.color) : def.color
  const surface = appearanceOf(look.appearance)
  const base = channels(chosen) ?? [25, 201, 138]
  // 1) readable as an icon or label on the window's panels
  let color = ensureContrast(base, surface.panel)
  let stops = def.stops ? def.stops.map((st) => ensureContrast(channels(st) ?? base, surface.panel)) : null
  // 2) readable text on a button of that colour. Mid-tones can fail both dark and white text; on a dark window lighten, on Daylight darken.
  let onAccent = onAccentChannels((stops ?? [color]).map(toHex))
  const worst = (cs: RGB[]) => Math.min(...cs.map((c) => contrast(onAccent, c)))
  if (worst(stops ?? [color]) < 4.5) {
    onAccent = surface.dark ? NEAR_BLACK : WHITE
    color = settle(color, onAccent)
    if (stops) stops = stops.map((c) => settle(c, onAccent))
  }
  return { color, stops, onAccent, adjusted: toHex(color) !== toHex(base) }
}

const triple = (c: RGB) => c.map((v) => Math.round(v)).join(' ')

/** The rainbow icon colours as drawn on a window style (lightened on dark windows, darkened on Daylight, only as far as needed to stay visible). */
export function iconPalette(appearance: AppearanceId): Record<IconHue, RGB> {
  const panel = appearanceOf(appearance).panel
  const out = {} as Record<IconHue, RGB>
  for (const h of ICON_HUES) out[h] = ensureContrast(channels(ICON_COLORS[h]) ?? [255, 255, 255], panel, 3.5)
  return out
}
export const iconModeOf = (look: Look): 'accent' | 'function' => (ACCENT_THEMES.find((a) => a.id === look.accentTheme)?.iconMode ?? 'accent')

/** Every CSS variable for a window style + accent, ready to put on an element's style (the window itself, or a preview card). */
/** The CueDeck wordmark's colours, as in its two lockups: dark words on a light background, light words on a dark one. */
export const BRAND_WORD_COLORS = { light: { cue: '#0f141c', deck: '#1e88d9' }, dark: { cue: '#ffffff', deck: '#a9bbd0' } } as const

export function styleVars(look: Look): Record<string, string> {
  const a = appearanceOf(look.appearance)
  const acc = resolveAccent(look)
  return {
    '--c-base': triple(a.base), '--c-panel': triple(a.panel), '--c-raised': triple(a.raised), '--c-line': triple(a.line),
    '--c-ink': triple(a.ink), '--c-muted': triple(a.muted), '--c-live': triple(a.live), '--c-ok': triple(a.ok), '--c-warn': triple(a.warn),
    '--accent-rgb': triple(acc.color), '--on-accent-rgb': triple(acc.onAccent),
    '--accent-fill': acc.stops ? `linear-gradient(135deg, ${acc.stops.map((s) => `rgb(${triple(s)})`).join(', ')})` : 'none',
    ...Object.fromEntries(Object.entries(iconPalette(look.appearance)).map(([h, c]) => [`--ic-${h}`, `rgb(${triple(c)})`])),
    '--brand-cue': BRAND_WORD_COLORS[a.dark ? 'dark' : 'light'].cue, '--brand-deck': BRAND_WORD_COLORS[a.dark ? 'dark' : 'light'].deck,
    'color-scheme': a.dark ? 'dark' : 'light'
  }
}
