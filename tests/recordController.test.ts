import { describe, expect, it } from 'vitest'
import { EventEmitter } from 'node:events'
import { CaptureHub } from '../src/main/captureHub'
import { RecordController, type RecordDeps } from '../src/main/recordController'
import type { ChildLike } from '../src/main/streamController'
import { DEFAULT_RECORD, type RecordStatus } from '../src/shared/record'

class FakeChild extends EventEmitter {
  ended = false; killed: string[] = []; stdinEvents = new EventEmitter(); stderr = new EventEmitter()
  stdin = { write: () => true, end: () => { this.ended = true }, once: (e: string, cb: () => void) => this.stdinEvents.once(e, cb), on: (e: string, cb: () => void) => this.stdinEvents.on(e, cb) }
  kill(sig?: NodeJS.Signals) { this.killed.push(sig ?? 'SIGTERM'); return true }
  say(t: string) { this.stderr.emit('data', Buffer.from(t)) }
  die(code = 0) { this.emit('exit', code) }
}
const PROGRESS = 'frame=  60 fps= 30 q=23.0 size=   2048KiB time=00:00:02.00 bitrate=5000.0kbits/s speed=1x\r'

function make(over: Partial<RecordDeps> = {}) {
  const children: FakeChild[] = []; const spawned: string[][] = []; const statuses: RecordStatus[] = []
  const timers: { fn: () => void; ms: number; live: boolean }[] = []
  const cap = { starts: 0, stops: 0 }; const existing = new Set<string>()
  const d: RecordDeps = {
    settings: () => DEFAULT_RECORD, audioDevice: () => 'Mixer', ffmpegPath: () => '', platform: 'win32', findFfmpeg: () => 'ffmpeg',
    folder: () => 'D:\\Rec', ensureFolder: () => {}, freeBytes: () => 50 * 1024 ** 3, exists: (p) => existing.has(p), joinPath: (f, n) => `${f}\\${n}`,
    spawn: (_c, a) => { const c = new FakeChild(); children.push(c); spawned.push(a); return c as unknown as ChildLike },
    startCapture: () => { cap.starts++; return { stop: () => { cap.stops++ } } },
    emit: (s) => statuses.push(s), now: () => new Date(2026, 10, 8, 9, 5).getTime(),
    schedule: (fn, ms) => { const t = { fn, ms, live: true }; timers.push(t); return t }, cancel: (t) => { (t as { live: boolean }).live = false },
    pacer: () => ({ push() {}, start() {}, stop() {}, running: true, sent: 0, skipped: 0 }) as never, ...over
  }
  const fire = () => timers.filter((t) => t.live).forEach((t) => { t.live = false; t.fn() })
  return { c: new RecordController(d), children, spawned, statuses, cap, timers, fire, existing }
}

describe('record controller', () => {
  it('records to a dated file and reports growth', () => {
    const h = make(); h.c.start()
    expect(h.spawned[0].at(-1)).toBe('D:\\Rec\\CueDeck-2026-11-08-0905.mkv')
    expect(h.c.get().state).toBe('starting')
    h.children[0].say(PROGRESS)
    expect(h.c.get()).toMatchObject({ state: 'recording', sizeKb: 2048 })
  })
  it('never overwrites an earlier recording', () => {
    const h = make(); h.existing.add('D:\\Rec\\CueDeck-2026-11-08-0905.mkv'); h.c.start()
    expect(h.spawned[0].at(-1)).toBe('D:\\Rec\\CueDeck-2026-11-08-0905-2.mkv')
  })
  it('refuses to start, and says why, when ffmpeg is missing, the folder is unusable, or the disk is nearly full', () => {
    expect(() => make({ findFfmpeg: () => null }).c.start()).toThrow(/ffmpeg was not found/)
    expect(() => make({ ensureFolder: () => { throw new Error('access denied') } }).c.start()).toThrow(/folder cannot be used \(access denied\)/)
    const full = make({ freeBytes: () => 200 * 1024 ** 2 })
    expect(() => full.c.start()).toThrow(/less than 1 GB/)
    expect(full.children).toHaveLength(0)
    expect(full.cap.starts).toBe(0)
    expect(full.c.get().state).toBe('error')
  })
  it('stop closes the picture input so ffmpeg can finish the file, and only forces it if it is slow', () => {
    const h = make(); h.c.start(); h.children[0].say(PROGRESS)
    h.c.stop()
    expect(h.c.get().state).toBe('stopping')
    expect(h.children[0].ended).toBe(true)
    expect(h.children[0].killed).toEqual([])
    h.fire(); expect(h.children[0].killed).toEqual(['SIGTERM'])
    h.fire(); expect(h.children[0].killed).toEqual(['SIGTERM', 'SIGKILL'])
    h.children[0].die(255)
    expect(h.c.get()).toMatchObject({ state: 'idle', file: 'D:\\Rec\\CueDeck-2026-11-08-0905.mkv' })
    expect(h.cap.stops).toBe(1)
  })
  it('a clean finish needs no forcing', () => {
    const h = make(); h.c.start(); h.children[0].say(PROGRESS)
    h.c.stop(); h.children[0].die(0)
    expect(h.c.get().state).toBe('idle')
    h.fire()
    expect(h.children[0].killed).toEqual([])
  })
  it('a full disk or lost audio device ends the recording with advice and keeps the file name', () => {
    const h = make(); h.c.start(); h.children[0].say(PROGRESS)
    h.children[0].say('av_interleaved_write_frame(): No space left on device'); h.children[0].die(1)
    expect(h.c.get()).toMatchObject({ state: 'error' })
    expect(h.c.get().message).toMatch(/disk is full/)
    expect(h.c.get().file).toMatch(/\.mkv$/)
    expect(h.cap.stops).toBe(1)
  })
  it('a program that cannot start (ENOENT) is reported even with no exit event', () => {
    const h = make(); h.c.start()
    h.children[0].emit('error', new Error('spawn ffmpeg ENOENT'))
    expect(h.c.get().state).toBe('error')
    expect(h.c.get().message).toMatch(/could not be started/)
  })
  it('can record again after an error or a finished recording', () => {
    const h = make(); h.c.start(); h.children[0].die(1)
    h.c.start()
    expect(h.children).toHaveLength(2)
    expect(h.c.get().state).toBe('starting')
  })
})

describe('capture hub', () => {
  it('shares one window between users of the same size, and closes it when the last one leaves', () => {
    const frames: ((f: Uint8Array) => void)[] = []; const stops: string[] = []
    const hub = new CaptureHub((w, h, fps, on) => { frames.push(on); return { stop: () => stops.push(`${w}x${h}@${fps}`) } })
    const got: number[][] = [[], []]
    const a = hub.subscribe(1280, 720, 30, (f) => got[0].push(f[0]))
    const b = hub.subscribe(1280, 720, 30, (f) => got[1].push(f[0]))
    expect(hub.windows).toBe(1)
    frames[0](new Uint8Array([7]))
    expect(got).toEqual([[7], [7]])
    a(); expect(stops).toEqual([])
    frames[0](new Uint8Array([8]))
    expect(got).toEqual([[7], [7, 8]])
    b(); expect(stops).toEqual(['1280x720@30']); expect(hub.windows).toBe(0)
  })
  it('different sizes get their own windows', () => {
    const hub = new CaptureHub(() => ({ stop() {} }))
    hub.subscribe(1280, 720, 30, () => {}); hub.subscribe(1920, 1080, 30, () => {})
    expect(hub.windows).toBe(2)
  })
  it('stopping twice is harmless, and a new subscriber after close opens a fresh window', () => {
    let opened = 0
    const hub = new CaptureHub(() => { opened++; return { stop() {} } })
    const off = hub.subscribe(1280, 720, 30, () => {}); off(); off()
    hub.subscribe(1280, 720, 30, () => {})
    expect(opened).toBe(2)
  })
})
