import { Monitor, RefreshCw } from 'lucide-react'
import { useOperator } from './store'

const field = 'rounded-lg border border-line bg-base p-2 text-sm text-ink'
const btn = 'flex items-center gap-1.5 rounded-lg border border-line bg-raised px-3 py-2 text-sm text-ink hover:border-muted'

/** Opens, closes and places the audience screen or the stage screen. Uses the same actions as the top bar and Settings. */
export function ScreenPanel({ kind }: { kind: 'audience' | 'stage' }) {
  const { settings, saveSetting, displays, refreshDisplays, audience, stage, toggleAudience, toggleStage, setAudienceFullscreen, setStageFullscreen, live, cmd, setDialog } = useOperator()
  const st = kind === 'audience' ? audience : stage
  const toggle = kind === 'audience' ? toggleAudience : toggleStage
  const setFull = kind === 'audience' ? setAudienceFullscreen : setStageFullscreen
  const key = kind === 'audience' ? 'audienceDisplayId' : 'stageDisplayId'
  const name = kind === 'audience' ? 'Audience screen' : 'Stage screen'
  return (
    <section aria-label={name} className="flex flex-wrap items-end gap-3 rounded-xl border border-line bg-panel p-4">
      <div className="mr-2 flex items-center gap-2.5">
        <span className={`grid h-9 w-9 place-items-center rounded-lg ${st.open ? 'bg-ok/15 text-ok' : 'bg-raised text-muted'}`}><Monitor size={18} aria-hidden /></span>
        <div>
          <div className="text-sm font-semibold text-ink">{name}</div>
          <div className="text-xs text-muted" role="status">{st.open ? (st.mode === 'fullscreen' ? `Full screen on ${st.displayLabel ?? 'a display'}` : 'Open in a window') : 'Closed'}</div>
        </div>
      </div>
      <button aria-pressed={st.open} onClick={() => void toggle()} className={`${btn} ${st.open ? 'border-ok text-ok' : ''}`}>{st.open ? 'Close' : 'Open'}</button>
      <label className="flex min-w-[220px] flex-col gap-1 text-xs text-muted">Show it on
        <select className={field} value={settings[key] ?? ''} onChange={(e) => void saveSetting(key, e.target.value === '' ? null : Number(e.target.value))}>
          <option value="">Automatic</option>
          {displays.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
        </select>
      </label>
      <button className={btn} onClick={() => void refreshDisplays()}><RefreshCw size={14} aria-hidden /> Refresh displays</button>
      {st.open && displays.length > 1 && <button className={btn} onClick={() => void setFull(st.mode !== 'fullscreen')}>{st.mode === 'fullscreen' ? 'Move to a window' : 'Go full screen'}</button>}
      {kind === 'audience' && (
        <button aria-pressed={live.testPattern} className={`${btn} ${live.testPattern ? 'border-warn text-warn' : ''}`} onClick={() => cmd({ type: 'testPattern' })}>{live.testPattern ? 'Hide test pattern' : 'Test pattern'}</button>
      )}
      <button className={btn} onClick={() => setDialog('settings')}>Display settings…</button>
      {st.warning && <p role="alert" className="w-full text-xs text-warn">{st.warning}</p>}
    </section>
  )
}
