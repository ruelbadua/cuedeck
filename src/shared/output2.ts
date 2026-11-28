/**
 * A second audience screen: another projector or TV that shows the service too (a second wall, the lobby, the overflow room,
 * a confidence monitor at the back). Pure rules only, so every plug/unplug case can be tested.
 */
import type { TargetResult } from './audienceTarget'

/**
 * What the second screen shows.
 * - mirror: exactly the audience screen (slides, video, messages, props, logo, camera).
 * - slides: the slides and video, without messages, props or the logo (a clean feed for an overflow room or lobby).
 * - words: just the words in large plain text on black (a back-of-room screen, or for people who need bigger text).
 */
export type Output2Look = 'mirror' | 'slides' | 'words' | 'fill' | 'key' | 'keyFill'
export const OUTPUT2_LOOKS: { id: Output2Look; label: string; hint: string }[] = [
  { id: 'mirror', label: 'Same as the audience screen', hint: 'Slides, video, messages, props and the logo' },
  { id: 'slides', label: 'Slides only', hint: 'No messages, props or logo: for an overflow room or the lobby' },
  { id: 'words', label: 'Words only, large', hint: 'White words on black, no backgrounds: for the back of the room' },
  { id: 'fill', label: 'Fill (for a vision mixer)', hint: 'The words and lower thirds on black, no backgrounds: the "fill" input of a keyer, or a luma key' },
  { id: 'key', label: 'Key (matte)', hint: 'The same shapes in white on black: the "key" input that tells the mixer where the words are' },
  { id: 'keyFill', label: 'Fill and key side by side', hint: 'Fill on the left half, key on the right: for one wide output split into two video feeds' }
]
/** Looks that make graphics for a video mixer (lyrics over the camera on the stream or the screens in the room). */
export const isKeyLook = (l: Output2Look): boolean => l === 'fill' || l === 'key' || l === 'keyFill'

/** How the words look in the fill and key: across the bottom (a lower third) or in the middle, with or without a band behind. */
export interface KeyStyle { layout: 'lower' | 'full'; band: boolean; bandOpacity: number; size: number; props: boolean }
export const DEFAULT_KEY_STYLE: KeyStyle = { layout: 'lower', band: true, bandOpacity: 70, size: 100, props: true }
export function isKeyStyle(x: unknown): x is KeyStyle {
  if (typeof x !== 'object' || x === null) return false
  const k = x as Record<string, unknown>
  const n = (v: unknown, a: number, b: number) => typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b
  return (k.layout === 'lower' || k.layout === 'full') && typeof k.band === 'boolean' && n(k.bandOpacity, 0, 100) && n(k.size, 50, 200) && typeof k.props === 'boolean'
}

export interface Output2Settings {
  displayId: number | null // null = automatic: a display that is not the main, audience or stage one
  look: Output2Look
  wordsScale: number // percent, text size for the "words" look (60..200)
  key?: KeyStyle // the fill and key looks (missing in settings saved before they existed)
}
export const DEFAULT_OUTPUT2: Output2Settings = { displayId: null, look: 'mirror', wordsScale: 100 }

export function isOutput2Settings(x: unknown): x is Output2Settings {
  if (typeof x !== 'object' || x === null) return false
  const o = x as Record<string, unknown>
  return (o.displayId === null || (typeof o.displayId === 'number' && Number.isInteger(o.displayId) && o.displayId >= 0)) &&
    OUTPUT2_LOOKS.some((l) => l.id === o.look) && typeof o.wordsScale === 'number' && Number.isInteger(o.wordsScale) && o.wordsScale >= 60 && o.wordsScale <= 200 &&
    (o.key === undefined || isKeyStyle(o.key))
}

/**
 * Where the second screen goes. It never covers the operator's main display, the audience screen or the stage display.
 * - A chosen display that is connected and free: full screen there.
 * - Automatic: the first display that is none of those three.
 * - Nothing free, or the chosen one is missing or taken: a window on the main display, with a warning that says why.
 */
export function chooseOutput2Target(
  displays: { id: number }[], primaryId: number, audienceId: number | null, stageId: number | null, wantedId: number | null, forceWindowed: boolean
): TargetResult {
  const windowed = (warning: string | null): TargetResult => ({ displayId: primaryId, fullscreen: false, warning })
  const taken = (id: number) => id === audienceId || id === stageId
  if (wantedId !== null) {
    const d = displays.find((x) => x.id === wantedId)
    if (!d) return windowed('The chosen display for the second screen is not connected. It is in a window on the main display.')
    if (d.id === audienceId) return windowed('The second screen is set to the same display as the audience screen, so it is in a window on the main display. Choose another display in Settings.')
    if (d.id === stageId) return windowed('The second screen is set to the same display as the stage display, so it is in a window on the main display. Choose another display in Settings.')
    if (d.id === primaryId) return windowed(null)
    return { displayId: d.id, fullscreen: !forceWindowed, warning: null }
  }
  const free = displays.find((x) => x.id !== primaryId && !taken(x.id))
  if (free) return { displayId: free.id, fullscreen: !forceWindowed, warning: null }
  return windowed(displays.length > 1 ? 'There is no free display for the second screen (the others are used by the audience screen and the stage display), so it is in a window on the main display.' : null)
}
