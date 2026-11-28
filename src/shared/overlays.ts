import type { CountdownScreen, MessageDef, OverlayCommand, OverlayState, PropDef, ShownMessage, TimerDef, TimerRuntime } from './types'

export const initialOverlay: OverlayState = { timers: {}, messages: [], props: [], revision: 0 }
const STOPPED: TimerRuntime = { status: 'stopped', startedAt: null, elapsedMs: 0 }
export const runtimeOf = (s: OverlayState, id: string): TimerRuntime => s.timers[id] ?? STOPPED

/** Applies one operator command. `now` is passed in so the logic is pure and testable. */
export function reduceOverlay(s: OverlayState, c: OverlayCommand, now: number): OverlayState {
  const next = (p: Partial<OverlayState>): OverlayState => ({ ...s, ...p, revision: s.revision + 1 })
  switch (c.type) {
    case 'timerStart': {
      const r = runtimeOf(s, c.id)
      return r.status === 'running' ? s : next({ timers: { ...s.timers, [c.id]: { status: 'running', startedAt: now, elapsedMs: r.elapsedMs } } })
    }
    case 'timerPause': {
      const r = runtimeOf(s, c.id)
      if (r.status !== 'running') return s
      return next({ timers: { ...s.timers, [c.id]: { status: 'paused', startedAt: null, elapsedMs: r.elapsedMs + (now - (r.startedAt ?? now)) } } })
    }
    case 'timerReset':
      return next({ timers: { ...s.timers, [c.id]: { ...STOPPED } } })
    case 'showMessage': {
      const m: ShownMessage = { key: c.message.id, def: c.message, shownAt: now, hideAt: c.message.autoHideSec > 0 ? now + c.message.autoHideSec * 1000 : null }
      return next({ messages: [...s.messages.filter((x) => x.key !== m.key), m] })
    }
    case 'hideMessage':
      return s.messages.some((m) => m.key === c.id) ? next({ messages: s.messages.filter((m) => m.key !== c.id) }) : s
    case 'hideAllMessages':
      return s.messages.length ? next({ messages: [] }) : s
    case 'showProp':
      return s.props.includes(c.id) ? s : next({ props: [...s.props, c.id] })
    case 'hideProp':
      return s.props.includes(c.id) ? next({ props: s.props.filter((p) => p !== c.id) }) : s
    case 'toggleProp':
      return next({ props: s.props.includes(c.id) ? s.props.filter((p) => p !== c.id) : [...s.props, c.id] })
    case 'hideAll':
      return s.messages.length || s.props.length ? next({ messages: [], props: [] }) : s
  }
}

/** Messages that are still on screen (an auto-hide message disappears by itself). */
export const activeMessages = (s: OverlayState, now: number): ShownMessage[] => s.messages.filter((m) => m.hideAt === null || now < m.hideAt)

/** Milliseconds until the next time it is HH:MM on the local clock. */
export function msUntilTime(hhmm: string, now: number): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm)
  const h = m ? Number(m[1]) : 0
  const min = m ? Number(m[2]) : 0
  const target = new Date(now)
  target.setHours(h, min, 0, 0)
  if (target.getTime() <= now) target.setDate(target.getDate() + 1)
  return target.getTime() - now
}

export interface TimerValue { ms: number; done: boolean; direction: 'down' | 'up' }

/** The timer's current value. Negative `ms` means it is past zero (only when overrun is "continue"). */
export function timerValue(def: TimerDef, rt: TimerRuntime, now: number): TimerValue {
  const elapsed = rt.elapsedMs + (rt.status === 'running' && rt.startedAt !== null ? now - rt.startedAt : 0)
  switch (def.kind) {
    case 'countdown': {
      const left = def.durationSec * 1000 - elapsed
      return { ms: def.overrun === 'stop' ? Math.max(0, left) : left, done: left <= 0, direction: 'down' }
    }
    case 'countup': return { ms: elapsed, done: false, direction: 'up' }
    case 'toTime': return { ms: msUntilTime(def.toTime, now), done: false, direction: 'down' }
    default: return { ms: 0, done: false, direction: 'up' }
  }
}

/** "5:00", "0:07", "1:05:00", "-0:12". Countdowns round up so the display never shows 0:00 before the end. */
export function formatTimer(v: TimerValue): string {
  const neg = v.ms < 0
  const abs = Math.abs(v.ms)
  const total = v.direction === 'down' ? Math.ceil(abs / 1000) : Math.floor(abs / 1000)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const sec = total % 60
  const body = h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`
  return neg && total > 0 ? `-${body}` : body
}

export const DEFAULT_MESSAGE: Omit<MessageDef, 'id' | 'name' | 'text'> = {
  target: 'audience', position: 'lower', autoHideSec: 0, scroll: false, fontScale: 100, color: '#ffffff', background: '#000000', opacity: 70
}
export const DEFAULT_PROP: Omit<PropDef, 'id' | 'name'> = {
  kind: 'text', assetId: null, text: '', timerId: null, x: 70, y: 4, w: 26, h: 12, opacity: 100, color: '#ffffff', fontScale: 100
}
export const DEFAULT_TIMER: Omit<TimerDef, 'id' | 'name'> = { kind: 'countdown', durationSec: 300, toTime: '09:30', overrun: 'stop' }

export const clockText = (now: number, seconds = false): string =>
  new Date(now).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', ...(seconds ? { second: '2-digit' } : {}) })

/** The text a timer shows right now ("5:00", "-0:12", or the time of day for a clock). */
export function timerText(def: TimerDef | undefined, overlay: OverlayState, now: number): string {
  if (!def) return ''
  if (def.kind === 'clock') return clockText(now, true)
  return formatTimer(timerValue(def, runtimeOf(overlay, def.id), now))
}

/** What a screen the audience can see gets while the operator is rehearsing: no messages or props. Timers keep running. */
export const hiddenFromAudience = (o: OverlayState): OverlayState => ({ ...o, messages: [], props: [] })

/** The countdown screen is switched on and off like a prop, under this id; its timer runs under COUNTDOWN_TIMER. */
export const COUNTDOWN_PROP = '__countdown'
export const COUNTDOWN_TIMER = 'cd:main'
/** The timer behind the countdown screen, built from its settings so it follows every change made in the Countdown window. */
/**
 * Every timer there is: the Countdown screen's own timer first (made and changed in the Countdown editor), then the timers made under
 * Timers & messages. Props, the stage display, the overlay bar, macros and phones all pick from this one list, so a countdown set up in
 * the editor can be shown as a prop or on the stage, and starting it anywhere starts the same clock.
 */
export function allTimers(s: { countdown: CountdownScreen; timers: TimerDef[] }): TimerDef[] {
  return [countdownTimer(s.countdown), ...s.timers.filter((t) => t.id !== COUNTDOWN_TIMER)]
}

export function countdownTimer(c: CountdownScreen): TimerDef {
  return { id: COUNTDOWN_TIMER, name: 'Countdown screen', kind: c.mode === 'duration' ? 'countdown' : c.mode === 'toTime' ? 'toTime' : 'clock', durationSec: c.durationSec, toTime: c.toTime, overrun: c.overrun }
}
