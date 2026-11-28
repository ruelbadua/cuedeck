import { useEffect, useRef } from 'react'
import { Gauge } from 'lucide-react'
import { profileEffects, shouldLighten, suggestedProfile } from '@shared/performance'
import { usePerf } from './perfStore'
import { openSettingsAt } from './SettingsDialog'
import { useOperator } from './store'

/**
 * The performance engine at work: applies "reduce window animations" to the operator window, and in Auto lightens the previews when
 * the computer stays very busy (once, with a message; nothing turns itself back on). On a first run in Auto, a slower computer
 * starts with still previews.
 */
export function usePerformanceEngine(): void {
  const perf = useOperator((s) => s.settings.performance)
  const ready = useOperator((s) => s.ready)
  useEffect(() => {
    if (perf?.reduceMotion) document.documentElement.setAttribute('data-reduce-motion', '')
    else document.documentElement.removeAttribute('data-reduce-motion')
  }, [perf?.reduceMotion])
  const watching = ready && perf?.profile === 'auto' && perf.autoAdapt
  const use = usePerf((s) => s.use)
  useEffect(() => (watching ? use() : undefined), [watching, use])
  const samples = usePerf((s) => s.samples)
  const hardware = usePerf((s) => s.hardware)
  const acted = useRef(false)
  useEffect(() => {
    if (!watching || acted.current) return
    const s = useOperator.getState()
    if (!shouldLighten(samples, s.settings.livePreviews !== false)) return
    acted.current = true
    void s.saveSetting('livePreviews', false)
    s.showInfo('The computer is very busy, so previews now show still pictures to keep the service smooth. Settings > Performance turns them back on.')
  }, [samples, watching])
  // First run in Auto: set the previews to suit this computer once.
  useEffect(() => {
    if (!ready || !hardware || perf?.profile !== 'auto') return
    let done = false
    try { done = localStorage.getItem('shepherd.autoProfileApplied') === '1'; localStorage.setItem('shepherd.autoProfileApplied', '1') } catch { done = true }
    if (done) return
    const eff = profileEffects(suggestedProfile(hardware))
    const s = useOperator.getState()
    if ((s.settings.livePreviews !== false) !== eff.livePreviews) void s.saveSetting('livePreviews', eff.livePreviews)
  }, [ready, hardware, perf?.profile])
}

/** A small reading in the top bar (Settings > Performance > Meter in the top bar). Click it for the Performance page. */
export function PerfMeter() {
  const use = usePerf((s) => s.use)
  useEffect(() => use(), [use])
  const last = usePerf((s) => s.samples[s.samples.length - 1])
  const cpu = Math.round(last?.systemCpu ?? 0), mem = last ? Math.round((100 * last.memUsedMB) / last.memTotalMB) : 0
  const tone = (v: number) => (v >= 85 ? 'text-live' : v >= 65 ? 'text-warn' : 'text-ok')
  return (
    <button onClick={() => openSettingsAt('performance')} title={`Processor ${cpu}% · memory ${mem}% · this app ${Math.round(last?.appCpu ?? 0)}%. Click for Performance.`}
      aria-label={`Performance: processor ${cpu} percent, memory ${mem} percent`} className="flex h-8 shrink-0 items-center gap-2 rounded-full border border-line px-2.5 text-[11px] font-semibold tabular-nums text-muted hover:border-muted">
      <Gauge size={14} aria-hidden /><span className={tone(cpu)}>CPU {cpu}%</span><span className={tone(mem)}>RAM {mem}%</span>
    </button>
  )
}
