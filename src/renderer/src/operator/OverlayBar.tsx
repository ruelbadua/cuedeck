import { useState } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { activeMessages, allTimers, COUNTDOWN_TIMER, runtimeOf } from '@shared/overlays'
import { openModule } from './navigation'
import { DEFAULT_QUICK_SECONDS, MAX_QUICK_TEXT, QUICK_DURATIONS, type QuickPosition } from '@shared/chat'
import { clockText, timerText, useNow } from '../components/OverlayLayer'
import { useOverlays } from './overlayStore'
import { useOperator } from './store'
import { TimerButtons } from './TimerButtons'
import { ScoreboardFields } from './ShowSetup'

const chip = 'rounded border px-2.5 py-1 text-xs'

/** Quick controls for timers, messages and props, in one strip above the playback controls. */
export function OverlayBar() {
  const { state, open, setOpen, cmd, quick } = useOverlays()
  const settings = useOperator((s) => s.settings)
  const saveSetting = useOperator((s) => s.saveSetting)
  const now = useNow(250)
  const [text, setText] = useState('')
  const [seconds, setSeconds] = useState<number>(DEFAULT_QUICK_SECONDS)
  const [position, setPosition] = useState<QuickPosition>('lower')
  const msgs = activeMessages(state, now)
  const quickOn = msgs.filter((m) => m.key.startsWith('quick-'))
  const showing = msgs.length + state.props.length
  const timers = allTimers(settings)
  const none = settings.timers.length + settings.messages.length + settings.props.length === 0
  return (
    <section aria-label="Timers, messages and props" className="border-t border-line bg-panel">
      <div className="flex items-center gap-3 px-4 py-1 text-xs text-muted">
        <button aria-expanded={open} onClick={() => setOpen(!open)} className="flex items-center gap-1 rounded px-1.5 py-1 text-ink hover:bg-raised">
          {open ? <ChevronDown size={14} /> : <ChevronUp size={14} />} Timers, messages and props
        </button>
        <span role="status">{showing ? `${msgs.length} message${msgs.length === 1 ? '' : 's'} and ${state.props.length} prop${state.props.length === 1 ? '' : 's'} showing` : 'Nothing showing over the slides'}</span>
        {showing > 0 && <button className={`${chip} border-warn text-warn`} onClick={() => void cmd({ type: 'hideAll' })}>Hide all overlays</button>}
        {!open && timers.filter((t) => t.id !== COUNTDOWN_TIMER || runtimeOf(state, t.id).status !== 'stopped').slice(0, 2).map((t) => <span key={t.id} className="tabular-nums text-ink">{t.name}: {timerText(t, state, now)}</span>)}
      </div>
      {open && (
        <div className="flex flex-wrap items-start gap-x-6 gap-y-2 px-4 pb-2 text-xs">
          {none && <p className="text-muted">Nothing is set up yet. Open Timers &amp; messages to create timers, messages and props.<button className="ml-2 underline" onClick={() => void openModule('overlays')}>Open Timers &amp; messages</button></p>}
          {timers.length > 0 && (
            <div className="flex flex-col gap-1">
              <h3 className="font-semibold text-muted">Timers</h3>
              {timers.map((t) => {
                return (
                  <div key={t.id} className="flex items-center gap-2">
                    <span className="w-32 truncate" title={t.name}>{t.name}</span>
                    <span className="w-16 text-right text-sm font-semibold tabular-nums">{t.kind === 'clock' ? clockText(now) : timerText(t, state, now)}</span>
                    <TimerButtons timer={t} size="small" />
                  </div>
                )
              })}
            </div>
          )}
          {settings.messages.length > 0 && (
            <div className="flex max-w-[460px] flex-col gap-1">
              <h3 className="font-semibold text-muted">Messages <span className="font-normal">(click to show or hide)</span></h3>
              <div className="flex flex-wrap gap-1.5">
                {settings.messages.map((m) => {
                  const on = msgs.some((x) => x.key === m.id)
                  return <button key={m.id} aria-pressed={on} title={m.text} className={`${chip} ${on ? 'border-live bg-live/15 text-live' : 'border-line bg-raised text-ink hover:border-muted'}`}
                    onClick={() => void cmd(on ? { type: 'hideMessage', id: m.id } : { type: 'showMessage', message: m })}>{on ? '● ' : ''}{m.name} <span className="text-muted">({m.target === 'both' ? 'both' : m.target})</span></button>
                })}
              </div>
            </div>
          )}
          {settings.props.length > 0 && (
            <div className="flex max-w-[360px] flex-col gap-1">
              <h3 className="font-semibold text-muted">Props</h3>
              <div className="flex flex-wrap gap-1.5">
                {settings.props.map((p) => {
                  const on = state.props.includes(p.id)
                  return <button key={p.id} aria-pressed={on} className={`${chip} ${on ? 'border-live bg-live/15 text-live' : 'border-line bg-raised text-ink hover:border-muted'}`}
                    onClick={() => void cmd({ type: 'toggleProp', id: p.id })}>{on ? '● ' : ''}{p.name}</button>
                })}
              </div>
            </div>
          )}
          {settings.props.filter((p) => p.kind === 'scoreboard').map((p) => (
            <div key={p.id} className="flex flex-col gap-1">
              <h3 className="font-semibold text-muted">{p.name} <span className="font-normal">{state.props.includes(p.id) ? '(on screen)' : '(hidden)'}</span></h3>
              <ScoreboardFields compact p={p} timers={timers} onPatch={(x) => void saveSetting('props', settings.props.map((q) => (q.id === p.id ? { ...q, ...x } : q)))} />
            </div>
          ))}
          <form className="flex flex-col gap-1" onSubmit={(e) => e.preventDefault()}>
            <label htmlFor="quick-msg" className="font-semibold text-muted">Quick overlay <span className="font-normal">(a short announcement over the screen)</span></label>
            <input id="quick-msg" value={text} maxLength={MAX_QUICK_TEXT} onChange={(e) => setText(e.target.value)} placeholder="Type, then choose where it shows…"
              className="w-80 rounded border border-line bg-base px-2 py-1 text-sm text-ink" />
            <div className="flex flex-wrap items-center gap-1.5">
              <label className="flex items-center gap-1 text-muted">Stays
                <select aria-label="Quick overlay time" value={seconds} onChange={(e) => setSeconds(Number(e.target.value))} className="rounded border border-line bg-base px-1.5 py-1 text-ink">
                  {QUICK_DURATIONS.map((d) => <option key={d} value={d}>{d} s</option>)}
                </select>
              </label>
              <label className="flex items-center gap-1 text-muted">Place
                <select aria-label="Quick overlay position" value={position} onChange={(e) => setPosition(e.target.value as QuickPosition)} className="rounded border border-line bg-base px-1.5 py-1 text-ink">
                  <option value="lower">Lower third</option><option value="top">Top</option><option value="center">Center</option>
                </select>
              </label>
              {(['audience', 'stage', 'both'] as const).map((t) => (
                <button key={t} type="button" className={`${chip} border-line bg-raised hover:border-muted`} disabled={!text.trim()}
                  onClick={() => { void quick({ text, target: t, seconds, position }); setText('') }}>{t === 'audience' ? 'To audience' : t === 'stage' ? 'To stage' : 'To both'}</button>
              ))}
            </div>
            {quickOn.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {quickOn.map((m) => (
                  <button key={m.key} type="button" title="Hide this announcement now" className={`${chip} border-live bg-live/15 text-live`} onClick={() => void cmd({ type: 'hideMessage', id: m.key })}>
                    ● {m.def.text.length > 28 ? `${m.def.text.slice(0, 27)}…` : m.def.text} — hide
                  </button>
                ))}
              </div>
            )}
          </form>
        </div>
      )}
    </section>
  )
}
