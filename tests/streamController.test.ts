import { describe, expect, it } from 'vitest'
import { EventEmitter } from 'node:events'
import { StreamController, addressHasKey, type ChildLike, type StreamDeps } from '../src/main/streamController'
import { DEFAULT_STREAM, type StreamStatus } from '../src/shared/stream'

class FakeChild extends EventEmitter {
  written: Uint8Array[] = []
  ended = false
  killed: string[] = []
  stdinEvents = new EventEmitter()
  stderr = new EventEmitter()
  backpressure = false
  stdin = {
    write: (c: Uint8Array) => { this.written.push(c); return !this.backpressure },
    end: () => { this.ended = true },
    once: (e: string, cb: () => void) => this.stdinEvents.once(e, cb),
    on: (e: string, cb: () => void) => this.stdinEvents.on(e, cb)
  }
  kill(sig?: NodeJS.Signals) { this.killed.push(sig ?? 'SIGTERM'); return true }
  say(text: string) { this.stderr.emit('data', Buffer.from(text)) }
  die(code = 1) { this.emit('exit', code) }
}

function make(over: Partial<StreamDeps> = {}, key = 'SECRET123') {
  const children: FakeChild[] = []
  const spawned: string[][] = []
  const statuses: StreamStatus[] = []
  const timers: { fn: () => void; ms: number; live: boolean }[] = []
  const capture = { starts: 0, stops: 0, onFrame: (_f: Uint8Array) => {} }
  const pacerTicks: (() => void)[] = []
  const d: StreamDeps = {
    settings: () => DEFAULT_STREAM, key: () => key, platform: 'win32', findFfmpeg: (p) => p || 'ffmpeg',
    spawn: (_c, args) => { const c = new FakeChild(); children.push(c); spawned.push(args); return c as unknown as ChildLike },
    startCapture: (_w, _h, _f, onFrame) => { capture.starts++; capture.onFrame = onFrame; return { stop: () => { capture.stops++ } } },
    emit: (s) => statuses.push(s), now: () => 5000,
    schedule: (fn, ms) => { const t = { fn, ms, live: true }; timers.push(t); return t as never },
    cancel: (t) => { (t as unknown as { live: boolean }).live = false },
    pacer: () => ({ push() {}, start() {}, stop() {}, running: true, sent: 0, skipped: 0 }) as never,
    ...over
  }
  const c = new StreamController(d)
  const fire = () => timers.filter((t) => t.live).forEach((t) => { t.live = false; t.fn() })
  return { c, children, spawned, statuses, capture, timers, fire, pacerTicks }
}
const PROGRESS = 'frame=  60 fps= 30 q=28.0 size=512kB time=00:00:02.00 bitrate=4400.0kbits/s dup=0 drop=0 speed=1x\r'

describe('stream controller', () => {
  it('starts ffmpeg with the key, begins capture, and goes live on the first progress line', () => {
    const h = make()
    h.c.start()
    expect(h.c.get().state).toBe('starting')
    expect(h.spawned[0].at(-1)).toBe('rtmp://a.rtmp.youtube.com/live2/SECRET123')
    expect(h.capture.starts).toBe(1)
    h.children[0].say(PROGRESS)
    expect(h.c.get()).toMatchObject({ state: 'live', startedAt: 5000, bitrateKbps: 4400 })
  })
  it('refuses to start without an address or key, and says why', () => {
    expect(() => make({ settings: () => ({ ...DEFAULT_STREAM, url: '' }) }).c.start()).toThrow(/streaming address/)
    const h = make({}, '')
    expect(() => h.c.start()).toThrow(/stream key/)
    expect(h.c.get()).toMatchObject({ state: 'error' })
    expect(h.children).toHaveLength(0)
    expect(h.capture.starts).toBe(0)
  })
  it('a key inside the address is enough', () => {
    const h = make({ settings: () => ({ ...DEFAULT_STREAM, url: 'rtmp://ingest.example/app/abc123' }) }, '')
    h.c.start()
    expect(h.spawned[0].at(-1)).toBe('rtmp://ingest.example/app/abc123')
    expect(addressHasKey('rtmp://a.rtmp.youtube.com/live2')).toBe(false)
    expect(addressHasKey('rtmps://live-api-s.facebook.com:443/rtmp/')).toBe(false)
    expect(addressHasKey('rtmp://host/app/key')).toBe(true)
  })
  it('a missing ffmpeg is reported clearly and nothing starts', () => {
    const h = make({ findFfmpeg: () => null })
    expect(() => h.c.start()).toThrow(/ffmpeg was not found/)
    expect(h.capture.starts).toBe(0)
  })
  it('frames are sent to ffmpeg; when ffmpeg falls behind they are skipped until it drains', () => {
    let write: (f: Uint8Array) => boolean = () => false
    const h = make({ pacer: (_fps, w) => { write = w; return { push() {}, start() {}, stop() {}, running: true, sent: 0, skipped: 0 } as never } })
    h.c.start()
    expect(write(new Uint8Array([1]))).toBe(true)
    h.children[0].backpressure = true
    expect(write(new Uint8Array([2]))).toBe(true) // accepted, but now waiting
    expect(write(new Uint8Array([3]))).toBe(false) // skipped
    h.children[0].backpressure = false
    h.children[0].stdinEvents.emit('drain')
    expect(write(new Uint8Array([4]))).toBe(true)
    expect(h.children[0].written.map((f) => f[0])).toEqual([1, 2, 4])
  })
  it('a dropped connection reconnects with the same key and keeps capturing', () => {
    const h = make()
    h.c.start(); h.children[0].say(PROGRESS)
    h.children[0].say('av_interleaved_write_frame(): Broken pipe')
    h.children[0].die(1)
    expect(h.c.get()).toMatchObject({ state: 'reconnecting', attempt: 1, retryInMs: 2000, startedAt: 5000 })
    expect(h.capture.stops).toBe(0)
    h.fire()
    expect(h.children).toHaveLength(2)
    expect(h.spawned[1].at(-1)).toBe('rtmp://a.rtmp.youtube.com/live2/SECRET123')
    h.children[1].say(PROGRESS)
    expect(h.c.get()).toMatchObject({ state: 'live', attempt: 0 })
  })
  it('a rejected key stops with a clear message and is not retried', () => {
    const h = make()
    h.c.start()
    h.children[0].say('rtmp://x: Server returned 403 Forbidden')
    h.children[0].die(1)
    expect(h.c.get()).toMatchObject({ state: 'error' })
    expect(h.c.get().message).toMatch(/stream key/)
    expect(h.capture.stops).toBe(1)
    expect(h.timers).toHaveLength(0)
  })
  it('a program that cannot start (ENOENT) is a clear error, even though no exit event follows', () => {
    const h = make()
    h.c.start()
    h.children[0].emit('error', new Error('spawn C:\\bad\\ffmpeg.exe ENOENT'))
    expect(h.c.get()).toMatchObject({ state: 'error' })
    expect(h.c.get().message).toMatch(/could not be started/)
    h.children[0].die(1) // a late exit changes nothing
    expect(h.c.get().state).toBe('error')
  })
  it('stop ends ffmpeg politely, then forces it if it will not leave', () => {
    const h = make()
    h.c.start(); h.children[0].say(PROGRESS)
    h.c.stop()
    expect(h.c.get().state).toBe('stopping')
    expect(h.children[0].ended).toBe(true)
    expect(h.children[0].killed).toEqual(['SIGTERM'])
    h.fire() // grace period over
    expect(h.children[0].killed).toEqual(['SIGTERM', 'SIGKILL'])
    h.children[0].die(255)
    expect(h.c.get().state).toBe('idle')
    expect(h.capture.stops).toBe(1)
  })
  it('stopping during the wait before a reconnect cancels it', () => {
    const h = make()
    h.c.start(); h.children[0].die(1)
    expect(h.c.get().state).toBe('reconnecting')
    h.c.stop()
    expect(h.c.get().state).toBe('idle')
    h.fire()
    expect(h.children).toHaveLength(1)
    expect(h.capture.stops).toBe(1)
  })
  it('the stream key never appears in anything that is logged or shown', () => {
    const logs: string[] = []
    const h = make({ log: (_l, m) => logs.push(m) })
    h.c.start()
    h.children[0].say('Failed to open rtmp://a.rtmp.youtube.com/live2/SECRET123: Connection refused')
    h.children[0].die(1)
    expect(JSON.stringify(h.statuses)).not.toContain('SECRET123')
    expect(logs.join('\n')).not.toContain('SECRET123')
  })
  it('a second start while live does nothing', () => {
    const h = make()
    h.c.start(); h.c.start()
    expect(h.children).toHaveLength(1)
  })
  it('after an error the operator can simply start again', () => {
    const h = make({}, '')
    expect(() => h.c.start()).toThrow()
    const h2 = make()
    h2.c.start(); h2.children[0].say('Server returned 403 Forbidden'); h2.children[0].die(1)
    h2.c.start()
    expect(h2.children).toHaveLength(2)
    expect(h2.c.get().state).toBe('starting')
  })
})
