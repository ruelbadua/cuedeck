import { useEffect, useState } from 'react'
import { AlarmClock, CalendarClock, Play, Plus, Trash2 } from 'lucide-react'
import { COUNTDOWN_PROP, COUNTDOWN_TIMER } from '@shared/overlays'
import { DAY_NAMES, dueActions, isScheduledAction, nextRun, todayKey, upcoming, type ScheduleDo, type ScheduledAction } from '@shared/schedule'
import { computePlayable, useOperator } from './store'
import { useOverlays } from './overlayStore'
import { useControl } from './controlStore'
import { confirmAsk } from './confirm'

const NONE: ScheduledAction[] = []
const RUNS_KEY = 'shepherd.scheduleRuns'
const loadRuns = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem(RUNS_KEY) ?? '{}') as Record<string, string> } catch { return {} } }
const saveRuns = (r: Record<string, string>) => { try { localStorage.setItem(RUNS_KEY, JSON.stringify(r)) } catch { /* still runs; might run again after a restart within two minutes */ } }

/** What an action does, in words. */
export function describeDo(d: ScheduleDo): string {
  const s = useOperator.getState().settings
  switch (d.type) {
    case 'countdown': return 'Start the countdown'
    case 'macro': return `Run macro “${s.macros.find((m) => m.id === d.macroId)?.name ?? 'missing'}”`
    case 'prop': return `${d.op === 'show' ? 'Show' : 'Hide'} “${s.props.find((p) => p.id === d.propId)?.name ?? 'missing'}”`
    case 'goLiveItem': {
      const p = useOperator.getState().playlists.find((x) => x.id === d.playlistId)
      return `Go live: ${p?.name ?? 'a service'}`
    }
    case 'music': return `Play music “${s.audioPlaylists.find((p) => p.id === d.playlistId)?.name ?? 'missing'}”`
    case 'musicFade': return 'Fade the music out'
    case 'black': return 'Black screen'
  }
}

/** Does one scheduled action now. Returns what happened, for the message. */
export async function runScheduled(a: ScheduledAction): Promise<string> {
  const op = useOperator.getState()
  const d = a.do
  switch (d.type) {
    case 'countdown': {
      const cmd = useOverlays.getState().cmd
      await cmd({ type: 'timerReset', id: COUNTDOWN_TIMER }); await cmd({ type: 'timerStart', id: COUNTDOWN_TIMER }); await cmd({ type: 'showProp', id: COUNTDOWN_PROP })
      op.ensureAudience()
      break
    }
    case 'macro': { const r = await window.api.macros.run(d.macroId); if (r.warnings[0]) op.setNotice(r.warnings[0]); break }
    case 'prop': await useOverlays.getState().cmd({ type: d.op === 'show' ? 'showProp' : 'hideProp', id: d.propId }); if (d.op === 'show') op.ensureAudience(); break
    case 'goLiveItem': {
      if (op.playlist?.id !== d.playlistId) await op.openPlaylist(d.playlistId)
      const s = useOperator.getState()
      const first = s.playlist ? computePlayable('playlists', [], null, s.playlist).find((x) => x.id.startsWith(`${d.itemId}:`)) : undefined
      if (!first) throw new Error('That service item is no longer in the service.')
      s.selectItem(d.itemId); s.goLiveSlide(first); s.ensureAudience()
      break
    }
    case 'music': await useControl.getState().audioRequest({ type: 'playPlaylist', playlistId: d.playlistId }); break
    case 'musicFade': await useControl.getState().audioRequest({ type: 'fadeOut' }); break
    case 'black': if (!op.live.black) await op.cmd({ type: 'black' }); break
  }
  return describeDo(d)
}

/** Checks the schedule every 15 seconds and runs what is due (each action at most once a day), with a message each time. */
export function useScheduler(): void {
  const ready = useOperator((s) => s.ready)
  useEffect(() => {
    if (!ready) return
    const tick = () => {
      const list = useOperator.getState().settings.schedule ?? []
      if (!list.length) return
      const runs = loadRuns()
      const due = dueActions(list, new Date(), runs)
      if (!due.length) return
      for (const a of due) runs[a.id] = todayKey(new Date())
      saveRuns(runs)
      for (const a of due) {
        runScheduled(a).then((what) => useOperator.getState().showInfo(`Scheduled ${a.time}: ${what}`))
          .catch((e: Error) => useOperator.getState().setNotice(`Scheduled “${a.name || a.time}” could not run: ${e.message}`))
      }
    }
    tick()
    const t = setInterval(tick, 15_000)
    return () => clearInterval(t)
  }, [ready])
}

/** "Next: Sun 9:55 · Start the countdown", for the service clock. */
export function NextScheduled() {
  const list = useOperator((s) => s.settings.schedule ?? NONE) // a fixed empty list: a new [] each time would re-render for ever
  const [, force] = useState(0)
  useEffect(() => { const t = setInterval(() => force((n) => n + 1), 30_000); return () => clearInterval(t) }, [])
  const u = upcoming(list, new Date())
  if (!u) return null
  const sameDay = u.at.toDateString() === new Date().toDateString()
  return (
    <div className="flex items-center gap-1.5 text-[11px] text-muted" title={u.action.name}>
      <CalendarClock size={12} aria-hidden /> Next: {sameDay ? '' : `${DAY_NAMES[u.at.getDay()]} `}{u.action.time} · {describeDo(u.action.do)}
    </div>
  )
}

const field = 'rounded border border-line bg-base px-2 py-1.5 text-sm text-ink'
const newId = (): string => `s${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`

/** Timers & messages > Schedule: actions that run by themselves at set times. */
export function ScheduleTab() {
  const { settings, saveSetting, playlists, playlist } = useOperator()
  const list = settings.schedule ?? []
  const save = (next: ScheduledAction[]) => void saveSetting('schedule', next.filter(isScheduledAction))
  const put = (a: ScheduledAction) => save(list.map((x) => (x.id === a.id ? a : x)))
  const add = (p: Partial<ScheduledAction>) => save([...list, { id: newId(), name: '', enabled: true, time: '09:55', days: [0], date: null, do: { type: 'countdown' }, ...p }])
  const [busy, setBusy] = useState<string | null>(null)
  const now = new Date()
  const services = playlists.filter((p) => !p.isTemplate)
  const items = (pid: number) => (playlist?.id === pid ? playlist.items : [])
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-muted">Each action runs by itself at its time, on the days you pick (or one date), while CueDeck is open. It runs once a day, up to two minutes late if the computer was busy, and a message says what it did.</p>
      {list.map((a) => {
        const at = nextRun(a, now)
        const doType = a.do.type
        return (
          <div key={a.id} className={`flex flex-col gap-2 rounded-xl border p-3 ${a.enabled ? 'border-line bg-panel' : 'border-line/60 bg-panel/40 opacity-70'}`}>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5 text-xs text-muted"><input type="checkbox" checked={a.enabled} onChange={(e) => put({ ...a, enabled: e.target.checked })} aria-label="On" /> On</label>
              <label className="flex items-center gap-1.5 text-xs text-muted"><AlarmClock size={14} aria-hidden /><input type="time" value={a.time} aria-label="Time" onChange={(e) => e.target.value && put({ ...a, time: e.target.value })} className={field} /></label>
              <div role="group" aria-label="Days" className="flex gap-0.5">
                {DAY_NAMES.map((d, i) => {
                  const on = a.date === null && a.days.includes(i)
                  return <button key={d} aria-pressed={on} onClick={() => { const days = on ? a.days.filter((x) => x !== i) : [...a.days, i].sort(); if (days.length || a.date) put({ ...a, days, date: null }) }}
                    className={`h-7 w-9 rounded-md text-[11px] font-semibold ${on ? 'bg-preview text-onaccent' : 'border border-line text-muted hover:text-ink'}`}>{d}</button>
                })}
              </div>
              <label className="flex items-center gap-1.5 text-xs text-muted">or on
                <input type="date" value={a.date ?? ''} aria-label="One date" onChange={(e) => put({ ...a, date: e.target.value || null, days: e.target.value ? [] : a.days.length ? a.days : [0] })} className={field} />
              </label>
              <span className="ml-auto text-[11px] text-muted">{at ? `Next ${at.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })} ${a.time}` : a.enabled ? 'Date has passed' : 'Off'}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select aria-label="What to do" value={doType} className={field} onChange={(e) => {
                const t = e.target.value as ScheduleDo['type']
                const d: ScheduleDo | null = t === 'countdown' || t === 'musicFade' || t === 'black' ? { type: t }
                  : t === 'macro' ? (settings.macros[0] ? { type: 'macro', macroId: settings.macros[0].id } : null)
                  : t === 'prop' ? (settings.props[0] ? { type: 'prop', op: 'show', propId: settings.props[0].id } : null)
                  : t === 'music' ? (settings.audioPlaylists[0] ? { type: 'music', playlistId: settings.audioPlaylists[0].id } : null)
                  : playlist && playlist.items[0] ? { type: 'goLiveItem', playlistId: playlist.id, itemId: playlist.items[0].id } : null
                if (d) put({ ...a, do: d }); else useOperator.getState().setNotice(t === 'goLiveItem' ? 'Open the service first, then choose its item.' : 'Make one first (a macro, a prop or a music playlist).')
              }}>
                <option value="countdown">Start the countdown</option>
                <option value="goLiveItem">Go live with a service item</option>
                <option value="prop">Show or hide a prop (announcement loop, logo…)</option>
                <option value="music">Play background music</option>
                <option value="musicFade">Fade the music out</option>
                <option value="macro">Run a macro (stream, recording, cameras…)</option>
                <option value="black">Black screen</option>
              </select>
              {a.do.type === 'macro' && <select aria-label="Macro" value={a.do.macroId} className={field} onChange={(e) => put({ ...a, do: { type: 'macro', macroId: e.target.value } })}>{settings.macros.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>}
              {a.do.type === 'prop' && <>
                <select aria-label="Show or hide" value={a.do.op} className={field} onChange={(e) => a.do.type === 'prop' && put({ ...a, do: { ...a.do, op: e.target.value as 'show' | 'hide' } })}><option value="show">Show</option><option value="hide">Hide</option></select>
                <select aria-label="Prop" value={a.do.propId} className={field} onChange={(e) => a.do.type === 'prop' && put({ ...a, do: { ...a.do, propId: e.target.value } })}>{settings.props.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
              </>}
              {a.do.type === 'music' && <select aria-label="Music playlist" value={a.do.playlistId} className={field} onChange={(e) => put({ ...a, do: { type: 'music', playlistId: e.target.value } })}>{settings.audioPlaylists.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}
              {a.do.type === 'goLiveItem' && (() => { const d = a.do; return <>
                <select aria-label="Service" value={d.playlistId} className={field} onChange={(e) => { const pid = Number(e.target.value); const first = items(pid)[0]; put({ ...a, do: { type: 'goLiveItem', playlistId: pid, itemId: first?.id ?? d.itemId } }) }}>
                  {services.map((p) => <option key={p.id} value={p.id}>{p.name}{p.serviceDate ? ` (${p.serviceDate})` : ''}</option>)}
                </select>
                {items(d.playlistId).length > 0
                  ? <select aria-label="Item" value={d.itemId} className={field} onChange={(e) => put({ ...a, do: { ...d, itemId: Number(e.target.value) } })}>{items(d.playlistId).map((i, n) => <option key={i.id} value={i.id}>{n + 1}. {i.title}</option>)}</select>
                  : <span className="text-[11px] text-muted">Open this service to choose its item.</span>}
              </> })()}
              <input value={a.name} maxLength={80} placeholder="Name (optional)" aria-label="Name" onChange={(e) => put({ ...a, name: e.target.value })} className={`${field} min-w-[140px] flex-1`} />
              <button className="flex items-center gap-1 rounded border border-line px-2 py-1.5 text-xs text-ink hover:border-muted disabled:opacity-40" disabled={busy !== null} title="Do it now, to try it"
                onClick={async () => { setBusy(a.id); try { const w = await runScheduled(a); useOperator.getState().showInfo(`Tried: ${w}`) } catch (e) { useOperator.getState().setNotice((e as Error).message) } finally { setBusy(null) } }}><Play size={12} aria-hidden /> Try now</button>
              <button aria-label="Delete this action" className="grid h-8 w-8 place-items-center rounded text-muted hover:bg-raised hover:text-live" onClick={async () => { if (await confirmAsk('Delete this scheduled action?', { danger: true, ok: 'Delete', title: 'Delete scheduled action' })) save(list.filter((x) => x.id !== a.id)) }}><Trash2 size={14} /></button>
            </div>
          </div>
        )
      })}
      {list.length === 0 && <p className="rounded-xl border border-dashed border-line p-4 text-center text-sm text-muted">Nothing scheduled yet. Start with one of the ideas below.</p>}
      <div className="flex flex-wrap gap-2">
        <button className="flex items-center gap-1.5 rounded border border-line bg-raised px-2.5 py-2 text-xs hover:border-muted" onClick={() => add({ name: 'Countdown', time: '09:55', days: [0], do: { type: 'countdown' } })}><Plus size={13} aria-hidden /> Countdown at 9:55 on Sundays</button>
        {settings.props.some((p) => p.kind === 'slideshow') && <button className="flex items-center gap-1.5 rounded border border-line bg-raised px-2.5 py-2 text-xs hover:border-muted" onClick={() => add({ name: 'Announcements', time: '09:30', days: [0], do: { type: 'prop', op: 'show', propId: settings.props.find((p) => p.kind === 'slideshow')!.id } })}><Plus size={13} aria-hidden /> Announcement loop at 9:30</button>}
        {playlist && playlist.items[0] && <button className="flex items-center gap-1.5 rounded border border-line bg-raised px-2.5 py-2 text-xs hover:border-muted" onClick={() => add({ name: 'Welcome', time: '10:00', days: playlist.serviceDate ? [] : [0], date: playlist.serviceDate ?? null, do: { type: 'goLiveItem', playlistId: playlist.id, itemId: playlist.items[0].id } })}><Plus size={13} aria-hidden /> Go live with “{playlist.items[0].title}” at 10:00</button>}
        <button className="flex items-center gap-1.5 rounded border border-line bg-raised px-2.5 py-2 text-xs hover:border-muted" disabled={list.length >= 40} onClick={() => add({})}><Plus size={13} aria-hidden /> Blank action</button>
      </div>
    </div>
  )
}
