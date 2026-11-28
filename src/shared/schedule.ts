/**
 * Scheduled actions: "at 9:55 every Sunday start the countdown", "at 10:00 show the welcome loop", "at 10:00 go live with the first
 * item". They run in the operator window, which is always open during a service, at the minute set (or up to two minutes late if
 * the computer was busy), and never twice for the same day.
 */
export type ScheduleDo =
  | { type: 'countdown' } // reset, start and show the countdown screen
  | { type: 'macro'; macroId: string }
  | { type: 'prop'; op: 'show' | 'hide'; propId: string }
  | { type: 'goLiveItem'; playlistId: number; itemId: number } // the item's first slide
  | { type: 'music'; playlistId: string } // play an audio playlist
  | { type: 'musicFade' } // fade the background music out
  | { type: 'black' } // black screen on
export interface ScheduledAction {
  id: string
  name: string
  enabled: boolean
  time: string // "HH:MM", 24-hour
  days: number[] // 0 = Sunday … 6 = Saturday; empty = only on `date`
  date: string | null // "YYYY-MM-DD" for a one-off
  do: ScheduleDo
}
export const MAX_SCHEDULED = 40
export const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const ID = /^[\w-]{1,40}$/
export function isScheduleDo(x: unknown): x is ScheduleDo {
  if (typeof x !== 'object' || x === null) return false
  const d = x as Record<string, unknown>
  switch (d.type) {
    case 'countdown': case 'musicFade': case 'black': return true
    case 'macro': return typeof d.macroId === 'string' && ID.test(d.macroId)
    case 'prop': return (d.op === 'show' || d.op === 'hide') && typeof d.propId === 'string' && ID.test(d.propId)
    case 'goLiveItem': return Number.isInteger(d.playlistId) && (d.playlistId as number) > 0 && Number.isInteger(d.itemId) && (d.itemId as number) > 0
    case 'music': return typeof d.playlistId === 'string' && ID.test(d.playlistId)
    default: return false
  }
}
export function isScheduledAction(x: unknown): x is ScheduledAction {
  if (typeof x !== 'object' || x === null) return false
  const a = x as Record<string, unknown>
  return typeof a.id === 'string' && ID.test(a.id) && typeof a.name === 'string' && a.name.length <= 80 && typeof a.enabled === 'boolean' &&
    typeof a.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(a.time) &&
    Array.isArray(a.days) && a.days.length <= 7 && a.days.every((d) => Number.isInteger(d) && (d as number) >= 0 && (d as number) <= 6) && new Set(a.days).size === a.days.length &&
    (a.date === null || (typeof a.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(a.date))) && (a.days.length > 0 || a.date !== null) && isScheduleDo(a.do)
}
export const isSchedule = (x: unknown): x is ScheduledAction[] =>
  Array.isArray(x) && x.length <= MAX_SCHEDULED && x.every(isScheduledAction) && new Set(x.map((a) => a.id)).size === x.length

const ymd = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const minutesOf = (hhmm: string): number => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3))

/** Whether an action is set for this calendar day. */
export const onDay = (a: ScheduledAction, d: Date): boolean => (a.date !== null ? a.date === ymd(d) : a.days.includes(d.getDay()))

/**
 * The actions to run now: enabled, set for today, their minute has come within the last `graceMin` minutes, and not run today yet
 * (`lastRun` holds "YYYY-MM-DD" per action id).
 */
export function dueActions(list: ScheduledAction[], now: Date, lastRun: Record<string, string>, graceMin = 2): ScheduledAction[] {
  const today = ymd(now), m = now.getHours() * 60 + now.getMinutes()
  return list.filter((a) => a.enabled && onDay(a, now) && lastRun[a.id] !== today && m >= minutesOf(a.time) && m - minutesOf(a.time) <= graceMin)
}

/** When an action next runs (or null: a one-off in the past, or switched off). */
export function nextRun(a: ScheduledAction, now: Date): Date | null {
  if (!a.enabled) return null
  for (let i = 0; i <= 7; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, Number(a.time.slice(0, 2)), Number(a.time.slice(3)))
    if (d.getTime() > now.getTime() - 60_000 && onDay(a, d)) return d
  }
  if (a.date) { const [y, mo, da] = a.date.split('-').map(Number); const d = new Date(y, mo - 1, da, Number(a.time.slice(0, 2)), Number(a.time.slice(3))); return d.getTime() > now.getTime() - 60_000 ? d : null }
  return null
}

/** The next action due across the list, for "Next: 9:55 Countdown". */
export function upcoming(list: ScheduledAction[], now: Date): { action: ScheduledAction; at: Date } | null {
  let best: { action: ScheduledAction; at: Date } | null = null
  for (const a of list) { const at = nextRun(a, now); if (at && (!best || at < best.at)) best = { action: a, at } }
  return best
}
export const todayKey = ymd
