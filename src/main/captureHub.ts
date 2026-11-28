import type { CaptureHandle } from './streamController'

type Start = (width: number, height: number, fps: number, onFrame: (frame: Uint8Array) => void) => CaptureHandle

/**
 * Hands the drawn output to everyone who needs it (the stream, the recorder). Two users that want the same size and rate
 * share one hidden window; the window closes when the last of them stops.
 */
export class CaptureHub {
  private feeds = new Map<string, { handle: CaptureHandle; subs: Set<(frame: Uint8Array) => void> }>()
  constructor(private start: Start) {}

  get windows(): number { return this.feeds.size }

  /** Returns a function that stops this subscription. */
  subscribe(width: number, height: number, fps: number, onFrame: (frame: Uint8Array) => void): () => void {
    const key = `${width}x${height}@${fps}`
    let feed = this.feeds.get(key)
    if (!feed) {
      const subs = new Set<(frame: Uint8Array) => void>()
      feed = { subs, handle: this.start(width, height, fps, (f) => { for (const s of subs) s(f) }) }
      this.feeds.set(key, feed)
    }
    feed.subs.add(onFrame)
    const mine = feed
    return () => {
      mine.subs.delete(onFrame)
      if (mine.subs.size === 0 && this.feeds.get(key) === mine) { this.feeds.delete(key); mine.handle.stop() }
    }
  }
}
