import { useEffect, useState } from 'react'
import { Download, RefreshCw, RotateCw, Sparkles } from 'lucide-react'
import { DEFAULT_UPDATES, describeUpdate, initialUpdateState, parseRepo, type UpdateState } from '@shared/updates'
import { Card, Row, Toggle } from './settingsUi'
import { confirmAsk } from './confirm'
import { useOperator } from './store'

const field = 'rounded-lg border border-line bg-base p-2 text-sm text-ink'
const secondary = 'flex items-center gap-1.5 rounded-lg border border-line bg-raised px-3 py-2 text-sm text-ink hover:border-muted disabled:opacity-45'

/** The update state from the main process, kept current. */
export function useUpdates(): UpdateState {
  const [s, setS] = useState<UpdateState>(() => initialUpdateState(''))
  useEffect(() => {
    const api = window.api.updates
    if (!api) return
    const off = api.onState((n) => { if (n && typeof n === 'object') setS(n) })
    void api.state().then((n) => { if (n && typeof n === 'object' && 'status' in n) setS(n) }).catch(() => undefined)
    return off
  }, [])
  return s
}

/** Settings > General > Updates: check, download, restart to install, and where releases come from. */
export function UpdatesCard() {
  const { settings, saveSetting, live } = useOperator()
  const u = settings.updates ?? DEFAULT_UPDATES
  const st = useUpdates()
  const [repo, setRepo] = useState(u.repo)
  useEffect(() => setRepo(u.repo), [u.repo])
  const parsed = parseRepo(repo)
  const busy = st.status === 'checking' || st.status === 'downloading'
  const restart = async () => {
    const onAir = !!live.current && !live.black && !live.rehearsal
    if (onAir && !await confirmAsk('Something is on the audience screen. Restarting closes every screen for a moment while the update installs. Restart now?')) return
    await window.api.updates.install()
  }
  return (
    <Card title="Updates">
      <div className="flex items-start gap-3 rounded-lg border border-line bg-raised/40 p-3" role="status" aria-live="polite">
        <Sparkles size={18} aria-hidden className={st.status === 'ready' || st.status === 'available' ? 'text-ok' : 'text-muted'} />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium text-ink">{describeUpdate(st)}</div>
          <div className="mt-0.5 text-xs text-muted">This is version {st.current || '—'}{st.source ? ` · releases from ${st.source}` : ''}{st.checkedAt ? ` · checked ${new Date(st.checkedAt).toLocaleString()}` : ''}</div>
          {st.status === 'downloading' && <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-base"><div className="h-full rounded-full bg-preview transition-[width]" style={{ width: `${Math.max(2, st.percent)}%` }} /></div>}
          {st.notes && (st.status === 'available' || st.status === 'downloading' || st.status === 'ready') && (
            <details className="mt-2 text-xs"><summary className="cursor-pointer text-ink">What is new in {st.version}</summary><p className="mt-1 whitespace-pre-wrap">{st.notes}</p></details>
          )}
        </div>
        <div className="flex shrink-0 flex-col gap-1.5">
          {st.status === 'ready' ? <button className={`${secondary} border-ok text-ok`} onClick={() => void restart()}><RotateCw size={14} aria-hidden /> Restart and update</button>
            : st.status === 'available' ? <button className={`${secondary} border-preview text-preview`} onClick={() => void window.api.updates.download()}><Download size={14} aria-hidden /> Download</button>
            : <button className={secondary} disabled={busy || st.status === 'unsupported'} onClick={() => void window.api.updates.check()}><RefreshCw size={14} aria-hidden className={st.status === 'checking' ? 'animate-spin' : ''} /> Check now</button>}
        </div>
      </div>
      <Row label="Update automatically" hint="Checks when CueDeck starts and every 6 hours, downloads in the background, and installs when you close CueDeck. It never restarts by itself during a service.">
        <Toggle on={u.auto} label="Update automatically" onChange={(v) => void saveSetting('updates', { ...u, auto: v })} />
      </Row>
      <Row label="Test versions" hint="Also take pre-releases (for trying new features before a Sunday).">
        <Toggle on={u.prerelease} label="Take test versions" onChange={(v) => void saveSetting('updates', { ...u, prerelease: v })} />
      </Row>
      <Row label="GitHub repository" hint="Where the releases are published, as owner/name or its github.com address. Leave empty to use the one the installer was built from.">
        <div className="flex items-center gap-1.5">
          <input aria-label="Update repository" placeholder="owner/name" spellCheck={false} value={repo} onChange={(e) => setRepo(e.target.value)} className={`${field} w-56 ${parsed === null ? 'border-live' : ''}`}
            onKeyDown={(e) => { if (e.key === 'Enter' && parsed !== null) void saveSetting('updates', { ...u, repo: parsed }) }} />
          <button className={secondary} disabled={parsed === null || parsed === u.repo} onClick={() => { if (parsed !== null) void saveSetting('updates', { ...u, repo: parsed }) }}>Save</button>
        </div>
      </Row>
      {parsed === null && <span role="alert" className="text-live">Write the repository as owner/name, for example my-church/shepherd.</span>}
    </Card>
  )
}

/** Tells the operator once when an update has been downloaded (it installs when CueDeck closes). */
export function UpdateNotice() {
  const st = useUpdates()
  const [told, setTold] = useState<string | null>(null)
  useEffect(() => {
    if (st.status === 'ready' && st.version && told !== st.version) {
      setTold(st.version)
      useOperator.getState().showInfo(`CueDeck ${st.version} is ready. It installs when you close the app (or Settings › General › Restart and update).`)
    }
  }, [st.status, st.version, told])
  return null
}
