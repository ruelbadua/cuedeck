import { FramePacer, parseProgress, redactKey } from '@shared/stream'
import { MIN_FREE_BYTES, buildRecordArgs, initialRecord, isRecording, recordFileName, reduceRecord, type RecordEvent, type RecordSettings, type RecordStatus } from '@shared/record'
import type { Platform } from '@shared/stream'
import type { CaptureHandle, ChildLike } from './streamController'

export interface RecordDeps {
  settings(): RecordSettings
  audioDevice(): string
  ffmpegPath(): string // the location chosen in the streaming settings ('' = find it)
  platform: Platform
  findFfmpeg(configured: string): string | null
  folder(): string // the folder to record into (the default is resolved by the caller)
  ensureFolder(folder: string): void // creates it if needed; throws when it cannot be used
  freeBytes(folder: string): number | null
  exists(path: string): boolean
  joinPath(folder: string, name: string): string
  spawn(command: string, args: string[]): ChildLike
  startCapture(width: number, height: number, fps: number, onFrame: (frame: Uint8Array) => void): CaptureHandle
  emit(s: RecordStatus): void
  now?: () => number
  schedule?: (fn: () => void, ms: number) => unknown
  cancel?: (handle: unknown) => void
  log?: (level: 'info' | 'warn' | 'error', message: string) => void
  pacer?: (fps: number, write: (f: Uint8Array) => boolean) => FramePacer
}

const TAIL = 4000
const FINISH_MS = 10_000 // how long ffmpeg gets to close the file properly
const FORCE_MS = 5_000

export class RecordController {
  private status: RecordStatus = initialRecord
  private child: ChildLike | null = null
  private capture: CaptureHandle | null = null
  private pacer: FramePacer | null = null
  private timer: unknown = null
  private stopping = false
  private tail = ''
  private needDrain = false
  constructor(private d: RecordDeps) {}

  get(): RecordStatus { return this.status }
  private set(e: RecordEvent): void {
    const next = reduceRecord(this.status, e)
    if (next !== this.status) { this.status = next; this.d.emit(next) }
  }
  private later(fn: () => void, ms: number): unknown { return this.d.schedule ? this.d.schedule(fn, ms) : setTimeout(fn, ms) }
  private cancelTimer(): void { if (this.timer !== null) { if (this.d.cancel) this.d.cancel(this.timer); else clearTimeout(this.timer as never); this.timer = null } }

  /** Starts recording. A problem is shown in the status and thrown, so the operator always learns why nothing started. */
  start(): void {
    if (isRecording(this.status)) return
    const fail = (message: string): never => { this.set({ type: 'fail', message }); throw new Error(message) }
    const ffmpeg = this.d.findFfmpeg(this.d.ffmpegPath())
    if (!ffmpeg) return fail('ffmpeg was not found. Streaming and recording both need it: set its location in the streaming settings.')
    const folder = this.d.folder()
    try { this.d.ensureFolder(folder) } catch (e) { return fail(`The recordings folder cannot be used (${e instanceof Error ? e.message : String(e)}). Choose another folder.`) }
    const free = this.d.freeBytes(folder)
    if (free !== null && free < MIN_FREE_BYTES) return fail('There is less than 1 GB free on that drive. Free some space or choose another folder.')

    const rec = this.d.settings()
    const file = this.d.joinPath(folder, recordFileName(new Date((this.d.now ?? Date.now)()), (n) => this.d.exists(this.d.joinPath(folder, n))))
    this.stopping = false
    this.tail = ''
    this.needDrain = false
    this.set({ type: 'start', file })
    let child: ChildLike
    try {
      child = this.d.spawn(ffmpeg, buildRecordArgs(rec, this.d.audioDevice(), this.d.platform, file))
    } catch (e) {
      this.set({ type: 'fail', message: `ffmpeg could not be started: ${e instanceof Error ? e.message : String(e)}` })
      throw new Error(this.status.message ?? 'ffmpeg could not be started')
    }
    this.child = child
    this.pacer = (this.d.pacer ?? ((fps, write) => new FramePacer(fps, write)))(rec.fps, (f) => this.write(f))
    this.capture = this.d.startCapture(rec.width, rec.height, rec.fps, (f) => this.pacer?.push(f))
    child.stdin.on('error', () => { /* the exit handler reports the real reason */ })
    child.stderr.on('data', (c) => this.onStderr(c.toString('utf8')))
    child.on('error', (e) => { this.tail += `\n${e.message}`; this.onExit(child, null) })
    child.on('exit', (code) => this.onExit(child, code))
    this.pacer.start()
    this.d.log?.('info', `Recording started: ${file}`)
  }

  private write(frame: Uint8Array): boolean {
    const c = this.child
    if (!c || this.needDrain) return false
    if (!c.stdin.write(frame)) { this.needDrain = true; c.stdin.once('drain', () => { this.needDrain = false }) }
    return true
  }

  private onStderr(text: string): void {
    this.tail = (this.tail + redactKey(text, '')).slice(-TAIL)
    for (const line of text.split(/[\r\n]+/)) {
      const p = parseProgress(line)
      if (p) this.set({ type: 'progress', progress: p, now: (this.d.now ?? Date.now)() })
    }
  }

  private onExit(child: ChildLike, code: number | null): void {
    if (this.child !== child) return
    this.cancelTimer()
    this.child = null
    this.teardown()
    this.set({ type: 'exit', stderr: this.tail, stopping: this.stopping })
    this.d.log?.(this.stopping ? 'info' : 'warn', `Recording ended (code ${code ?? 'none'})`)
  }

  private teardown(): void {
    this.pacer?.stop(); this.pacer = null
    this.capture?.stop(); this.capture = null
  }

  /** Ends the recording properly: closing the picture input lets ffmpeg finish the file; it is only forced if it takes too long. */
  stop(): void {
    if (!isRecording(this.status)) { if (this.status.state === 'error') this.set({ type: 'stop' }); return }
    this.stopping = true
    this.set({ type: 'stop' })
    const c = this.child
    if (!c) { this.teardown(); this.set({ type: 'exit', stderr: '', stopping: true }); return }
    this.pacer?.stop()
    try { c.stdin.end() } catch { /* already closed */ }
    this.timer = this.later(() => {
      try { c.kill('SIGTERM') } catch { /* gone */ }
      this.timer = this.later(() => { try { c.kill('SIGKILL') } catch { /* gone */ } }, FORCE_MS)
    }, FINISH_MS)
  }

  dispose(): void { try { this.stop() } catch { /* shutting down */ } }
}
