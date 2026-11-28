/**
 * Streams that start (and stop) by themselves: every Sunday at 9:55, or once on a date. Times are the computer's local time.
 * Pure: the main process asks every few seconds what is due.
 */
export interface StreamSchedule {
  id: string
  name: string
  enabled: boolean
  days: number[] // 0 = Sunday … 6 = Saturday; empty = once, on `date`
  date: string // YYYY-MM-DD, for a one-off stream
  start: string // HH:MM
  stopAfterMin: number // 0 = keep going until someone stops it; else stop this many minutes after the start
}
export const MAX_SCHEDULES = 12
/** A start missed by less than this (the computer was asleep, the app was opened late) still happens. */
export const LATE_START_MS = 5 * 60_000

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/
const DAY = /^\d{4}-\d{2}-\d{2}$/
export function isStreamSchedule(x: unknown): x is StreamSchedule {
  if (typeof x !== 'object' || x === null) return false
  const s = x as Record<string, unknown>
  return typeof s.id === 'string' && /^[a-z0-9-]{1,40}$/i.test(s.id) && typeof s.name === 'string' && s.name.length <= 60 && typeof s.enabled === 'boolean' &&
    Array.isArray(s.days) && s.days.length <= 7 && s.days.every((d) => Number.isInteger(d) && (d as number) >= 0 && (d as number) <= 6) &&
    typeof s.date === 'string' && (s.date === '' || DAY.test(s.date)) && typeof s.start === 'string' && HHMM.test(s.start) &&
    typeof s.stopAfterMin === 'number' && Number.isInteger(s.stopAfterMin) && s.stopAfterMin >= 0 && s.stopAfterMin <= 720 &&
    ((s.days as number[]).length > 0 || DAY.test(s.date as string))
}
export const isStreamSchedules = (x: unknown): x is StreamSchedule[] =>
  Array.isArray(x) && x.length <= MAX_SCHEDULES && x.every(isStreamSchedule) && new Set(x.map((s) => (s as StreamSchedule).id)).size === x.length

/** The start time of one schedule on the local day of `day`, or null if it does not run that day. */
function startOn(s: StreamSchedule, day: Date): number | null {
  const [h, m] = s.start.split(':').map(Number)
  const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m, 0, 0)
  if (s.days.length) return s.days.includes(at.getDay()) ? at.getTime() : null
  const iso = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`
  return iso === s.date ? at.getTime() : null
}

/** The next start of any switched-on schedule at or after `now` (looking a week ahead, plus the date of one-off streams). */
export function nextStart(list: readonly StreamSchedule[], now: number): { schedule: StreamSchedule; at: number } | null {
  let best: { schedule: StreamSchedule; at: number } | null = null
  for (const s of list) {
    if (!s.enabled) continue
    for (let d = 0; d <= 7; d++) {
      const day = new Date(now); day.setDate(day.getDate() + d)
      const at = startOn(s, day)
      if (at !== null && at >= now && (!best || at < best.at)) { best = { schedule: s, at }; break }
    }
    if (!s.days.length && s.date) {
      const [y, mo, da] = s.date.split('-').map(Number)
      const at = startOn(s, new Date(y, mo - 1, da))
      if (at !== null && at >= now && (!best || at < best.at)) best = { schedule: s, at }
    }
  }
  return best
}

/**
 * What to do now. `lastCheck` is when the previous check ran; a start between then and now is due (and one missed by a few
 * minutes, for a computer that just woke up). `startedBy` is the schedule that started the running stream and when.
 */
export function scheduleActions(list: readonly StreamSchedule[], lastCheck: number, now: number, startedBy: { id: string; at: number } | null):
  { start: { schedule: StreamSchedule; at: number } | null; stop: boolean } {
  let start: { schedule: StreamSchedule; at: number } | null = null
  const from = Math.max(lastCheck, now - LATE_START_MS)
  for (const s of list) {
    if (!s.enabled) continue
    const at = startOn(s, new Date(now)) ?? startOn(s, new Date(now - 86_400_000))
    if (at !== null && at > from && at <= now && !(startedBy && startedBy.id === s.id && startedBy.at === at)) {
      if (!start || at > start.at) start = { schedule: s, at }
    }
  }
  let stop = false
  if (startedBy) {
    const s = list.find((x) => x.id === startedBy.id)
    if (s && s.stopAfterMin > 0 && now >= startedBy.at + s.stopAfterMin * 60_000) stop = true
  }
  return { start, stop }
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export function describeSchedule(s: StreamSchedule): string {
  const when = s.days.length === 7 ? 'Every day' : s.days.length ? `Every ${s.days.map((d) => DAY_NAMES[d]).join(', ')}` : `On ${s.date}`
  return `${when} at ${s.start}${s.stopAfterMin ? `, for ${s.stopAfterMin >= 60 ? `${Math.floor(s.stopAfterMin / 60)} h${s.stopAfterMin % 60 ? ` ${s.stopAfterMin % 60} min` : ''}` : `${s.stopAfterMin} min`}` : ''}`
}
