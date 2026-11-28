/**
 * Colour labels for slides and the type colours of service items. They use the app's seven icon colours (shared/appearance), so they
 * follow every window style and accent theme, and stay readable on light and dark windows.
 */
import type { IconHue } from './appearance'
import type { PlaylistItem } from './types'

export type SlideColor = IconHue
export const SLIDE_COLORS: { id: SlideColor; label: string }[] = [
  { id: 'red', label: 'Red' }, { id: 'orange', label: 'Orange' }, { id: 'yellow', label: 'Yellow' }, { id: 'green', label: 'Green' },
  { id: 'blue', label: 'Blue' }, { id: 'indigo', label: 'Indigo' }, { id: 'violet', label: 'Violet' }
]
export const isSlideColor = (x: unknown): x is SlideColor => SLIDE_COLORS.some((c) => c.id === x)

/** Verses take turns through these, so verse 1, 2, 3… each look different (never red: that is the chorus). */
const VERSE_HUES: SlideColor[] = ['green', 'blue', 'yellow', 'indigo', 'orange', 'violet']
/** Slides with no section or group take turns through every colour, so neighbours always differ. */
const CYCLE: SlideColor[] = ['blue', 'green', 'orange', 'violet', 'yellow', 'indigo', 'red']

/** The number in a section label ("Verse 2" → 2, "V3" → 3), or 1. */
const numberIn = (label: string): number => { const m = /(\d+)\s*$/.exec(label.trim()); return m ? Math.max(1, Number(m[1])) : 1 }

/** The same text always gives the same colour (case and spacing do not matter): a stable hash of the words. */
export function textColor(text: string): SlideColor {
  const t = text.trim().toLowerCase().replace(/\s+/g, ' ')
  let h = 2166136261
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619) }
  return CYCLE[(h >>> 0) % CYCLE.length]
}

/**
 * The colour a song section gets until the operator picks one. The same kind of section always gets the same colour: choruses red,
 * pre-choruses orange, bridges violet, tags yellow, intros and endings blue, interludes indigo, and each verse number its own colour
 * (verse 1 green, verse 2 blue…). A custom section is coloured by its name.
 */
export function sectionColor(kind: string, label = ''): SlideColor | null {
  switch (kind) {
    case 'verse': return VERSE_HUES[(numberIn(label) - 1) % VERSE_HUES.length]
    case 'chorus': return 'red'
    case 'pre-chorus': return 'orange'
    case 'bridge': return 'violet'
    case 'tag': return 'yellow'
    case 'intro': case 'ending': return 'blue'
    case 'interlude': return 'indigo'
    default: return label.trim() ? textColor(label) : null
  }
}

/**
 * The colour any other slide gets until the operator picks one: slides in the same group share their group's colour (the same
 * group name is always the same colour); slides outside a group take turns by position, so slides next to each other differ.
 */
export function autoSlideColor(o: { group?: string | null; index: number }): SlideColor {
  return o.group?.trim() ? textColor(o.group) : CYCLE[((o.index % CYCLE.length) + CYCLE.length) % CYCLE.length]
}

/** A slide's colour: the one the operator chose, else its section's. */
export const slideColor = (chosen: unknown, kind?: string): SlideColor | null => (isSlideColor(chosen) ? chosen : kind ? sectionColor(kind) : null)

/** The colour of a service item's type icon, by what the icon means elsewhere in the app (green music, indigo Bible and text, …). */
export function itemColor(item: Pick<PlaylistItem, 'type' | 'subtitle' | 'slides'>): SlideColor {
  switch (item.type) {
    case 'song': return 'green'
    case 'presentation': return 'blue'
    case 'bible': return 'indigo'
    case 'slide': return item.slides[0]?.media?.kind === 'motion' ? 'orange' : 'indigo'
    case 'media': {
      const s = item.slides[0]
      if (s?.action) return s.action.asset.kind === 'audio' ? 'green' : 'orange'
      return 'violet'
    }
  }
}

/** CSS colour for a label (theme-aware). */
export const colorVar = (c: SlideColor): string => `var(--ic-${c})`
