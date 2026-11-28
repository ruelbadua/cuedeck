import { DEFAULT_UPDATES, isUpdateSettings } from './updates'
import { isCountdownCue } from './countdownItem'
import { DEFAULT_OUTPUT_MAPPING, isOutputMapping } from './outputMap'
import { isSchedule } from './schedule'
import { DEFAULT_DUCKING, isDucking } from './ducking'
import { isArrangement, MAX_ARRANGEMENTS } from './arrangements'
import { normalizeCombo, RESERVED_KEYS } from './shortcuts'
import { isStreamSchedules } from './streamSchedule'
import { DEFAULT_VIEWER_CHAT, isViewerChatSettings } from './viewerChat'
import { isBgColor, isFontName, parseFormat, parseFormatPatch } from './format'
import { isLangCode } from './i18n'
import { parseKey } from './chords'
import { DEFAULT_BIBLE_SETTINGS } from './bibleDefaults'
import { DEFAULT_STAGE_LAYOUT_ID } from './stage'
import { parseReference } from './bibleRef'
import { parseBackgroundMedia } from './media'
import { validateShortcutOverrides } from './shortcuts'
import { isAccentThemeId, isAppearanceId, isHexColor } from './appearance'
import { isWebUrl } from './web'
import { isFill, isFx, isShapeKind } from './design'
import { isElementAnimation, isSlideTransition, isTransitionDurations, isTransitionType } from './animation'
import { validAudioGenres, validAudioPlaylists } from './audioBin'
import { motionLoop } from './motionLoops'
import { isTextMotion } from './textMotion'
import { DEFAULT_REMOTE_DESIGN, isRemoteDesign } from './remoteDesign'
import { validCues, validLooks, validMacros } from './macros'
import { DEFAULT_NETWORK, isNetworkSettings, isOutputKey } from './remote'
import { DEFAULT_CAMERA, isCameraInput, isCameraSettings } from './camera'
import { DEFAULT_UI, isUiPrefs } from './uiPrefs'
import { DEFAULT_PERFORMANCE, isPerformanceSettings } from './performance'
import { DEFAULT_RECORD, isRecordSettings } from './record'
import { DEFAULT_STREAM, isStreamSettings } from './stream'
import { DEFAULT_CCLI, isCcliSettings } from './ccli'
import { DEFAULT_MIDI, isMidiSettings } from './midi'
import { DEFAULT_OUTPUT2, isOutput2Settings } from './output2'
import { DEFAULT_AUDIENCE_LAYOUT, isAudienceLayout } from './audienceLayout'
import { isSlideColor } from './slideColors'
import type { CountdownAnimation, CountdownScreen, MessageDef, OverlayCommand, PropDef, StageElement, StageFeed, StageLayout, TimerDef } from './types'
import type { SecondLanguageSettings } from './types'
import type { BibleOptions, BibleSettings, ItemPatch, LiveCommand, NewItem, PlaylistMeta, PresentationInput, PresSlide, Settings, Slide, SlideElement, SongInput, SongSection } from './types'

const HEX = /^#[0-9a-fA-F]{6}$/
const MAX_TEXT = 5000

/** Seconds before a slide advances by itself: a whole number from 1 to 3600. */
export const isAdvance = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 3600

export function isSlide(x: unknown): x is Slide {
  if (typeof x !== 'object' || x === null) return false
  const s = x as Record<string, unknown>
  return (
    typeof s.id === 'string' && s.id.length > 0 && s.id.length <= 64 &&
    typeof s.text === 'string' && s.text.length <= MAX_TEXT &&
    isBgColor(s.background) && (s.motion === undefined || isTextMotion(s.motion)) &&
    (s.format === undefined || parseFormat(s.format) !== null) &&
    (s.media === undefined || s.media === null || parseBackgroundMedia(s.media) !== null) &&
    (s.action === undefined || isMediaAction(s.action)) &&
    (s.elements === undefined || (Array.isArray(s.elements) && s.elements.length <= MAX_SLIDE_ELEMENTS && s.elements.every(isElement))) &&
    (s.label === undefined || str(s.label, 120)) && (s.group === undefined || str(s.group, 120)) && (s.notes === undefined || str(s.notes, 2000)) && (s.chords === undefined || str(s.chords, 8000)) &&
    (s.chordKey === undefined || str(s.chordKey, 6)) && (s.chordMode === undefined || s.chordMode === 'letters' || s.chordMode === 'numbers') &&
    (s.advanceSec === undefined || s.advanceSec === null || isAdvance(s.advanceSec)) &&
    (s.transition === undefined || s.transition === null || isSlideTransition(s.transition)) &&
    (s.footer === undefined || str(s.footer, 400)) &&
    (s.alt === undefined || str(s.alt, MAX_TEXT)) && (s.color === undefined || isSlideColor(s.color)) &&
    (s.songId === undefined || (typeof s.songId === 'number' && Number.isInteger(s.songId) && s.songId > 0))
  )
}

const pct = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100

const isCrop = (x: unknown): boolean => {
  if (typeof x !== 'object' || x === null) return false
  const c = x as Record<string, unknown>
  const f = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 0.98
  return f(c.l) && f(c.t) && f(c.r) && f(c.b) && (c.l as number) + (c.r as number) < 0.99 && (c.t as number) + (c.b as number) < 0.99
}

export function isElement(x: unknown): x is SlideElement {
  if (typeof x !== 'object' || x === null) return false
  const e = x as Record<string, unknown>
  return typeof e.id === 'string' && e.id.length > 0 && e.id.length <= 64 && (e.kind === 'text' || e.kind === 'image' || e.kind === 'web' || e.kind === 'shape' || e.kind === 'camera') && (e.kind !== 'web' || isWebUrl(e.text)) &&
    (e.shape === undefined || isShapeKind(e.shape)) && (e.fill === undefined || isFill(e.fill)) && (e.fx === undefined || isFx(e.fx)) &&
    pct(e.x) && pct(e.y) && pct(e.w) && pct(e.h) && (e.w as number) >= 1 && (e.h as number) >= 1 &&
    typeof e.text === 'string' && e.text.length <= MAX_TEXT && (e.format === null || parseFormatPatch(e.format) !== null) &&
    (e.assetId === null || (typeof e.assetId === 'number' && Number.isInteger(e.assetId) && e.assetId > 0)) && (e.fit === 'cover' || e.fit === 'contain') &&
    (e.crop === undefined || isCrop(e.crop)) &&
    (e.animation === undefined || e.animation === null || isElementAnimation(e.animation)) &&
    (e.input === undefined || (e.kind === 'camera' && isCameraInput(e.input)))
}

function isMediaAction(x: unknown): boolean {
  if (typeof x !== 'object' || x === null) return false
  const a = x as Record<string, unknown>
  const r = a.asset as Record<string, unknown> | undefined
  return a.type === 'playMedia' && !!r && typeof r.id === 'number' && Number.isInteger(r.id) && r.id > 0 &&
    (r.kind === 'video' || r.kind === 'audio') && typeof r.title === 'string' && r.title.length <= 200
}

export function parseCommand(x: unknown): LiveCommand | null {
  if (typeof x !== 'object' || x === null) return null
  const c = x as Record<string, unknown>
  switch (c.type) {
    case 'goLive':
      if (!isSlide(c.slide) || (c.cut !== undefined && typeof c.cut !== 'boolean')) return null
      return c.cut === true ? { type: 'goLive', slide: c.slide, cut: true } : { type: 'goLive', slide: c.slide }
    case 'black':
    case 'clearText':
    case 'clearBackground':
    case 'clearAll':
    case 'freeze':
    case 'testPattern':
      return { type: c.type }
    case 'build':
      return c.delta === 1 || c.delta === -1 ? { type: 'build', delta: c.delta } : null
    case 'zoom': {
      const ok = (v: unknown, lo: number, hi: number) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi
      return ok(c.scale, 1, 4) && ok(c.x, 0, 100) && ok(c.y, 0, 100) ? { type: 'zoom', scale: c.scale as number, x: c.x as number, y: c.y as number } : null
    }
    default:
      return null
  }
}

export const DEFAULT_COUNTDOWN: CountdownScreen = {
  caption: 'The service is about to start', endText: 'Welcome', mode: 'duration', durationSec: 300, toTime: '09:30', overrun: 'stop', captionScale: 100, timeScale: 100,
  color: '#ffffff', fontFamily: 'Segoe UI', bold: true, shadow: true, showOn: 'both', bgColor: '#0b1220', bgColor2: '#1e3a8a', bgAssetId: null, bgDim: 30, bgMotion: null, animation: 'none', finalAlert: false
}
export function isCountdown(x: unknown): x is CountdownScreen {
  if (typeof x !== 'object' || x === null) return false
  const c = x as Record<string, unknown>
  return str(c.caption, 200) && str(c.endText, 100) && ['duration', 'toTime', 'clock'].includes(c.mode as string) && rng(c.durationSec, 1, 86400) && typeof c.toTime === 'string' && /^\d{1,2}:\d{2}$/.test(c.toTime) &&
    (c.overrun === 'stop' || c.overrun === 'continue') && rng(c.captionScale, 30, 250) && rng(c.timeScale, 30, 400) && hex(c.color) && isFontName(c.fontFamily) &&
    typeof c.bold === 'boolean' && typeof c.shadow === 'boolean' && ['both', 'audience', 'stage'].includes(c.showOn as string) && hex(c.bgColor) && (c.bgColor2 === null || hex(c.bgColor2)) &&
    (c.bgAssetId === null || (typeof c.bgAssetId === 'number' && Number.isInteger(c.bgAssetId) && c.bgAssetId > 0)) && rng(c.bgDim, 0, 80) &&
    (c.bgMotion === undefined || c.bgMotion === null || (typeof c.bgMotion === 'string' && motionLoop(c.bgMotion) !== undefined)) &&
    (c.animation === undefined || COUNTDOWN_ANIMATIONS.includes(c.animation as CountdownAnimation)) &&
    (c.finalAlert === undefined || typeof c.finalAlert === 'boolean') && (c.bgKind === undefined || c.bgKind === 'image' || c.bgKind === 'video') &&
    (c.bgGradient === undefined || isCountdownGradient(c.bgGradient)) && (c.bgCamera === undefined || c.bgCamera === null || isCameraInput(c.bgCamera))
}
function isCountdownGradient(x: unknown): boolean {
  if (typeof x !== 'object' || x === null) return false
  const g = x as Record<string, unknown>
  return (g.type === 'linear' || g.type === 'radial') && rng(g.angle, 0, 360) && (g.color3 === null || hex(g.color3)) && typeof g.animate === 'boolean'
}
export const COUNTDOWN_ANIMATIONS: CountdownAnimation[] = ['none', 'pulse', 'heartbeat', 'ring', 'glow', 'breathe', 'tick', 'flip', 'bounce', 'zoom', 'slide', 'blur', 'swing', 'neon', 'float', 'rainbow']

export const DEFAULT_SECOND_LANGUAGE: SecondLanguageSettings = { show: true, scale: 70, color: '#ffe08a', italic: true }
export function isSecondLanguage(x: unknown): x is SecondLanguageSettings {
  if (typeof x !== 'object' || x === null) return false
  const o = x as Record<string, unknown>
  return typeof o.show === 'boolean' && int(o.scale, 40, 100) && typeof o.color === 'string' && HEX.test(o.color) && typeof o.italic === 'boolean'
}

const deviceText = (v: unknown, max: number): boolean => typeof v === 'string' && v.length <= max && !/[\u0000-\u001f\u007f]/.test(v)
export function isAudioOutput(x: unknown): boolean {
  if (typeof x !== 'object' || x === null) return false
  const o = x as Record<string, unknown>
  return deviceText(o.media, 300) && deviceText(o.music, 300) && deviceText(o.mediaLabel, 200) && deviceText(o.musicLabel, 200)
}

/** The most boxes one slide can hold (imported PowerPoint slides with their layout's decorations included). */
export const MAX_SLIDE_ELEMENTS = 60

export const DEFAULT_SETTINGS: Settings = {
  churchName: 'My Church',
  audienceDisplayId: null,
  outputWidth: 1920,
  outputHeight: 1080,
  watermark: { enabled: false, assetId: null, corner: 'bottom-right', sizePct: 12, opacity: 80, showOnStage: false },
  language: 'en',
  appearance: 'night', // the CueDeck look (brand kit): App Night navy and Mist text
  accentTheme: 'cuedeck', // Cue Blue with the brand gradient; every kind of icon in its own colour
  uiScale: 100,
  accentColor: '#19c98a',
  transitionMs: 400,
  transitionType: 'dissolve',
  transitionDurations: {},
  shortcuts: {},
  songMaxLines: 4,
  stageDisplayId: null,
  stageLayoutId: DEFAULT_STAGE_LAYOUT_ID,
  stageLayouts: [],
  timers: [],
  countdown: DEFAULT_COUNTDOWN,
  messages: [],
  props: [],
  bible: DEFAULT_BIBLE_SETTINGS,
  videoAutoplay: true,
  advanceAfterMedia: false,
  defaultThemeId: null,
  scratchSlides: [],
  macros: [],
  looks: [],
  slideCues: {},
  audioPlaylists: [],
  audioGenres: {},
  remoteDesign: DEFAULT_REMOTE_DESIGN,
  network: DEFAULT_NETWORK,
  outputKey: '',
  stream: DEFAULT_STREAM,
  recording: DEFAULT_RECORD,
  camera: DEFAULT_CAMERA,
  audioOutput: { media: '', mediaLabel: '', music: '', musicLabel: '' },
  streamSchedule: [],
  viewerChat: DEFAULT_VIEWER_CHAT,
  ccli: DEFAULT_CCLI,
  secondLanguage: DEFAULT_SECOND_LANGUAGE,
  midi: DEFAULT_MIDI,
  output2: DEFAULT_OUTPUT2,
  monitorDock: 'rail',
  audienceLayout: DEFAULT_AUDIENCE_LAYOUT,
  livePreviews: true,
  cameraAudioMuted: true,
  ui: DEFAULT_UI,
  performance: DEFAULT_PERFORMANCE,
  ducking: DEFAULT_DUCKING,
  schedule: [],
  outputMapping: DEFAULT_OUTPUT_MAPPING, updates: DEFAULT_UPDATES, splashScreen: true
}


const int = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max

export type Validation = { ok: true } | { ok: false; error: string }

export function validateSetting(key: string, value: unknown): Validation {
  const bad = (error: string): Validation => ({ ok: false, error })
  switch (key) {
    case 'churchName':
      return typeof value === 'string' && value.trim().length >= 1 && value.length <= 80
        ? { ok: true } : bad('Church name must be 1–80 characters.')
    case 'audienceDisplayId':
      return value === null || int(value, 0, Number.MAX_SAFE_INTEGER)
        ? { ok: true } : bad('Invalid display selection.')
    case 'outputWidth':
      return int(value, 640, 7680) ? { ok: true } : bad('Output width must be 640–7680.')
    case 'outputHeight':
      return int(value, 360, 4320) ? { ok: true } : bad('Output height must be 360–4320.')
    case 'watermark': {
      const w = value as Record<string, unknown> | null
      return typeof w === 'object' && w !== null && typeof w.enabled === 'boolean' && (w.assetId === null || int(w.assetId, 1, Number.MAX_SAFE_INTEGER)) &&
        ['top-left', 'top-right', 'bottom-left', 'bottom-right'].includes(w.corner as string) && int(w.sizePct, 3, 40) && int(w.opacity, 10, 100) && typeof w.showOnStage === 'boolean' &&
        (w.x === undefined || (typeof w.x === 'number' && w.x >= 0 && w.x <= 100)) && (w.y === undefined || (typeof w.y === 'number' && w.y >= 0 && w.y <= 100))
        ? { ok: true } : bad('Invalid logo settings.')
    }
    case 'language':
      return isLangCode(value) ? { ok: true } : bad('That language is not available.')
    case 'appearance':
      return isAppearanceId(value) ? { ok: true } : bad('Choose one of the window styles.')
    case 'accentTheme':
      return isAccentThemeId(value) ? { ok: true } : bad('Choose one of the accent themes.')
    case 'uiScale':
      return int(value, 70, 160) ? { ok: true } : bad('Interface scale must be 70–160 percent.')
    case 'accentColor':
      return isHexColor(value) ? { ok: true } : bad('Accent color must look like #19c98a.')
    case 'transitionMs':
      return int(value, 0, 5000) ? { ok: true } : bad('Transition must be 0–5000 ms.')
    case 'macros': return validMacros(value) ? { ok: true } : bad('Invalid macros.')
    case 'looks': return validLooks(value) ? { ok: true } : bad('Invalid looks.')
    case 'slideCues': return validCues(value) ? { ok: true } : bad('Invalid slide cues.')
    case 'audioPlaylists': return validAudioPlaylists(value) ? { ok: true } : bad('Invalid audio playlists.')
    case 'audioGenres': return validAudioGenres(value) ? { ok: true } : bad('Invalid audio genres.')
    case 'remoteDesign': return isRemoteDesign(value) ? { ok: true } : bad('Invalid phone remote design.')
    case 'network': return isNetworkSettings(value) ? { ok: true } : bad('Invalid network settings (port 1024–65535, PIN of 4–8 digits).')
    case 'outputKey': return isOutputKey(value) ? { ok: true } : bad('Invalid output key.')
    case 'outputMapping': return isOutputMapping(value) ? { ok: true } : bad('Invalid output mapping.')
    case 'splashScreen': return typeof value === 'boolean' ? { ok: true } : bad('Invalid splash screen setting.')
    case 'updates': return isUpdateSettings(value) ? { ok: true } : bad('Invalid update settings. The repository is written owner/name.')
    case 'schedule': return isSchedule(value) ? { ok: true } : bad('Invalid schedule.')
    case 'ducking': return isDucking(value) ? { ok: true } : bad('Invalid music ducking settings.')
    case 'performance': return isPerformanceSettings(value) ? { ok: true } : bad('Invalid performance settings.')
    case 'ui': return isUiPrefs(value) ? { ok: true } : bad('Invalid layout preferences.')
    case 'livePreviews': case 'cameraAudioMuted': return typeof value === 'boolean' ? { ok: true } : bad('Invalid setting.')
    case 'audienceLayout': return isAudienceLayout(value) ? { ok: true } : bad('Invalid audience layout.')
    case 'monitorDock': return value === 'rail' || value === 'top' ? { ok: true } : bad('Choose where the monitors go.')
    case 'output2': return isOutput2Settings(value) ? { ok: true } : bad('Invalid second screen settings.')
    case 'midi': return isMidiSettings(value) ? { ok: true } : bad('Invalid MIDI settings.')
    case 'secondLanguage': return isSecondLanguage(value) ? { ok: true } : bad('Invalid second-language settings.')
    case 'ccli': return isCcliSettings(value) ? { ok: true } : bad('Invalid CCLI settings (license number: letters, digits, spaces and dashes, up to 20).')
    case 'camera': return isCameraSettings(value) ? { ok: true } : bad('Invalid camera settings.')
    case 'audioOutput': return isAudioOutput(value) ? { ok: true } : bad('Invalid sound output.')
    case 'streamSchedule': return isStreamSchedules(value) ? { ok: true } : bad('Invalid stream schedule.')
    case 'viewerChat': return isViewerChatSettings(value) ? { ok: true } : bad('Invalid viewer chat settings.')
    case 'recording': return isRecordSettings(value) ? { ok: true } : bad('Invalid recording settings.')
    case 'stream': return isStreamSettings(value) ? { ok: true } : bad('Invalid streaming settings.')
    case 'videoAutoplay':
    case 'advanceAfterMedia':
      return typeof value === 'boolean' ? { ok: true } : bad('Invalid setting.')
    case 'defaultThemeId':
      return value === null || int(value, 1, Number.MAX_SAFE_INTEGER) ? { ok: true } : bad('Invalid theme.')
    case 'transitionDurations':
      return isTransitionDurations(value) ? { ok: true } : bad('Transition lengths must be 0–5000 ms.')
    case 'transitionType':
      return isTransitionType(value) ? { ok: true } : bad('Unknown transition.')
    case 'shortcuts': {
      const r = validateShortcutOverrides(value)
      return r.ok ? { ok: true } : bad(r.error)
    }
    case 'stageDisplayId':
      return value === null || int(value, 0, Number.MAX_SAFE_INTEGER) ? { ok: true } : bad('Invalid display selection.')
    case 'stageLayoutId':
      return typeof value === 'string' && value.length > 0 && value.length <= 80 ? { ok: true } : bad('Invalid stage layout.')
    case 'stageLayouts':
      return Array.isArray(value) && value.length <= 30 && value.every(isStageLayout) && new Set((value as StageLayout[]).map((l) => l.id)).size === value.length ? { ok: true } : bad('Invalid stage layouts.')
    case 'countdown':
      return isCountdown(value) ? { ok: true } : bad('Invalid countdown settings.')
    case 'timers':
      return Array.isArray(value) && value.length <= 30 && value.every(isTimerDef) && new Set((value as TimerDef[]).map((t) => t.id)).size === value.length ? { ok: true } : bad('Invalid timers.')
    case 'messages':
      return Array.isArray(value) && value.length <= 50 && value.every(isMessageDef) && new Set((value as MessageDef[]).map((t) => t.id)).size === value.length ? { ok: true } : bad('Invalid messages.')
    case 'props':
      return Array.isArray(value) && value.length <= 30 && value.every(isPropDef) && new Set((value as PropDef[]).map((t) => t.id)).size === value.length ? { ok: true } : bad('Invalid props.')
    case 'bible': {
      const b = parseBibleSettings(value)
      return b ? { ok: true } : bad('Invalid Bible settings.')
    }
    case 'songMaxLines':
      return int(value, 1, 12) ? { ok: true } : bad('Lines per slide must be 1–12.')
    case 'scratchSlides':
      return Array.isArray(value) && value.length <= 200 && value.every(isSlide)
        ? { ok: true } : bad('Invalid slide list.')
    default:
      return bad(`Unknown setting: ${key}`)
  }
}

// ---------- Songs ----------
const str = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max

function isSection(x: unknown): x is SongSection {
  if (typeof x !== 'object' || x === null) return false
  const s = x as Record<string, unknown>
  return (
    str(s.id, 64) && str(s.kind, 30) && str(s.label, 60) && s.label.trim().length > 0 &&
    Array.isArray(s.slides) && s.slides.length <= 100 &&
    s.slides.every((sl: unknown) => {
      const o = sl as Record<string, unknown>
      return typeof o === 'object' && o !== null && str(o.id, 64) && str(o.body, MAX_TEXT) &&
        (o.background === null || isBgColor(o.background)) && (o.motion === undefined || isTextMotion(o.motion)) && (o.notes === undefined || str(o.notes, 2000)) &&
        (o.format === null || (o.format !== undefined && parseFormatPatch(o.format) !== null)) &&
        (o.media === null || o.media === 'none' || (o.media !== undefined && parseBackgroundMedia(o.media) !== null)) &&
        (o.alt === undefined || str(o.alt, MAX_TEXT)) && (o.color === undefined || isSlideColor(o.color))
    })
  )
}

/** Validates song data crossing the IPC boundary (title, bounds, colors, shape). */
export function parseSongInput(x: unknown): { ok: true; song: SongInput } | { ok: false; error: string } {
  const bad = (error: string) => ({ ok: false as const, error })
  if (typeof x !== 'object' || x === null) return bad('Invalid song.')
  const s = x as Record<string, unknown>
  if (!str(s.title, 200) || s.title.trim() === '') return bad('A song needs a title (up to 200 characters).')
  for (const [k, max] of [['author', 200], ['copyright', 500], ['licenseInfo', 500], ['ccliNumber', 40], ['language', 40], ['tags', 300]] as const) {
    if (!str(s[k], max)) return bad(`Invalid ${k}.`)
  }
  if (s.key !== undefined && !(typeof s.key === 'string' && (s.key === '' || parseKey(s.key) !== null))) return bad('The key must look like G, Bb or Em.')
  if (!isBgColor(s.background)) return bad('Invalid background color.')
  if (parseFormat(s.format) === null) return bad('Invalid text format.')
  if (s.backgroundMedia !== null && (s.backgroundMedia === undefined || parseBackgroundMedia(s.backgroundMedia) === null)) return bad('Invalid background media.')
  if (s.originalImport !== null && !str(s.originalImport, 200000)) return bad('Original text is too large.')
  if (s.stageKey !== undefined && !(typeof s.stageKey === 'string' && (s.stageKey === '' || (str(s.stageKey, 6) && parseKey(s.stageKey) !== null)))) return bad('Invalid stage key.')
  if (s.chordMode !== undefined && s.chordMode !== 'letters' && s.chordMode !== 'numbers') return bad('Invalid chord display.')
  if (!Array.isArray(s.sections) || s.sections.length > 100 || !s.sections.every(isSection)) return bad('Invalid sections or slides.')
  if (s.arrangements !== undefined && (!Array.isArray(s.arrangements) || s.arrangements.length > MAX_ARRANGEMENTS || !s.arrangements.every(isArrangement))) return bad('Invalid arrangements.')
  return { ok: true, song: s as unknown as SongInput }
}

// ---------- Playlists ----------
const DATE = /^\d{4}-\d{2}-\d{2}$/
type Res<T> = { ok: true; value: T } | { ok: false; error: string }

export function parsePlaylistMeta(x: unknown): Res<PlaylistMeta> {
  const bad = (error: string): Res<PlaylistMeta> => ({ ok: false, error })
  if (typeof x !== 'object' || x === null) return bad('Invalid playlist.')
  const p = x as Record<string, unknown>
  if (!str(p.name, 120) || p.name.trim() === '') return bad('A playlist needs a name (up to 120 characters).')
  if (!str(p.eventName, 120)) return bad('Event name is too long.')
  if (p.serviceDate !== null && !(typeof p.serviceDate === 'string' && DATE.test(p.serviceDate))) return bad('Invalid service date.')
  if (typeof p.isTemplate !== 'boolean') return bad('Invalid template flag.')
  return { ok: true, value: { name: p.name.trim(), eventName: p.eventName, serviceDate: p.serviceDate as string | null, isTemplate: p.isTemplate } }
}

const customSlide = (o: unknown): o is { title: string; text: string; background: string; media?: import('./types').BackgroundMedia | null; countdown?: import('./countdownItem').CountdownCue } => {
  if (typeof o !== 'object' || o === null) return false
  const s = o as Record<string, unknown>
  return str(s.title, 120) && str(s.text, MAX_TEXT) && isBgColor(s.background) &&
    (s.media === undefined || s.media === null || parseBackgroundMedia(s.media) !== null) && (s.color === undefined || isSlideColor(s.color)) &&
    (s.countdown === undefined || isCountdownCue(s.countdown))
}

export function parseNewItem(x: unknown): Res<NewItem> {
  if (typeof x === 'object' && x !== null) {
    const o = x as Record<string, unknown>
    if (o.type === 'song' && typeof o.songId === 'number' && Number.isInteger(o.songId) && o.songId > 0)
      return { ok: true, value: { type: 'song', songId: o.songId } }
    if (o.type === 'presentation' && typeof o.presentationId === 'number' && Number.isInteger(o.presentationId) && o.presentationId > 0) {
      if (o.slides === undefined) return { ok: true, value: { type: 'presentation', presentationId: o.presentationId } }
      const sl = o.slides
      if (!Array.isArray(sl) || sl.length === 0 || sl.length > 500 || !sl.every((n) => Number.isInteger(n) && n >= 0 && n < 5000) || new Set(sl).size !== sl.length) return { ok: false, error: 'Invalid slides.' }
      return { ok: true, value: { type: 'presentation', presentationId: o.presentationId, slides: sl as number[] } }
    }
    if (o.type === 'bible') {
      const opts = parseBibleOptions(o.options)
      if (typeof o.translation === 'string' && /^[A-Za-z0-9._-]{1,12}$/.test(o.translation) && typeof o.reference === 'string' && o.reference.length <= 100 && opts && parseReference(o.reference).ok) {
        return { ok: true, value: { type: 'bible', translation: o.translation, reference: o.reference, options: opts } }
      }
      return { ok: false, error: 'Invalid Bible passage.' }
    }
    if (o.type === 'media' && typeof o.assetId === 'number' && Number.isInteger(o.assetId) && o.assetId > 0)
      return { ok: true, value: { type: 'media', assetId: o.assetId } }
    if (o.type === 'slide' && customSlide(o)) {
      if (o.title.trim() === '') return { ok: false, error: 'Give the slide a title.' }
      return { ok: true, value: { type: 'slide', title: o.title.trim(), text: o.text, background: o.background, media: parseBackgroundMedia(o.media), ...(isCountdownCue(o.countdown) ? { countdown: o.countdown } : {}) } }
    }
  }
  return { ok: false, error: 'Invalid playlist item.' }
}

export function parseItemPatch(x: unknown): Res<ItemPatch> {
  if (typeof x !== 'object' || x === null) return { ok: false, error: 'Invalid item changes.' }
  const o = x as Record<string, unknown>
  const out: ItemPatch = {}
  if (o.notes !== undefined) {
    if (!str(o.notes, 2000)) return { ok: false, error: 'Notes are limited to 2000 characters.' }
    out.notes = o.notes
  }
  if (o.transpose !== undefined) {
    if (typeof o.transpose !== 'number' || !Number.isInteger(o.transpose) || o.transpose < -11 || o.transpose > 11) return { ok: false, error: 'Transpose must be a whole number from -11 to 11.' }
    out.transpose = o.transpose
  }
  if (o.slide !== undefined) {
    if (!customSlide(o.slide)) return { ok: false, error: 'Invalid slide.' }
    out.slide = o.slide
  }
  if (o.bible !== undefined) {
    const b = o.bible as Record<string, unknown> | null
    if (!b || !str(b.translation, 40) || !b.translation || !str(b.reference, 120) || !parseReference(b.reference).ok) return { ok: false, error: 'Type a Bible reference like John 3:16-18.' }
    out.bible = { translation: b.translation, reference: b.reference }
  }
  if (o.background !== undefined) {
    if (o.background === null) out.background = null
    else { const m = parseBackgroundMedia(o.background); if (!m) return { ok: false, error: 'Invalid background.' }; out.background = m }
  }
  if (o.slideOrder !== undefined) {
    const so = o.slideOrder
    if (!(so === null || (Array.isArray(so) && so.length <= 500 && so.every((n) => Number.isInteger(n) && n >= 0 && n < 500) && new Set(so).size === so.length))) return { ok: false, error: 'Invalid slide order.' }
    out.slideOrder = so as number[] | null
  }
  if (o.assetId !== undefined) {
    if (typeof o.assetId !== 'number' || !Number.isInteger(o.assetId) || o.assetId < 1) return { ok: false, error: 'Invalid media file.' }
    out.assetId = o.assetId
  }
  if (o.plannedSec !== undefined) {
    if (!(o.plannedSec === null || (typeof o.plannedSec === 'number' && Number.isInteger(o.plannedSec) && o.plannedSec >= 0 && o.plannedSec <= 6 * 3600))) return { ok: false, error: 'The planned time must be up to 6 hours.' }
    out.plannedSec = o.plannedSec === 0 ? null : (o.plannedSec as number | null)
  }
  if (o.hotkey !== undefined) {
    const k = o.hotkey === null || o.hotkey === '' ? null : typeof o.hotkey === 'string' ? normalizeCombo(o.hotkey.split('+').map((x) => (x.length === 1 ? x.toUpperCase() : x.charAt(0).toUpperCase() + x.slice(1))).join('+')) : undefined
    if (k === undefined || (k !== null && RESERVED_KEYS.has(k))) return { ok: false, error: 'That key cannot be used.' }
    out.hotkey = k
  }
  if (o.arrangement !== undefined) {
    if (!(o.arrangement === null || (typeof o.arrangement === 'string' && /^[\w-]{1,40}$/.test(o.arrangement)))) return { ok: false, error: 'Invalid arrangement.' }
    out.arrangement = o.arrangement as string | null
  }
  return { ok: true, value: out }
}

// ---------- Bible settings and presentations ----------
export function parseBibleOptions(x: unknown): BibleOptions | null {
  if (typeof x !== 'object' || x === null) return null
  const o = x as Record<string, unknown>
  const int = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi
  const format = parseFormat(o.format)
  if (!int(o.versesPerSlide, 1, 6) || !int(o.maxChars, 60, 1200) || typeof o.showVerseNumbers !== 'boolean' || typeof o.showReference !== 'boolean' ||
      (o.referenceStyle !== 'full' && o.referenceStyle !== 'short') || typeof o.showTranslation !== 'boolean' || typeof o.background !== 'string' ||
      !HEX.test(o.background) || !format || (o.combinePicked !== undefined && typeof o.combinePicked !== 'boolean') ||
      (o.parallel !== undefined && (typeof o.parallel !== 'string' || !/^[A-Za-z0-9._-]{1,12}$/.test(o.parallel))) ||
      (o.parallelLayout !== undefined && o.parallelLayout !== 'side' && o.parallelLayout !== 'stacked')) return null
  const media = o.media === null ? null : parseBackgroundMedia(o.media)
  if (o.media !== null && !media) return null
  return { ...(typeof o.combinePicked === 'boolean' ? { combinePicked: o.combinePicked } : {}), ...(typeof o.parallel === 'string' ? { parallel: o.parallel } : {}), ...(o.parallelLayout === 'side' || o.parallelLayout === 'stacked' ? { parallelLayout: o.parallelLayout } : {}), versesPerSlide: o.versesPerSlide, maxChars: o.maxChars, showVerseNumbers: o.showVerseNumbers, showReference: o.showReference,
    referenceStyle: o.referenceStyle, showTranslation: o.showTranslation, background: o.background, media, format }
}

export function parseBibleSettings(x: unknown): BibleSettings | null {
  if (typeof x !== 'object' || x === null) return null
  const o = x as Record<string, unknown>
  const options = parseBibleOptions(o.options)
  if (!options || !(o.translation === null || (typeof o.translation === 'string' && /^[A-Za-z0-9._-]{1,12}$/.test(o.translation)))) return null
  if (!Array.isArray(o.recents) || o.recents.length > 20) return null
  const recents = o.recents.every((r: unknown) => {
    const q = r as Record<string, unknown>
    return typeof q === 'object' && q !== null && typeof q.translation === 'string' && /^[A-Za-z0-9._-]{1,12}$/.test(q.translation) && typeof q.reference === 'string' && q.reference.length <= 100
  })
  return recents ? (o as unknown as BibleSettings) : null
}

const CATEGORIES = ['sermon', 'announcements', 'scripture', 'welcome', 'worship', 'powerpoint', 'other']

function isPresSlide(x: unknown): x is PresSlide {
  if (typeof x !== 'object' || x === null) return false
  const s = x as Record<string, unknown>
  const pb = s.playback as Record<string, unknown> | null
  return str(s.id, 64) && s.id.length > 0 && str(s.name, 80) && str(s.notes, 2000) && (s.color === undefined || isSlideColor(s.color)) && (s.group === undefined || str(s.group, 60)) && (s.advanceSec === undefined || s.advanceSec === null || isAdvance(s.advanceSec)) &&
    (s.transition === undefined || s.transition === null || isSlideTransition(s.transition)) &&
    (s.background === null || isBgColor(s.background)) && (s.motion === undefined || isTextMotion(s.motion)) && (s.hotkey === undefined || (typeof s.hotkey === 'string' && normalizeCombo(s.hotkey) === s.hotkey && !RESERVED_KEYS.has(s.hotkey))) &&
    (s.media === null || s.media === 'none' || parseBackgroundMedia(s.media) !== null) &&
    Array.isArray(s.elements) && s.elements.length <= MAX_SLIDE_ELEMENTS && s.elements.every(isElement) &&
    (pb === null || (typeof pb === 'object' && typeof pb.id === 'number' && Number.isInteger(pb.id) && pb.id > 0 && (pb.kind === 'video' || pb.kind === 'audio') && str(pb.title, 200)))
}

export function parsePresentationInput(x: unknown): { ok: true; value: PresentationInput } | { ok: false; error: string } {
  const bad = (error: string) => ({ ok: false as const, error })
  if (typeof x !== 'object' || x === null) return bad('Invalid presentation.')
  const p = x as Record<string, unknown>
  if (!str(p.title, 120) || p.title.trim() === '') return bad('A presentation needs a title (up to 120 characters).')
  if (typeof p.category !== 'string' || !CATEGORIES.includes(p.category)) return bad('Invalid category.')
  if (typeof p.isTemplate !== 'boolean') return bad('Invalid template flag.')
  if (!isBgColor(p.background)) return bad('Invalid background color.')
  if (p.backgroundMedia !== null && parseBackgroundMedia(p.backgroundMedia) === null) return bad('Invalid background media.')
  if (parseFormat(p.format) === null) return bad('Invalid text format.')
  if (!Array.isArray(p.slides) || p.slides.length > 300 || !p.slides.every(isPresSlide)) return bad('Invalid slides.')
  return { ok: true, value: p as unknown as PresentationInput }
}

// ---------- Overlays and stage ----------
const idOk = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_.:-]{1,64}$/.test(v)
const hex = (v: unknown): v is string => typeof v === 'string' && HEX.test(v)
const rng = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi

export function isTimerDef(x: unknown): x is TimerDef {
  if (typeof x !== 'object' || x === null) return false
  const t = x as Record<string, unknown>
  return idOk(t.id) && str(t.name, 60) && t.name.trim() !== '' && ['countdown', 'countup', 'toTime', 'clock'].includes(t.kind as string) &&
    rng(t.durationSec, 1, 86400) && typeof t.toTime === 'string' && /^([01]?\d|2[0-3]):[0-5]\d$/.test(t.toTime) && (t.overrun === 'stop' || t.overrun === 'continue')
}
export function isMessageDef(x: unknown): x is MessageDef {
  if (typeof x !== 'object' || x === null) return false
  const m = x as Record<string, unknown>
  return idOk(m.id) && str(m.name, 60) && str(m.text, 500) && ['audience', 'stage', 'both'].includes(m.target as string) &&
    ['lower', 'top', 'center'].includes(m.position as string) && rng(m.autoHideSec, 0, 3600) && typeof m.scroll === 'boolean' &&
    rng(m.fontScale, 40, 300) && hex(m.color) && hex(m.background) && rng(m.opacity, 0, 100)
}
export function isPropDef(x: unknown): x is PropDef {
  if (typeof x !== 'object' || x === null) return false
  const p = x as Record<string, unknown>
  return idOk(p.id) && str(p.name, 60) && p.name.trim() !== '' && ['image', 'text', 'timer', 'clock', 'lowerThird', 'scoreboard', 'slideshow'].includes(p.kind as string) &&
    (p.presentationId === undefined || (Number.isInteger(p.presentationId) && (p.presentationId as number) > 0)) && (p.interval === undefined || rng(p.interval, 3, 600)) &&
    (p.seconds === undefined || typeof p.seconds === 'boolean') && (p.text2 === undefined || str(p.text2, 160)) && (p.accent === undefined || hex(p.accent)) &&
    (p.period === undefined || str(p.period, 30)) &&
    (p.teams === undefined || (Array.isArray(p.teams) && p.teams.length <= 4 && p.teams.every((t: unknown) => { const o = t as Record<string, unknown>; return !!o && str(o.name, 40) && Number.isInteger(o.score) && rng(o.score, -999, 9999) && hex(o.color) }))) &&
    (p.assetId === null || (typeof p.assetId === 'number' && Number.isInteger(p.assetId) && p.assetId > 0)) && str(p.text, 300) &&
    (p.timerId === null || idOk(p.timerId)) && rng(p.x, 0, 100) && rng(p.y, 0, 100) && rng(p.w, 1, 100) && rng(p.h, 1, 100) &&
    rng(p.opacity, 0, 100) && hex(p.color) && rng(p.fontScale, 40, 400)
}
const KINDS = ['title', 'section', 'current', 'next', 'nextItem', 'timer', 'clock', 'message', 'position', 'status', 'notes', 'chords', 'videoTime', 'livePreview', 'sermon']
export function isStageElement(x: unknown): x is StageElement {
  if (typeof x !== 'object' || x === null) return false
  const e = x as Record<string, unknown>
  return idOk(e.id) && KINDS.includes(e.kind as string) && rng(e.x, 0, 100) && rng(e.y, 0, 100) && rng(e.w, 1, 100) && rng(e.h, 1, 100) &&
    rng(e.fontScale, 30, 400) && hex(e.color) && ['left', 'center', 'right'].includes(e.align as string) && typeof e.bold === 'boolean' &&
    (e.timerId === null || idOk(e.timerId)) && typeof e.showLabel === 'boolean' &&
    (e.frame === undefined || typeof e.frame === 'boolean') && (e.frameColor === undefined || hex(e.frameColor)) && (e.caption === undefined || (str(e.caption, 40) && !/[<>]/.test(e.caption)))
}
export function isStageLayout(x: unknown): x is StageLayout {
  if (typeof x !== 'object' || x === null) return false
  const l = x as Record<string, unknown>
  return idOk(l.id) && !(l.id as string).startsWith('builtin:') && str(l.name, 60) && l.name.trim() !== '' && hex(l.background) && typeof l.highContrast === 'boolean' && (l.autoFill === undefined || typeof l.autoFill === 'boolean') &&
    Array.isArray(l.elements) && l.elements.length <= 30 && l.elements.every(isStageElement) && new Set((l.elements as StageElement[]).map((e) => e.id)).size === l.elements.length
}

export function parseOverlayCommand(x: unknown): OverlayCommand | null {
  if (typeof x !== 'object' || x === null) return null
  const c = x as Record<string, unknown>
  switch (c.type) {
    case 'timerStart': case 'timerPause': case 'timerReset': case 'hideMessage': case 'showProp': case 'hideProp': case 'toggleProp':
      return idOk(c.id) ? ({ type: c.type, id: c.id } as OverlayCommand) : null
    case 'showMessage': return isMessageDef(c.message) ? { type: 'showMessage', message: c.message } : null
    case 'hideAllMessages': case 'hideAll': return { type: c.type }
    default: return null
  }
}

export function parseStageFeed(x: unknown): StageFeed | null {
  if (typeof x !== 'object' || x === null) return null
  const f = x as Record<string, unknown>
  const strs = ['title', 'section', 'current', 'next', 'nextSection', 'nextItem', 'position']
  if (!strs.every((k) => str(f[k], 6000))) return null
  if (f.notes !== undefined && !str(f.notes, 2000)) return null
  if (f.notes === undefined) f.notes = '' // a feed from an older client
  for (const k of ['chords', 'key'] as const) {
    if (f[k] !== undefined && !str(f[k], 8000)) return null
    if (f[k] === undefined) f[k] = ''
  }
  if (f.chordMode !== undefined && f.chordMode !== 'letters' && f.chordMode !== 'numbers') return null
  if (f.sermon !== undefined && !str(f.sermon, 12000)) return null
  if (f.sermonPage !== undefined && !str(f.sermonPage, 200)) return null
  if (f.zoom !== undefined) {
    const z = f.zoom as Record<string, unknown> | null
    const ok = (v: unknown, lo: number, hi: number) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi
    if (typeof z !== 'object' || z === null || !ok(z.scale, 1, 4) || !ok(z.x, 0, 100) || !ok(z.y, 0, 100)) return null
  }
  return ['hasLive', 'black', 'frozen', 'textCleared'].every((k) => typeof f[k] === 'boolean') ? (f as unknown as StageFeed) : null
}
