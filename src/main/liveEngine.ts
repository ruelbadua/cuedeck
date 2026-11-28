import { initialLive, reduceLive } from '@shared/liveReducer'
import type { LiveCommand, LiveState } from '@shared/types'

type Listener = (s: LiveState) => void

/**
 * Single source of truth for what the audience sees. Lives in the main process.
 *
 * Rehearsal mode: the operator keeps working normally (`get()`), but `output()`, which every audience, stage and
 * browser screen reads, stops following. Leaving rehearsal puts the operator's view back to what the outputs
 * still show, so nothing jumps onto the projector when rehearsal ends.
 */
export class LiveEngine {
  private working: LiveState = initialLive
  private published: LiveState = initialLive
  private outListeners = new Set<Listener>()
  private opListeners = new Set<Listener>()

  /** The operator's state (what macros and the control bar act on). */
  get(): LiveState { return this.working }
  /** What the audience, the stage and the browser sources see. */
  output(): LiveState { return this.published }

  /** Called when the audience-facing state changes. */
  subscribe(fn: Listener): void { this.outListeners.add(fn) }
  /** Called when the operator's state changes. */
  subscribeWorking(fn: Listener): void { this.opListeners.add(fn) }

  dispatch(cmd: LiveCommand): LiveState {
    this.working = reduceLive(this.working, cmd)
    if (!this.working.rehearsal) {
      this.published = this.working
      this.outListeners.forEach((l) => l(this.published))
    }
    this.opListeners.forEach((l) => l(this.working))
    return this.working
  }

  setRehearsal(on: boolean): LiveState {
    if (on === this.working.rehearsal) return this.working
    if (on) {
      this.working = { ...this.working, rehearsal: true, revision: this.working.revision + 1 }
    } else {
      this.working = { ...this.published, rehearsal: false, revision: this.working.revision + 1 }
      this.published = this.working
      this.outListeners.forEach((l) => l(this.published))
    }
    this.opListeners.forEach((l) => l(this.working))
    return this.working
  }
}
