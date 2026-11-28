import { activeMessages, clockText, COUNTDOWN_TIMER, timerText } from './overlays'
import { convertText, hasAnyChords, sheetText } from './chords'
import { frameCaption, statusText } from './stage'
import type { OverlayState, StageElementKind, StageFeed, StageLayout, TimerDef } from './types'

/** One box on the stage display, already resolved to the words, colour and size to draw. */
export interface StageItem {
  id: string
  kind: StageElementKind
  x: number; y: number; w: number; h: number // percent of the screen
  text: string
  caption: string // small heading above the text ("NEXT · Chorus"), empty when none
  color: string
  bold: boolean
  align: 'left' | 'center' | 'right'
  sizePct: number // percent of one thirteenth of the screen height
  scroll: boolean
  fill: string // box background ('' = none)
  zoom?: { scale: number; x: number; y: number } // the slide text of the stage follows Live Zoom (only on the current-slide and chords boxes)
  mono?: boolean // drawn in a fixed-width font with line breaks kept, so chords stay above the right words
  alt?: string // the same text with Nashville numbers instead of letters (a tablet can choose which to show)
  pref?: 'letters' | 'numbers' // what the song asks to show first when the tablet has no choice of its own
  frame?: { color: string; caption: string } // an outlined box with its caption in the bottom edge
}
const zoomOf = (f: StageFeed): { zoom?: { scale: number; x: number; y: number } } => (f.zoom && f.zoom.scale > 1 ? { zoom: f.zoom } : {})

export interface StagePayload { background: string; hasLive: boolean; items: StageItem[] }

/**
 * The stage (confidence) display as plain data, for tablets and any browser. It mirrors the stage window in the app:
 * same layout, same colours (including the high-contrast variant), same wording. Timers and the clock are resolved to
 * the text they show at `now`, so the page only has to draw.
 */
export function buildStagePayload(feed: StageFeed, layout: StageLayout, overlay: OverlayState, timers: readonly TimerDef[], now: number): StagePayload {
  const hc = layout.highContrast
  const msgs = activeMessages(overlay, now).filter((m) => m.def.target !== 'audience')
  const status = statusText(feed)
  const items: StageItem[] = layout.elements.map((e) => {
    const color = hc ? (e.kind === 'next' || e.kind === 'nextItem' || e.kind === 'notes' ? '#ffd400' : e.kind === 'status' ? '#ff4d4d' : '#ffffff') : e.color
    const base: StageItem = { id: e.id, kind: e.kind, x: e.x, y: e.y, w: e.w, h: e.h, text: '', caption: '', color, bold: hc ? true : e.bold, align: e.align, sizePct: e.fontScale, scroll: false, fill: '', ...(e.frame ? { frame: { color: e.frameColor ?? '#d8dce4', caption: frameCaption(e) } } : {}) }
    switch (e.kind) {
      case 'title': return { ...base, text: feed.title }
      case 'section': return { ...base, text: feed.section }
      case 'position': return { ...base, text: feed.position }
      case 'current': return { ...base, text: feed.current, ...zoomOf(feed) }
      case 'status': return { ...base, text: status }
      case 'clock': return { ...base, text: clockText(now) }
      case 'timer': return { ...base, text: timerText(timers.find((t) => t.id === e.timerId) ?? timers.find((t) => t.id !== COUNTDOWN_TIMER) ?? timers[0], overlay, now) }
      case 'nextItem': return { ...base, text: feed.nextItem ? `${e.showLabel ? 'NEXT UP: ' : ''}${feed.nextItem}` : '' }
      case 'next': return { ...base, text: feed.next, caption: e.showLabel && feed.next ? `NEXT${feed.nextSection ? ` · ${feed.nextSection}` : ''}` : '' }
      // A song with chords shows them over the words, always left-aligned so the columns line up; any other slide shows its plain words.
      case 'chords': {
        const raw = feed.chords && hasAnyChords(feed.chords) ? feed.chords : ''
        if (!raw) return { ...base, text: feed.current, ...zoomOf(feed) }
        return {
          ...base, text: sheetText(raw), align: 'left', mono: true, ...zoomOf(feed),
          ...(feed.key ? { alt: sheetText(convertText(raw, 'numbers', feed.key)) } : {}),
          ...(feed.chordMode === 'numbers' ? { pref: 'numbers' as const } : {})
        }
      }
      case 'videoTime': return { ...base, text: '' } // the video clock needs the app's own player state, which a browser stage does not have
      case 'notes': return { ...base, text: feed.notes ?? '', caption: e.showLabel && feed.notes ? 'NOTES' : '' }
      case 'sermon': return { ...base, text: feed.sermon ?? '', caption: e.showLabel && feed.sermon ? `SERMON NOTES${feed.sermonPage ? ` · ${feed.sermonPage}` : ''}` : '' }
      case 'message': {
        if (msgs.length === 0) return { ...base, text: '' }
        return { ...base, text: msgs.map((m) => m.def.text).join('   ·   '), color: '#ffffff', bold: true, align: 'center', scroll: msgs[0].def.scroll, fill: e.frame ? '' : '#c2410c' }
      }
      case 'livePreview': return { ...base, text: '' } // a picture of the audience screen is drawn only in the app's stage window
    }
  })
  return { background: hc ? '#000000' : layout.background, hasLive: feed.hasLive, items }
}
