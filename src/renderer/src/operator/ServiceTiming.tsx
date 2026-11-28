import { useEffect, useMemo, useState } from 'react'
import { create } from 'zustand'
import { AlarmClock, Clock3, Keyboard, ListOrdered, Play, RotateCcw, Timer } from 'lucide-react'
import { driftSec, driftText, EMPTY_CLOCK, expectedEnd, fmtClockDuration, fmtMinutes, itemLive, spentOn, totalPlannedSec, type ServiceClockState } from '@shared/serviceTiming'
import { normalizeCombo, RESERVED_KEYS, resolveBindings } from '@shared/shortcuts'
import type { PlaylistItem } from '@shared/types'
import { useOperator } from './store'
import { NextScheduled } from './Scheduler'

/**
 * The service clock, kept per service and remembered on this computer (so a restart in the middle of the service does not lose it).
 * It starts with the first item sent live, or with Start; every item's time on screen is added up as it goes.
 */
interface Clock { byPlaylist: Record<string, ServiceClockState>; live: (playlistId: number, itemId: number) => void; start: (playlistId: number) => void; reset: (playlistId: number) => void }
const KEY = 'shepherd.serviceClock'
const load = (): Record<string, ServiceClockState> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, ServiceClockState> } catch { return {} } }
const save = (v: Record<string, ServiceClockState>) => { try { localStorage.setItem(KEY, JSON.stringify(v)) } catch { /* the clock still runs */ } }
export const useServiceClock = create<Clock>((set, get) => ({
  byPlaylist: load(),
  live: (pid, itemId) => {
    const cur = get().byPlaylist[pid] ?? EMPTY_CLOCK
    // A clock left from another day starts again.
    const fresh = cur.startedAt && new Date(cur.startedAt).toDateString() !== new Date().toDateString() ? EMPTY_CLOCK : cur
    const next = itemLive(fresh, itemId, Date.now())
    if (next === cur) return
    const all = { ...get().byPlaylist, [pid]: next }
    save(all); set({ byPlaylist: all })
  },
  start: (pid) => { const all = { ...get().byPlaylist, [pid]: { ...EMPTY_CLOCK, startedAt: Date.now() } }; save(all); set({ byPlaylist: all }) },
  reset: (pid) => { const all = { ...get().byPlaylist }; delete all[pid]; save(all); set({ byPlaylist: all }) }
}))

/** Follows what goes live: the service item it belongs to is timed. */
export function useServiceClockTracking(): void {
  const liveId = useOperator((s) => s.live.current?.id ?? null)
  const rehearsal = useOperator((s) => s.live.rehearsal)
  useEffect(() => {
    if (!liveId || rehearsal) return
    const p = useOperator.getState().playlist
    const item = p?.items.find((i) => liveId.startsWith(`${i.id}:`))
    if (p && item) useServiceClock.getState().live(p.id, item.id)
  }, [liveId, rehearsal])
}

function useNow(ms = 1000): number {
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t) }, [ms])
  return now
}
const time = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

/**
 * The right column's service clock: the time of day, how long the service has run, ahead or behind the plan, the item on screen
 * against its planned time (it turns amber near the end and red when over), and when the service should end.
 */
export function ServiceClockPanel() {
  const p = useOperator((s) => s.playlist)
  const clocks = useServiceClock((s) => s.byPlaylist)
  const { start, reset } = useServiceClock()
  const now = useNow()
  if (!p) return null
  const c = clocks[p.id] ?? EMPTY_CLOCK
  const items = p.items.map((i) => ({ id: i.id, plannedSec: i.plannedSec ?? null }))
  const planned = totalPlannedSec(items)
  const drift = driftSec(items, c, now)
  const end = expectedEnd(items, c, now)
  const cur = c.currentId !== null ? p.items.find((i) => i.id === c.currentId) ?? null : null
  const spent = cur ? spentOn(c, cur.id, now) : 0
  const target = cur?.plannedSec ? cur.plannedSec * 1000 : 0
  const ratio = target ? spent / target : 0
  const tone = !target ? 'text-ink' : ratio >= 1 ? 'text-live' : ratio >= 0.85 ? 'text-warn' : 'text-ok'
  const bar = !target ? 'bg-muted' : ratio >= 1 ? 'bg-live' : ratio >= 0.85 ? 'bg-warn' : 'bg-ok'
  const driftTone = drift === null ? '' : drift > 120 ? 'bg-live/15 text-live' : drift > 30 ? 'bg-warn/15 text-warn' : 'bg-ok/15 text-ok'
  return (
    <section aria-label="Service clock" className="flex flex-col gap-2 border-b border-line px-3 py-2.5">
      <div className="flex items-center gap-3">
        <div className="flex items-baseline gap-1.5"><Clock3 size={14} aria-hidden className="self-center text-muted" /><span className="text-lg font-bold tabular-nums text-ink">{time(now)}</span></div>
        <div className="ml-auto flex items-center gap-1.5">
          {c.startedAt
            ? <span className="flex items-center gap-1 text-sm font-semibold tabular-nums text-ink" title="Time since the service started"><Timer size={14} aria-hidden className="text-muted" />{fmtClockDuration(now - c.startedAt)}</span>
            : <button onClick={() => start(p.id)} className="flex items-center gap-1 rounded-lg border border-line px-2 py-1 text-xs text-ink hover:border-muted" title="Start the service clock now (it also starts by itself with the first Go Live)"><Play size={12} aria-hidden /> Start</button>}
          {c.startedAt && <button onClick={() => reset(p.id)} aria-label="Reset the service clock" title="Reset the service clock" className="grid h-6 w-6 place-items-center rounded-md text-muted hover:bg-raised hover:text-ink"><RotateCcw size={13} /></button>}
        </div>
      </div>
      {drift !== null && <div className={`self-start rounded-full px-2 py-0.5 text-[11px] font-semibold ${driftTone}`}>{driftText(drift)}</div>}
      {cur && (
        <div className="flex flex-col gap-1">
          <div className="flex items-baseline gap-2 text-xs">
            <span className="min-w-0 flex-1 truncate text-muted">{cur.title}</span>
            <span className={`shrink-0 font-semibold tabular-nums ${tone}`}>{fmtClockDuration(spent)}{target ? ` / ${fmtClockDuration(target)}` : ''}</span>
          </div>
          {target > 0 && <div className="h-1.5 overflow-hidden rounded-full bg-raised"><div className={`h-full rounded-full transition-[width] duration-700 ${bar}`} style={{ width: `${Math.min(100, ratio * 100)}%` }} /></div>}
          {target > 0 && ratio >= 1 && <span role="status" className="text-[11px] font-semibold text-live">{fmtMinutes(Math.max(60, (spent - target) / 1000))} over</span>}
        </div>
      )}
      <NextScheduled />
      <div className="flex items-center gap-2 text-[11px] text-muted">
        <ListOrdered size={12} aria-hidden />
        {planned ? <span>Planned {fmtMinutes(planned)}{end ? ` · ends about ${time(end)}` : ''}</span> : <span>Set planned minutes per item (details on the right) to see ahead / behind.</span>}
      </div>
    </section>
  )
}

/** Keys that cannot be item or slide hotkeys: the app's own shortcuts and the reserved keys. */
export function takenKeys(shortcuts: Record<string, string[]>): Set<string> {
  const b = resolveBindings(shortcuts)
  return new Set([...Object.values(b).flat(), ...RESERVED_KEYS])
}

/** Records one key press as a hotkey (letters, digits, F-keys, with Shift / Alt / Ctrl). */
export function HotkeyInput({ value, onChange, label, taken }: { value: string | null; onChange: (k: string | null) => void; label: string; taken: Set<string> }) {
  const [listening, setListening] = useState(false)
  const [error, setError] = useState<string | null>(null)
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <button type="button" aria-label={label} onClick={() => { setListening(true); setError(null) }} onBlur={() => setListening(false)}
          onKeyDown={(e) => {
            if (!listening) return
            e.preventDefault(); e.stopPropagation()
            if (e.key === 'Escape') { setListening(false); return }
            if (e.key === 'Backspace' || e.key === 'Delete') { onChange(null); setListening(false); setError(null); return }
            if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return
            const k = normalizeCombo([e.ctrlKey || e.metaKey ? 'Ctrl' : '', e.altKey ? 'Alt' : '', e.shiftKey ? 'Shift' : '', e.key.length === 1 ? e.key.toUpperCase() : e.key].filter(Boolean).join('+'))
            if (!k) { setError('Use a letter, a digit or F1–F12, with Shift, Alt or Ctrl if you like.'); return }
            if (taken.has(k)) { setError(`${k} is already a shortcut of the app. Try another key, or add Shift or Alt.`); return }
            onChange(k); setListening(false); setError(null)
          }}
          className={`flex h-8 min-w-[110px] items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold ${listening ? 'border-preview bg-preview/10 text-preview' : 'border-line bg-base text-ink hover:border-muted'}`}>
          <Keyboard size={13} aria-hidden />{listening ? 'Press a key…' : value ?? 'Set a key'}
        </button>
        {value && !listening && <button type="button" onClick={() => onChange(null)} className="text-xs text-muted underline hover:text-ink">Remove</button>}
      </div>
      {error && <span role="alert" className="text-[11px] text-warn">{error}</span>}
    </div>
  )
}

/** Planned time, hotkey and (for songs) arrangement of a service item: in the item's details on the right. */
export function ItemTimingFields({ item }: { item: PlaylistItem }) {
  const patchItem = useOperator((s) => s.patchItem)
  const shortcuts = useOperator((s) => s.settings.shortcuts)
  const taken = useMemo(() => takenKeys(shortcuts), [shortcuts])
  const [min, setMin] = useState(item.plannedSec ? String(Math.round(item.plannedSec / 6) / 10) : '')
  useEffect(() => setMin(item.plannedSec ? String(Math.round(item.plannedSec / 6) / 10) : ''), [item.id, item.plannedSec])
  const commit = () => { const v = Number(min.replace(',', '.')); const sec = min.trim() === '' || !(v > 0) ? null : Math.min(360 * 60, Math.round(v * 60)); if (sec !== (item.plannedSec ?? null)) patchItem(item.id, { plannedSec: sec }) }
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-line bg-base/40 p-3">
      <label className="flex items-center justify-between gap-2 text-xs text-muted"><span className="flex items-center gap-1.5"><AlarmClock size={13} aria-hidden /> Planned time</span>
        <span className="flex items-center gap-1.5"><input value={min} inputMode="decimal" aria-label="Planned minutes" placeholder="–" onChange={(e) => setMin(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
          className="h-8 w-16 rounded-lg border border-line bg-base px-2 text-right text-sm tabular-nums text-ink" /> min</span>
      </label>
      <div className="flex items-center justify-between gap-2 text-xs text-muted"><span className="flex items-center gap-1.5"><Keyboard size={13} aria-hidden /> Hotkey</span>
        <HotkeyInput value={item.hotkey ?? null} taken={taken} label="Hotkey for this item" onChange={(k) => patchItem(item.id, { hotkey: k })} />
      </div>
      {item.hotkey && <p className="text-[11px] text-muted">Press {item.hotkey} anywhere (not while typing) to put this item’s first slide on screen.</p>}
      {item.type === 'song' && !item.missing && (
        <label className="flex items-center justify-between gap-2 text-xs text-muted">Arrangement
          <select value={item.arrangement?.id ?? ''} onChange={(e) => patchItem(item.id, { arrangement: e.target.value || null })} className="h-8 max-w-[170px] rounded-lg border border-line bg-base px-2 text-xs text-ink">
            <option value="">As written</option>
            {(item.arrangements ?? []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </label>
      )}
      {item.type === 'song' && !item.missing && !(item.arrangements ?? []).length && <p className="text-[11px] text-muted">Make arrangements in Songs (Arrangement above the slides), then choose one here.</p>}
      {item.arrangement && <p className="font-mono text-[11px] text-muted">{item.arrangement.short}</p>}
    </div>
  )
}
