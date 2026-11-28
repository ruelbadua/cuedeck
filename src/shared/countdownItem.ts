/**
 * A countdown as a service item: going live with it sets the countdown screen to this length (or target time) and caption, starts it
 * and shows it; the next slide from the service takes it away again. The look (font, colours, background, animation) stays the one
 * made in the Countdown editor, so every countdown in every service looks the same.
 */
export interface CountdownCue {
  mode: 'duration' | 'toTime'
  durationSec: number // 1..86399
  toTime: string // "HH:MM" (24 hours)
  caption: string // up to 120 characters; '' keeps the countdown's own caption
}
export const DEFAULT_COUNTDOWN_CUE: CountdownCue = { mode: 'duration', durationSec: 300, toTime: '10:00', caption: '' }

export function isCountdownCue(x: unknown): x is CountdownCue {
  if (typeof x !== 'object' || x === null) return false
  const c = x as Record<string, unknown>
  return (c.mode === 'duration' || c.mode === 'toTime') && Number.isInteger(c.durationSec) && (c.durationSec as number) >= 1 && (c.durationSec as number) <= 86399 &&
    typeof c.toTime === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(c.toTime) && typeof c.caption === 'string' && c.caption.length <= 120
}

/** "5:00", "1:30:00" */
export function cueLength(sec: number): string {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`
}

/** What the item says in the service list: "Countdown · 5:00" or "Countdown to 10:30". */
export const describeCue = (c: CountdownCue): string => (c.mode === 'duration' ? `Countdown · ${cueLength(c.durationSec)}` : `Countdown to ${c.toTime}`)

/** The countdown screen's settings with this item's timing and caption put in. */
export function applyCue<T extends { mode: string; durationSec: number; toTime: string; caption: string }>(screen: T, c: CountdownCue): T {
  return { ...screen, mode: c.mode, durationSec: c.durationSec, toTime: c.toTime, ...(c.caption.trim() ? { caption: c.caption } : {}) }
}

/** The words on the item's slide card: the caption and the time. */
export const cueText = (c: CountdownCue, ownCaption: string): string => `${c.caption.trim() || ownCaption}\n${c.mode === 'duration' ? cueLength(c.durationSec) : c.toTime}`
