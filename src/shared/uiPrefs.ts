/**
 * How the operator has arranged the app: sidebar widths, where the slide pager sits, icon colours, which parts of the screen are
 * shown and in what order, sticky notes, and how the media library is viewed. Saved with the other settings, so it comes back after
 * a restart (and with a backup). Everything read from disk goes through `normalizeUiPrefs`, so a damaged value never breaks the app.
 */
import { ICON_HUES, type IconHue } from './appearance'
export { ICON_HUES, type IconHue }

export type SidebarKey = 'songs' | 'playlists' | 'recent' | 'themes' | 'presentations'
export const SIDEBAR_KEYS: SidebarKey[] = ['songs', 'playlists', 'recent', 'themes', 'presentations']
export const SIDEBAR_MIN = 220, SIDEBAR_MAX = 560, SIDEBAR_DEFAULT = 300
export const RAIL_MIN = 300, RAIL_MAX = 620

export type PagerPlace = 'service' | 'presentation' | 'songs'
export const PAGER_PLACES: PagerPlace[] = ['service', 'presentation', 'songs']
/** Where the floating Previous/Next pager sits, in percent of the slide area (its centre). */
export interface PagerPos { x: number; y: number }

/**
 * Icon colours. `mode`: 'theme' follows the accent theme (Prism Slate colours icons by what they do; the others use the accent),
 * 'function' colours icons by what they do with any theme, 'accent' uses the accent for every icon. `custom`: use your own colour for
 * each kind of icon (any not chosen keep the theme's).
 */
export type IconMode = 'theme' | 'function' | 'accent'
export interface IconColors { mode: IconMode; custom: boolean; colors: Partial<Record<IconHue, string>> }

export type NoteColor = 'yellow' | 'pink' | 'mint' | 'sky' | 'lilac' | 'peach'
export const NOTE_COLORS: NoteColor[] = ['yellow', 'pink', 'mint', 'sky', 'lilac', 'peach']
export interface StickyNote { id: string; text: string; color: NoteColor; x: number; y: number; w: number; h: number; minimized: boolean; pinned: boolean; updatedAt: string }
export const MAX_NOTES = 12, MAX_NOTE_TEXT = 5000

export type MediaSort = 'newest' | 'oldest' | 'type' | 'name'
export interface MediaView { view: 'grid' | 'list'; sort: MediaSort; folders: string[] }

/** Parts of the screen that can be shown or hidden (and, for the strips under the slides, put in another order). */
export const SCREEN_PARTS = [
  { id: 'addContent', label: 'Add content bar', group: 'Workspace' },
  { id: 'pager', label: 'Previous / Next pager on the slides', group: 'Workspace' },
  { id: 'serviceClock', label: 'Service clock and timing', group: 'Right column' },
  { id: 'upNext', label: 'Up next', group: 'Right column' },
  { id: 'monitorTools', label: 'Web page controls under the Live monitor', group: 'Right column' },
  { id: 'properties', label: 'Details of the selected item', group: 'Right column' },
  { id: 'macros', label: 'Macros strip', group: 'Strips under the slides' },
  { id: 'sermon', label: 'Sermon notes strip', group: 'Strips under the slides' },
  { id: 'camera', label: 'Camera strip', group: 'Strips under the slides' },
  { id: 'overlays', label: 'Timers, messages and props', group: 'Strips under the slides' },
  { id: 'chat', label: 'Phone chat', group: 'Strips under the slides' },
  { id: 'viewerChat', label: 'Viewer chat', group: 'Strips under the slides' },
  { id: 'music', label: 'Music button in the top bar', group: 'Top bar' },
  { id: 'notesButton', label: 'Sticky notes button in the top bar', group: 'Top bar' }
] as const
export type ScreenPart = (typeof SCREEN_PARTS)[number]['id']
export const STRIP_IDS = ['macros', 'sermon', 'camera', 'overlays', 'chat', 'viewerChat'] as const
export type StripId = (typeof STRIP_IDS)[number]

export interface UiPrefs {
  sidebarWidth: Partial<Record<SidebarKey, number>>
  sidebarCollapsed: boolean
  railWidth: number | null // the right column; null = the app's default
  railCollapsed: boolean
  pager: Partial<Record<PagerPlace, PagerPos>>
  icons: IconColors
  hidden: ScreenPart[]
  strips: StripId[] // the order of the strips under the slides
  notes: StickyNote[]
  notesShown: boolean
  media: MediaView
  compactHeader: boolean // the service / presentation header folded to one slim line
}

export const DEFAULT_UI: UiPrefs = {
  sidebarWidth: {}, sidebarCollapsed: false, railWidth: null, railCollapsed: false, pager: {},
  icons: { mode: 'theme', custom: false, colors: {} }, hidden: [], strips: [...STRIP_IDS], notes: [], notesShown: true,
  media: { view: 'grid', sort: 'newest', folders: [] }, compactHeader: false
}

const HEX = /^#[0-9a-f]{6}$/i
const num = (v: unknown, min: number, max: number): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v * 10) / 10)) : null)
const obj = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
const PART_IDS = new Set<string>(SCREEN_PARTS.map((p) => p.id))

export function normalizeNote(x: unknown): StickyNote | null {
  const n = obj(x)
  if (typeof n.id !== 'string' || !/^[\w-]{1,40}$/.test(n.id)) return null
  return {
    id: n.id, text: typeof n.text === 'string' ? n.text.slice(0, MAX_NOTE_TEXT) : '',
    color: NOTE_COLORS.includes(n.color as NoteColor) ? (n.color as NoteColor) : 'yellow',
    x: num(n.x, 0, 100) ?? 70, y: num(n.y, 0, 100) ?? 20, w: num(n.w, 180, 600) ?? 260, h: num(n.h, 140, 700) ?? 220,
    minimized: n.minimized === true, pinned: n.pinned === true, updatedAt: typeof n.updatedAt === 'string' ? n.updatedAt.slice(0, 40) : ''
  }
}

/** Any value in, a complete and sensible UiPrefs out. */
export function normalizeUiPrefs(x: unknown): UiPrefs {
  const o = obj(x)
  const sw = obj(o.sidebarWidth), pg = obj(o.pager), ic = obj(o.icons), icc = obj(ic.colors), md = obj(o.media)
  const sidebarWidth: UiPrefs['sidebarWidth'] = {}
  for (const k of SIDEBAR_KEYS) { const v = num(sw[k], SIDEBAR_MIN, SIDEBAR_MAX); if (v !== null) sidebarWidth[k] = Math.round(v) }
  const pager: UiPrefs['pager'] = {}
  for (const k of PAGER_PLACES) { const p = obj(pg[k]); const px = num(p.x, 0, 100), py = num(p.y, 0, 100); if (px !== null && py !== null) pager[k] = { x: px, y: py } }
  const colors: IconColors['colors'] = {}
  for (const h of ICON_HUES) if (typeof icc[h] === 'string' && HEX.test(icc[h] as string)) colors[h] = (icc[h] as string).toLowerCase()
  const strips = Array.isArray(o.strips) ? [...new Set(o.strips.filter((s): s is StripId => (STRIP_IDS as readonly string[]).includes(s as string)))] : []
  for (const s of STRIP_IDS) if (!strips.includes(s)) strips.push(s) // a strip added in a later version shows up at the end
  const notes = Array.isArray(o.notes) ? o.notes.map(normalizeNote).filter((n): n is StickyNote => n !== null).slice(0, MAX_NOTES) : []
  const ids = new Set<string>()
  const railWidth = o.railWidth === null || o.railWidth === undefined ? null : num(o.railWidth, RAIL_MIN, RAIL_MAX)
  return {
    sidebarWidth, sidebarCollapsed: o.sidebarCollapsed === true, railWidth: railWidth === null ? null : Math.round(railWidth), railCollapsed: o.railCollapsed === true, pager,
    icons: { mode: ic.mode === 'function' || ic.mode === 'accent' ? ic.mode : 'theme', custom: ic.custom === true, colors },
    hidden: Array.isArray(o.hidden) ? [...new Set(o.hidden.filter((h): h is ScreenPart => typeof h === 'string' && PART_IDS.has(h)))] : [],
    strips, notes: notes.filter((n) => (ids.has(n.id) ? false : (ids.add(n.id), true))), notesShown: o.notesShown !== false,
    media: {
      view: md.view === 'list' ? 'list' : 'grid',
      sort: md.sort === 'oldest' || md.sort === 'type' || md.sort === 'name' ? md.sort : 'newest',
      folders: Array.isArray(md.folders) ? [...new Set(md.folders.filter((f): f is string => typeof f === 'string' && f.length > 0 && f.length <= 1000))].slice(0, 20) : []
    },
    compactHeader: o.compactHeader === true
  }
}

export const isUiPrefs = (x: unknown): x is UiPrefs => JSON.stringify(normalizeUiPrefs(x)) === JSON.stringify(x)

/** The width a sidebar is drawn at. */
export const sidebarWidthOf = (ui: UiPrefs, key: string): number => ui.sidebarWidth[key as SidebarKey] ?? SIDEBAR_DEFAULT

/** Icon colour for a hue: the user's own when custom colours are on, otherwise the theme's. */
export const iconColorOf = (ui: UiPrefs, hue: IconHue): string | null => (ui.icons.custom ? ui.icons.colors[hue] ?? null : null)
