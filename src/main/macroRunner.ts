import type { PtzCommand } from '@shared/ptz'
import { allTimers } from '@shared/overlays'
import { allLayouts } from '@shared/stage'
import { planMacro, type Effect, type PlanContext } from '@shared/macros'
import type { AudioOp, MacroAction, RunResult } from '@shared/macros'
import type { CameraLayout, CameraTarget } from '@shared/camera'
import type { LiveCommand, LiveState, OverlayCommand, Settings } from '@shared/types'

export interface MacroDeps {
  settings: { get<K extends keyof Settings>(key: K): Settings[K] }
  setSetting(key: 'stageLayoutId' | 'transitionType' | 'transitionMs', value: string | number): void
  live: { get(): LiveState; dispatch(c: LiveCommand): unknown }
  overlay: { dispatch(c: OverlayCommand): unknown }
  audio(op: AudioOp, playlistId?: string): void
  stream(op: 'start' | 'stop'): Promise<void> | void
  record(op: 'start' | 'stop'): Promise<void> | void
  setCameraLayout(target: CameraTarget, layout: CameraLayout): void
  setCameraSource?(id: string): void
  ptz?(cmd: PtzCommand): Promise<void>
  schedule?: (fn: () => void, ms: number) => unknown // returns a handle that cancel understands
  cancel?: (handle: unknown) => void
  onError?: (message: string, e: unknown) => void
}

export type { RunResult }

/** Runs macros: plans them from the saved settings, then applies each step at its time. A failing step never stops the rest. */
export class MacroRunner {
  private timers = new Set<unknown>()
  constructor(private d: MacroDeps) {}

  get pending(): number { return this.timers.size }

  context(): PlanContext {
    const s = this.d.settings
    return {
      looks: s.get('looks'), messages: s.get('messages'), props: s.get('props'),
      timerIds: new Set(allTimers({ countdown: s.get('countdown'), timers: s.get('timers') }).map((t) => t.id)),
      stageLayoutIds: new Set(allLayouts(s.get('stageLayouts')).map((l) => l.id)),
      audioPlaylistIds: new Set(s.get('audioPlaylists').map((p) => p.id)),
      cameraSourceIds: new Set((s.get('camera').sources ?? []).map((c) => c.id)),
      cameraPositions: new Set((s.get('camera').ptz?.presets ?? []).map((p) => p.slot))
    }
  }

  run(macroId: string): RunResult {
    const macro = this.d.settings.get('macros').find((m) => m.id === macroId)
    if (!macro) throw new Error('That macro no longer exists.')
    const plan = planMacro(macro, this.context())
    const schedule = this.d.schedule ?? ((fn: () => void, ms: number): unknown => setTimeout(fn, ms))
    for (const step of plan.steps) {
      if (step.atMs <= 0) { this.apply(step.effect); continue }
      const t = schedule(() => { this.timers.delete(t); this.apply(step.effect) }, step.atMs)
      this.timers.add(t)
    }
    return { warnings: plan.warnings, steps: plan.steps.length, totalMs: plan.totalMs }
  }

  /** Runs a few actions straight away (a button on a phone, say) without needing a saved macro. Anything that no longer exists is reported. */
  runActions(actions: MacroAction[]): RunResult {
    const plan = planMacro({ id: 'adhoc', name: 'Remote', color: '#000000', actions }, this.context())
    for (const step of plan.steps) this.apply(step.effect)
    return { warnings: plan.warnings, steps: plan.steps.length, totalMs: 0 }
  }

  /** Stops every step that has not happened yet (for example, a long macro started by mistake). */
  cancelAll(): void {
    const cancel = this.d.cancel ?? ((t: unknown): void => clearTimeout(t as never))
    for (const t of this.timers) cancel(t)
    this.timers.clear()
  }

  private apply(e: Effect): void {
    try {
      const live = this.d.live
      switch (e.kind) {
        case 'black': { const on = live.get().black; if (e.state === 'toggle' || (e.state === 'on') !== on) live.dispatch({ type: 'black' }); break }
        case 'freeze': { const on = live.get().frozen !== null; if (e.state === 'toggle' || (e.state === 'on') !== on) live.dispatch({ type: 'freeze' }); break }
        case 'clear': live.dispatch({ type: e.what === 'text' ? 'clearText' : e.what === 'background' ? 'clearBackground' : 'clearAll' }); break
        case 'overlay': this.d.overlay.dispatch(e.command); break
        case 'setting': this.d.setSetting(e.key, e.value); break
        case 'audio': this.d.audio(e.op, e.playlistId); break
        case 'stream': void Promise.resolve(this.d.stream(e.op)).catch((err) => this.d.onError?.('A macro could not change the stream', err)); break
        case 'camera': this.d.setCameraLayout(e.target, e.layout); break
        case 'cameraSource': this.d.setCameraSource?.(e.sourceId); break
        case 'cameraPosition': void this.d.ptz?.({ op: 'preset', action: 'recall', slot: e.slot }).catch((err: Error) => this.d.onError?.('A macro could not move the camera', err)); break
        case 'record': void Promise.resolve(this.d.record(e.op)).catch((err) => this.d.onError?.('A macro could not change the recording', err)); break
      }
    } catch (err) {
      this.d.onError?.(`A macro step (${e.kind}) failed`, err)
    }
  }
}
