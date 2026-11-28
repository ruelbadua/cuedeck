import { useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, CheckCircle2, Cpu, Eye, EyeOff, Gauge, HardDrive, Lightbulb, MemoryStick, MonitorSmartphone, RotateCcw, TriangleAlert } from 'lucide-react'
import { PROFILE_INFO, profileEffects, recommendations, suggestedProfile, type PerfProfile, type RecAction } from '@shared/performance'
import { DEFAULT_UI, SCREEN_PARTS, type ScreenPart, type StripId } from '@shared/uiPrefs'
import { usePerf } from './perfStore'
import { Card, Page, Row, Toggle } from './settingsUi'
import { updateUi, useUi } from './uiPrefs'
import { useOperator } from './store'

const STRIP_LABEL: Record<StripId, string> = { macros: 'Macros', sermon: 'Sermon notes', camera: 'Camera', overlays: 'Timers, messages and props', chat: 'Phone chat', viewerChat: 'Viewer chat' }

/** A small line chart of the last two minutes. */
function Spark({ values, max = 100 }: { values: number[]; max?: number }) {
  if (values.length < 2) return <div className="h-8" />
  const w = 160, h = 32
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - (Math.min(max, v) / max) * (h - 2) - 1}`).join(' ')
  return <svg viewBox={`0 0 ${w} ${h}`} className="h-8 w-full" preserveAspectRatio="none" aria-hidden><polyline points={pts} fill="none" stroke="currentColor" strokeWidth="1.6" vectorEffect="non-scaling-stroke" /></svg>
}

function Gauge2({ label, value, unit = '%', pct, icon: Icon, series, note }: { label: string; value: string; unit?: string; pct: number; icon: typeof Cpu; series: number[]; note?: string }) {
  const tone = pct >= 85 ? 'text-live' : pct >= 65 ? 'text-warn' : 'text-ok'
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-line bg-panel p-3">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted"><Icon size={13} aria-hidden /> {label}</div>
      <div className="flex items-baseline gap-1"><span className={`text-2xl font-bold tabular-nums ${tone}`}>{value}</span><span className="text-xs text-muted">{unit}</span></div>
      <div className={`${tone} opacity-80`}><Spark values={series} /></div>
      <div className="h-1.5 overflow-hidden rounded-full bg-raised"><div className={`h-full rounded-full ${pct >= 85 ? 'bg-live' : pct >= 65 ? 'bg-warn' : 'bg-ok'}`} style={{ width: `${Math.min(100, pct)}%` }} /></div>
      {note && <div className="text-[11px] text-muted">{note}</div>}
    </div>
  )
}

/** Applies a profile: saves it and switches the previews and animations it stands for. */
export async function applyProfile(p: PerfProfile): Promise<void> {
  const s = useOperator.getState()
  const hw = usePerf.getState().hardware
  const eff = profileEffects(p === 'auto' ? (hw ? suggestedProfile(hw) : 'balanced') : p)
  await s.saveSetting('performance', { ...s.settings.performance, profile: p, reduceMotion: eff.reduceMotion })
  await s.saveSetting('livePreviews', eff.livePreviews)
}

/** Settings > Performance: this computer, what the app uses now, a profile, switches, and advice with a button each. */
export function PerformancePage() {
  const { settings, saveSetting } = useOperator()
  const perf = settings.performance
  const { hardware: hw, samples, use, refreshHardware } = usePerf()
  const [gpuChanged, setGpuChanged] = useState(false)
  useEffect(() => use(), [use])
  const last = samples[samples.length - 1]
  const setPerf = (p: Partial<typeof perf>) => void saveSetting('performance', { ...perf, ...p })
  const run = async (a: RecAction) => {
    if (a.kind === 'profile') await applyProfile(a.profile)
    if (a.kind === 'setting') await saveSetting(a.key, a.value)
    if (a.kind === 'encoder') await saveSetting('stream', { ...settings.stream, encoder: a.encoder })
    if (a.kind === 'output') { await saveSetting('outputWidth', a.width); await saveSetting('outputHeight', a.height) }
    if (a.kind === 'gpu') { await window.api.perf.setGpu(a.on); setGpuChanged(true); await refreshHardware() }
  }
  const recs = hw ? recommendations(hw, samples, { livePreviews: settings.livePreviews !== false, reduceMotion: perf.reduceMotion, encoder: settings.stream.encoder, outputWidth: settings.outputWidth, outputHeight: settings.outputHeight, profile: perf.profile }) : []
  const auto = hw ? suggestedProfile(hw) : null
  return (
    <Page title="Performance" blurb="Keeps the app smooth on this computer: see what it is using, pick a profile, and follow the advice. The audience screen always keeps full quality.">
      <div className="grid grid-cols-4 gap-2">
        <Gauge2 label="Computer" icon={Cpu} value={last ? String(Math.round(last.systemCpu)) : '–'} pct={last?.systemCpu ?? 0} series={samples.map((s) => s.systemCpu)} note="Processor, all programs" />
        <Gauge2 label="This app" icon={Gauge} value={last ? String(Math.round(last.appCpu)) : '–'} pct={last?.appCpu ?? 0} series={samples.map((s) => s.appCpu)} note={last ? `${last.processes} processes` : undefined} />
        <Gauge2 label="Memory" icon={MemoryStick} value={last ? (last.memUsedMB / 1024).toFixed(1) : '–'} unit={last ? `of ${(last.memTotalMB / 1024).toFixed(0)} GB` : 'GB'} pct={last ? (100 * last.memUsedMB) / last.memTotalMB : 0} series={samples.map((s) => (100 * s.memUsedMB) / s.memTotalMB)} />
        <Gauge2 label="App memory" icon={HardDrive} value={last ? String(last.appMemMB) : '–'} unit="MB" pct={last ? Math.min(100, (100 * last.appMemMB) / Math.max(1, last.memTotalMB)) * 4 : 0} series={samples.map((s) => Math.min(100, (400 * s.appMemMB) / Math.max(1, s.memTotalMB)))} />
      </div>
      <Card title="Advice for this computer">
        <ul className="flex flex-col gap-2">
          {recs.map((r) => (
            <li key={r.id} className={`flex items-start gap-3 rounded-lg border p-3 ${r.level === 'warn' ? 'border-warn/50 bg-warn/10' : r.level === 'good' ? 'border-ok/40 bg-ok/10' : 'border-line bg-panel'}`}>
              {r.level === 'warn' ? <TriangleAlert size={16} className="mt-0.5 shrink-0 text-warn" aria-hidden /> : r.level === 'good' ? <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-ok" aria-hidden /> : <Lightbulb size={16} className="mt-0.5 shrink-0 text-preview" aria-hidden />}
              <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-ink">{r.title}</span><span className="block">{r.detail}</span></span>
              {r.action && <button onClick={() => void run(r.action!.do)} className="shrink-0 rounded-lg bg-preview px-3 py-1.5 text-xs font-semibold text-onaccent">{r.action.label}</button>}
            </li>
          ))}
          {!hw && <li>Measuring this computer…</li>}
        </ul>
      </Card>
      <Card title="Profile">
        <div role="radiogroup" aria-label="Performance profile" className="grid grid-cols-2 gap-2">
          {(Object.keys(PROFILE_INFO) as PerfProfile[]).map((p) => (
            <button key={p} role="radio" aria-checked={perf.profile === p} onClick={() => void applyProfile(p)}
              className={`rounded-xl border px-3 py-2.5 text-left ${perf.profile === p ? 'border-preview bg-preview/10' : 'border-line bg-raised hover:border-muted'}`}>
              <span className="block text-sm font-semibold text-ink">{PROFILE_INFO[p].name}{p === 'auto' && auto ? ` · ${PROFILE_INFO[auto].name} here` : ''}{p !== 'auto' && p === auto ? ' · suits this computer' : ''}</span>
              <span className="block text-xs text-muted">{PROFILE_INFO[p].blurb}</span>
            </button>
          ))}
        </div>
        <Row label="Play videos and motion loops in previews" hint="Slide cards and monitors move like the audience screen. Off: still pictures, much lighter.">
          <Toggle on={settings.livePreviews !== false} label="Play videos and motion loops in previews" onChange={(v) => void saveSetting('livePreviews', v)} />
        </Row>
        <Row label="Reduce window animations" hint="Sidebars, pop-ups and highlights change at once instead of gliding.">
          <Toggle on={perf.reduceMotion} label="Reduce window animations" onChange={(v) => setPerf({ reduceMotion: v })} />
        </Row>
        <Row label="Adapt by itself (Auto)" hint="When the computer stays very busy for half a minute, previews switch to still pictures, and a message says so.">
          <Toggle on={perf.autoAdapt} label="Adapt by itself" onChange={(v) => setPerf({ autoAdapt: v })} />
        </Row>
        <Row label="Meter in the top bar" hint="A small processor and memory reading; click it to come here.">
          <Toggle on={perf.meter} label="Meter in the top bar" onChange={(v) => setPerf({ meter: v })} />
        </Row>
        <Row label="Use the graphics card" hint="Draws windows and plays video on the graphics card. Turn off only if the screen flickers or stays black on this computer. Takes effect after a restart.">
          <span className="flex items-center gap-2">
            {gpuChanged && <button onClick={() => void window.api.perf.restart()} className="rounded-lg border border-warn px-2.5 py-1 text-xs text-warn">Restart now</button>}
            <Toggle on={hw?.gpuEnabled ?? true} label="Use the graphics card" onChange={(v) => void run({ kind: 'gpu', on: v })} />
          </span>
        </Row>
      </Card>
      <Card title="This computer">
        {hw ? (
          <dl className="grid grid-cols-[120px_1fr] gap-x-3 gap-y-1.5 text-sm">
            <dt className="text-muted">Processor</dt><dd className="text-ink">{hw.cpuModel} · {hw.cores} cores</dd>
            <dt className="text-muted">Memory</dt><dd className="text-ink">{(hw.totalMemMB / 1024).toFixed(0)} GB</dd>
            <dt className="text-muted">Graphics</dt><dd className="text-ink">{hw.gpuName || 'Not reported'} · {hw.gpuAccelerated ? 'accelerated' : 'not accelerated'}</dd>
            <dt className="text-muted">System</dt><dd className="flex items-center gap-1.5 text-ink"><MonitorSmartphone size={14} aria-hidden /> {hw.platform === 'win32' ? 'Windows' : hw.platform === 'darwin' ? 'macOS' : 'Linux'}</dd>
          </dl>
        ) : <p>Measuring…</p>}
      </Card>
    </Page>
  )
}

/** Settings > Screen layout: show or hide parts of the screen, put the strips under the slides in order, and reset the layout. */
export function ScreenLayoutPage() {
  const ui = useUi()
  const groups = [...new Set(SCREEN_PARTS.map((p) => p.group))]
  const toggle = (id: ScreenPart) => updateUi((u) => ({ ...u, hidden: u.hidden.includes(id) ? u.hidden.filter((h) => h !== id) : [...u.hidden, id] }), 0)
  const move = (i: number, d: -1 | 1) => updateUi((u) => { const s = [...u.strips]; const j = i + d; if (j < 0 || j >= s.length) return u; [s[i], s[j]] = [s[j], s[i]]; return { ...u, strips: s } }, 0)
  const resetSizes = () => updateUi((u) => ({ ...u, sidebarWidth: {}, railWidth: null, pager: {}, sidebarCollapsed: false, railCollapsed: false }), 0)
  const resetAll = () => updateUi((u) => ({ ...DEFAULT_UI, notes: u.notes, icons: u.icons, media: u.media }), 0)
  return (
    <Page title="Screen layout" blurb="Arrange the operator window your way. Everything here is saved and comes back after a restart. Drag the edges of the side columns to resize them, and the grip on the Previous / Next pager to move it.">
      {groups.map((g) => (
        <Card key={g} title={g}>
          {SCREEN_PARTS.filter((p) => p.group === g).map((p) => {
            const shown = !ui.hidden.includes(p.id)
            return (
              <Row key={p.id} label={p.label}>
                <button onClick={() => toggle(p.id)} aria-pressed={shown} className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs ${shown ? 'border-preview text-preview' : 'border-line text-muted'}`}>{shown ? <Eye size={13} aria-hidden /> : <EyeOff size={13} aria-hidden />}{shown ? 'Shown' : 'Hidden'}</button>
              </Row>
            )
          })}
        </Card>
      ))}
      <Card title="Order of the strips under the slides">
        <ol className="flex flex-col gap-1">
          {ui.strips.map((s, i) => (
            <li key={s} className={`flex items-center gap-2 rounded-lg border border-line bg-panel px-3 py-1.5 text-sm ${ui.hidden.includes(s) ? 'opacity-50' : ''}`}>
              <span className="w-5 text-xs tabular-nums text-muted">{i + 1}</span><span className="flex-1 text-ink">{STRIP_LABEL[s]}{ui.hidden.includes(s) ? ' (hidden)' : ''}</span>
              <button aria-label={`Move ${STRIP_LABEL[s]} up`} disabled={i === 0} onClick={() => move(i, -1)} className="grid h-7 w-7 place-items-center rounded-md text-muted hover:bg-raised hover:text-ink disabled:opacity-30"><ArrowUp size={14} /></button>
              <button aria-label={`Move ${STRIP_LABEL[s]} down`} disabled={i === ui.strips.length - 1} onClick={() => move(i, 1)} className="grid h-7 w-7 place-items-center rounded-md text-muted hover:bg-raised hover:text-ink disabled:opacity-30"><ArrowDown size={14} /></button>
            </li>
          ))}
        </ol>
      </Card>
      <Card title="Reset">
        <div className="flex flex-wrap gap-2">
          <button onClick={resetSizes} className="flex items-center gap-1.5 rounded-lg border border-line bg-raised px-3 py-2 text-sm text-ink hover:border-muted"><RotateCcw size={14} aria-hidden /> Column widths and pager position</button>
          <button onClick={resetAll} className="flex items-center gap-1.5 rounded-lg border border-line bg-raised px-3 py-2 text-sm text-ink hover:border-muted"><RotateCcw size={14} aria-hidden /> The whole layout</button>
        </div>
        <p>Your sticky notes, icon colours and media library folders are kept.</p>
      </Card>
    </Page>
  )
}
