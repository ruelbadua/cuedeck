import { initialOverlay, reduceOverlay } from '@shared/overlays'
import type { OverlayCommand, OverlayState } from '@shared/types'

/** Timers, messages and props live in the main process, so they keep running if a window reloads. */
export class OverlayController {
  private state: OverlayState = initialOverlay
  private emit: (s: OverlayState) => void
  constructor(emit: (s: OverlayState) => void) { this.emit = emit }

  get(): OverlayState { return this.state }
  dispatch(c: OverlayCommand, now = Date.now()): OverlayState {
    const next = reduceOverlay(this.state, c, now)
    if (next !== this.state) {
      this.state = next
      this.emit(next)
    }
    return this.state
  }
}
