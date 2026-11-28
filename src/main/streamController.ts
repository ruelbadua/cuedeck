import {
  FramePacer, buildFfmpegArgs, initialStream, isActive, parseProgress, reduceStream, redactKey,
  type Platform, type StreamEvent, type StreamSettings, type StreamStatus, isTeeSafe, isSrt, isValidIngestUrl
} from '@shared/stream'

export interface ChildLike {
  stdin: { write(chunk: Uint8Array): boolean; end(): void; once(event: 'drain', cb: () => void): unknown; on(event: 'error', cb: () => void): unknown }
  stderr: { on(event: 'data', cb: (chunk: Buffer) => void): unknown }
  on(event: 'exit', cb: (code: number | null) => void): unknown
  on(event: 'error', cb: (e: Error) => void): unknown
  kill(signal?: NodeJS.Signals): boolean
}
export interface CaptureHandle { stop(): void }

export interface StreamDeps {
  settings(): StreamSettings
  key(): string
  /** The extra destinations that are switched on, each with its key ('' when it has none). */
  extras?(): { id: string; label: string; url: string; key: string }[]
  platform: Platform
  /** Returns the ffmpeg to run, or null when none can be found. */
  findFfmpeg(configured: string): string | null
  spawn(command: string, args: string[]): ChildLike
  /** Starts drawing the live output as raw BGRA frames of the given size. */
  startCapture(width: number, height: number, fps: number, onFrame: (frame: Uint8Array) => void): CaptureHandle
  emit(s: StreamStatus): void
  now?: () => number
  schedule?: (fn: () => void, ms: number) => unknown // returns a handle that cancel understands
  cancel?: (handle: unknown) => void
  log?: (level: 'info' | 'warn' | 'error', message: string) => void
  pacer?: (fps: number, write: (f: Uint8Array) => boolean) => FramePacer
}

/** True when the address already contains the key (rtmp://host/app/KEY), so no separate key is needed. */
export function addressHasKey(url: string): boolean {
  const m = /^rtmps?:\/\/[^/]+((?:\/[^/?]+)+)/i.exec(url)
  return !!m && m[1].split('/').filter(Boolean).length >= 2
}

const GRACE_MS = 3000
const TAIL = 4000

export class StreamController {
  private status: StreamStatus = initialStream
  private child: ChildLike | null = null
  private capture: CaptureHandle | null = null
  private pacer: FramePacer | null = null
  private retry: unknown = null
  private killTimer: unknown = null
  private stopping = false
  private stderrTail = ''
  private needDrain = false
  private cfg: StreamSettings | null = null
  private key = ''
  private extras: { label: string; url: string; key: string }[] = []

  constructor(private d: StreamDeps) {}

  get(): StreamStatus { return this.status }

  private later(fn: () => void, ms: number): unknown { return this.d.schedule ? this.d.schedule(fn, ms) : setTimeout(fn, ms) }
  private cancelTimer(t: unknown): void { if (this.d.cancel) this.d.cancel(t); else clearTimeout(t as never) }

  private set(e: StreamEvent): void {
    const next = reduceStream(this.status, e)
    if (next !== this.status) { this.status = next; this.d.emit(next) }
  }

  /** Starts streaming. Problems are reported in the status (and thrown as Error) so the operator sees why nothing happened. */
  start(): void {
    if (isActive(this.status)) return
    const cfg = this.d.settings()
    const key = this.d.key()
    const extras = this.d.extras?.() ?? []
    const problem = this.check(cfg, key, extras)
    if (problem) { this.set({ type: 'fail', message: problem }); throw new Error(problem) }
    const ffmpeg = this.d.findFfmpeg(cfg.ffmpegPath)
    if (!ffmpeg) {
      const m = 'ffmpeg was not found. Install it (or place ffmpeg.exe next to CueDeck) and choose its location in the streaming settings.'
      this.set({ type: 'fail', message: m }); throw new Error(m)
    }
    this.cfg = cfg
    this.key = key
    this.extras = extras
    this.stopping = false
    this.set({ type: 'start' })
    this.pacer = (this.d.pacer ?? ((fps, write) => new FramePacer(fps, write)))(cfg.fps, (f) => this.writeFrame(f))
    this.capture = this.d.startCapture(cfg.width, cfg.height, cfg.fps, (f) => this.pacer?.push(f))
    this.launch(ffmpeg)
  }

  private check(cfg: StreamSettings, key: string, extras: { label: string; url: string; key: string }[]): string | null {
    if (!isValidIngestUrl(cfg.url)) return 'Enter the streaming address (it starts with rtmp://, rtmps:// or srt://) in the streaming settings.'
    if (!key && !addressHasKey(cfg.url) && !isSrt(cfg.url)) return 'Enter the stream key in the streaming settings.'
    for (const x of extras) {
      const name = x.label || 'An extra destination'
      if (!isValidIngestUrl(x.url)) return `${name}: enter its address (rtmp://, rtmps:// or srt://host:port), or switch it off.`
      if (!x.key && !addressHasKey(x.url) && !isSrt(x.url)) return `${name}: enter its stream key, or switch it off.`
    }
    if (extras.length && ![cfg.url, key, ...extras.flatMap((x) => [x.url, x.key])].every(isTeeSafe)) return 'To send to several places at once, addresses and keys cannot contain | [ or ].'
    return null
  }

  private redact(text: string): string {
    return [this.key, ...this.extras.map((x) => x.key)].reduce((t, k) => redactKey(t, k), text)
  }

  private launch(ffmpeg: string): void {
    const cfg = this.cfg!
    this.stderrTail = ''
    this.needDrain = false
    let child: ChildLike
    try {
      child = this.d.spawn(ffmpeg, buildFfmpegArgs(cfg, this.key, this.d.platform, this.extras))
    } catch (e) {
      this.teardown()
      this.set({ type: 'fail', message: `ffmpeg could not be started: ${this.redact(e instanceof Error ? e.message : String(e))}` })
      return
    }
    this.child = child
    child.stdin.on('error', () => { /* the exit handler reports the real reason */ })
    child.stderr.on('data', (chunk) => this.onStderr(chunk.toString('utf8')))
    // A process that cannot start (missing file, no permission) reports 'error' and may never report 'exit'.
    child.on('error', (e) => { this.stderrTail += `\n${e.message}`; this.onExit(child, null, ffmpeg) })
    child.on('exit', (code) => this.onExit(child, code, ffmpeg))
    this.pacer?.start()
    this.d.log?.('info', `Streaming started (${cfg.width}x${cfg.height} @ ${cfg.fps} fps, ${cfg.videoKbps} kbps${this.extras.length ? `, ${this.extras.length + 1} destinations` : ''})`)
  }

  private writeFrame(frame: Uint8Array): boolean {
    const c = this.child
    if (!c || this.needDrain) return false
    if (!c.stdin.write(frame)) { this.needDrain = true; c.stdin.once('drain', () => { this.needDrain = false }) }
    return true
  }

  private onStderr(text: string): void {
    const clean = this.redact(text)
    this.stderrTail = (this.stderrTail + clean).slice(-TAIL)
    for (const line of text.split(/[\r\n]+/)) {
      // The tee muxer drops an extra destination that fails and keeps the others going.
      const slave = /Slave muxer #(\d+) failed/i.exec(line)
      if (slave && Number(slave[1]) > 0) {
        const x = this.extras[Number(slave[1]) - 1]
        const m = `${x?.label || `Destination ${slave[1]}`} stopped receiving the stream; the others carry on.`
        this.d.log?.('warn', `${m} ${this.redact(line).trim()}`)
        this.set({ type: 'warn', message: m })
      }
      const p = parseProgress(line)
      if (p) this.set({ type: 'progress', progress: p, now: (this.d.now ?? Date.now)() })
    }
  }

  private onExit(child: ChildLike, code: number | null, ffmpeg: string): void {
    if (this.child !== child) return // already handled (error followed by exit)
    if (this.killTimer) { this.cancelTimer(this.killTimer); this.killTimer = null }
    this.child = null
    this.pacer?.stop()
    const wasStopping = this.stopping
    this.set({ type: 'exit', stderr: this.stderrTail, stopping: wasStopping })
    this.d.log?.(wasStopping ? 'info' : 'warn', `ffmpeg exited (code ${code ?? 'none'})${wasStopping ? '' : `: ${this.stderrTail.trim().split(/\r?\n/).slice(-3).join(' | ')}`}`)
    if (this.status.state === 'reconnecting' && this.status.retryInMs !== null) {
      this.retry = this.later(() => { this.retry = null; if (this.status.state === 'reconnecting') this.launch(ffmpeg) }, this.status.retryInMs)
    } else {
      this.teardown()
    }
  }

  private teardown(): void {
    this.capture?.stop(); this.capture = null
    this.pacer?.stop(); this.pacer = null
    if (this.retry) { this.cancelTimer(this.retry); this.retry = null }
    this.key = ''
    this.extras = []
  }

  /** Stops streaming: asks ffmpeg to finish, and forces it after a short grace period. */
  stop(): void {
    if (!isActive(this.status)) { if (this.status.state === 'error') this.set({ type: 'stop' }); return }
    this.stopping = true
    this.set({ type: 'stop' })
    if (this.retry) { this.cancelTimer(this.retry); this.retry = null }
    const c = this.child
    if (!c) { this.set({ type: 'exit', stderr: '', stopping: true }); this.teardown(); return }
    this.pacer?.stop()
    try { c.stdin.end() } catch { /* already closed */ }
    this.killTimer = this.later(() => { try { c.kill('SIGKILL') } catch { /* gone */ } }, GRACE_MS)
    try { c.kill('SIGTERM') } catch { /* gone */ }
    // The exit handler finishes the job (status, capture teardown).
  }

  dispose(): void { try { this.stop() } catch { /* shutting down */ } }
}
