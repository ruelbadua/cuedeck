/**
 * Service timing: how long each item is planned to take, when the service started, how long the item on screen has been running,
 * and whether the service is ahead of or behind its plan.
 */
export interface TimingItem { id: number; plannedSec: number | null }
export interface ServiceClockState {
  startedAt: number | null // when the service started (first Go Live, or Start)
  itemStarts: Record<string, number> // when each item first went live
  currentId: number | null // the item on screen now
  currentSince: number | null
  spentMs: Record<string, number> // time each item has been on screen (all its turns)
}
export const EMPTY_CLOCK: ServiceClockState = { startedAt: null, itemStarts: {}, currentId: null, currentSince: null, spentMs: {} }

/** An item went live (or the same one again): the clock starts on the first one and keeps time per item. */
export function itemLive(s: ServiceClockState, id: number, now: number): ServiceClockState {
  if (s.currentId === id) return s.startedAt !== null ? s : { ...s, startedAt: now }
  const spent = { ...s.spentMs }
  if (s.currentId !== null && s.currentSince !== null) spent[s.currentId] = (spent[s.currentId] ?? 0) + (now - s.currentSince)
  return { startedAt: s.startedAt ?? now, itemStarts: s.itemStarts[id] ? s.itemStarts : { ...s.itemStarts, [id]: now }, currentId: id, currentSince: now, spentMs: spent }
}

export const spentOn = (s: ServiceClockState, id: number, now: number): number =>
  (s.spentMs[id] ?? 0) + (s.currentId === id && s.currentSince !== null ? now - s.currentSince : 0)

export const totalPlannedSec = (items: TimingItem[]): number => items.reduce((a, i) => a + (i.plannedSec ?? 0), 0)

/**
 * Ahead (negative) or behind (positive), in seconds: time since the start against the planned time of the items before the current
 * one, plus how far the current one has gone over its own plan. Null until the service has started or when nothing is planned.
 */
export function driftSec(items: TimingItem[], s: ServiceClockState, now: number): number | null {
  if (s.startedAt === null || s.currentId === null) return null
  const i = items.findIndex((x) => x.id === s.currentId)
  if (i < 0 || !items.some((x) => x.plannedSec)) return null
  const plannedBefore = totalPlannedSec(items.slice(0, i))
  const startedCurrent = (s.itemStarts[s.currentId] ?? now) - s.startedAt
  const late = startedCurrent / 1000 - plannedBefore
  const cur = items[i].plannedSec ?? 0
  const over = Math.max(0, spentOn(s, s.currentId, now) / 1000 - cur) * (cur ? 1 : 0)
  return Math.round(late + over)
}

/** When the service is expected to end: now plus what is left of the current item and every item after it (with the drift so far). */
export function expectedEnd(items: TimingItem[], s: ServiceClockState, now: number): number | null {
  if (!items.some((x) => x.plannedSec)) return null
  const i = s.currentId === null ? -1 : items.findIndex((x) => x.id === s.currentId)
  if (i < 0) return s.startedAt !== null ? null : now + totalPlannedSec(items) * 1000
  const curLeft = Math.max(0, (items[i].plannedSec ?? 0) * 1000 - spentOn(s, items[i].id, now))
  return now + curLeft + totalPlannedSec(items.slice(i + 1)) * 1000
}

/** 0:42 · 1:05:09 */
export function fmtClockDuration(ms: number): string {
  const t = Math.max(0, Math.floor(Math.abs(ms) / 1000))
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`
}
/** "8 min", "1 h 15 min" */
export function fmtMinutes(sec: number): string {
  const m = Math.round(sec / 60)
  return m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`
}
/** "2 min behind", "1 min ahead", "on time" */
export function driftText(sec: number | null): string {
  if (sec === null) return ''
  const m = Math.round(Math.abs(sec) / 60)
  return m === 0 ? 'on time' : `${m} min ${sec > 0 ? 'behind' : 'ahead'}`
}
