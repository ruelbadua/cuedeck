import { applyReport, initialMedia, pauseForReload, reduceMedia } from '@shared/mediaReducer'
import type { MediaCommand, MediaReport, MediaState } from '@shared/types'

/** Authoritative playback state, kept in the main process so it survives audience window reloads. */
export class MediaController {
  private state: MediaState = initialMedia
  private emit: (s: MediaState) => void
  constructor(emit: (s: MediaState) => void) { this.emit = emit }

  get(): MediaState { return this.state }
  dispatch(c: MediaCommand): MediaState {
    this.state = reduceMedia(this.state, c)
    this.emit(this.state)
    return this.state
  }
  report(r: MediaReport): void {
    const next = applyReport(this.state, r)
    if (next === this.state) return
    this.state = next
    this.emit(this.state)
  }
  /** The audience screen (re)loaded: never restart playback by itself. */
  onAudienceReload(): MediaState {
    this.state = pauseForReload(this.state)
    this.emit(this.state)
    return this.state
  }
}
