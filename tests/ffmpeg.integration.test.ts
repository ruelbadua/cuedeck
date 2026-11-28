// Runs the real ffmpeg. Skipped automatically on a computer without ffmpeg on the PATH.
import { describe, expect, it } from 'vitest'
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { RecordController } from '../src/main/recordController'
import { StreamController, type ChildLike } from '../src/main/streamController'
import { DEFAULT_RECORD } from '../src/shared/record'
import { DEFAULT_STREAM, buildFfmpegArgs, classifyFailure, type StreamSettings } from '../src/shared/stream'

const HAS = spawnSync('ffmpeg', ['-version']).status === 0
const dir = mkdtempSync(join(tmpdir(), 'shepherd-ff-'))
const W = 320, H = 180, FPS = 10
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** A moving test picture so the encoder has something to do. */
const frameAt = (i: number): Uint8Array => {
  const f = new Uint8Array(W * H * 4)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = (y * W + x) * 4; f[o] = (x + i * 8) & 255; f[o + 1] = (y * 2) & 255; f[o + 2] = (i * 20) & 255; f[o + 3] = 255 }
  return f
}
const probe = (file: string): { streams: { codec_type: string; codec_name: string; width?: number; height?: number }[]; format: { duration: string } } => {
  const r = spawnSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file], { encoding: 'utf8' })
  return JSON.parse(r.stdout)
}
async function waitFor(cond: () => boolean, ms: number, what: string): Promise<void> {
  const end = Date.now() + ms
  while (!cond()) { if (Date.now() > end) throw new Error(`timed out waiting for ${what}`); await sleep(50) }
}
const cfg = (o: Partial<StreamSettings> = {}): StreamSettings => ({ ...DEFAULT_STREAM, width: W, height: H, fps: FPS, videoKbps: 300, audioKbps: 64, ...o })
const feeder = (onFrame: (f: Uint8Array) => void) => { let i = 0; const t = setInterval(() => onFrame(frameAt(i++)), 100); return { stop: () => clearInterval(t) } }

describe.skipIf(!HAS)('real ffmpeg', () => {
  it('recording: frames in, a playable Matroska file out, with video and audio', async () => {
    const statuses: string[] = []
    const rec = new RecordController({
      settings: () => ({ ...DEFAULT_RECORD, width: W, height: H, fps: FPS, quality: 'small' }), audioDevice: () => '', ffmpegPath: () => '', platform: 'linux',
      findFfmpeg: () => 'ffmpeg', folder: () => dir, ensureFolder: () => {}, freeBytes: () => 10 ** 12, exists: (p) => existsSync(p), joinPath: (f, n) => join(f, n),
      spawn: (c, a) => spawn(c, a, { stdio: ['pipe', 'ignore', 'pipe'] }) as unknown as ChildLike,
      startCapture: (_w, _h, _f, onFrame) => feeder(onFrame), emit: (s) => statuses.push(s.state)
    })
    rec.start()
    await waitFor(() => rec.get().state === 'recording', 15000, 'first frames')
    await sleep(2500)
    rec.stop()
    await waitFor(() => rec.get().state === 'idle', 20000, 'the file to be finished')
    const file = rec.get().file!
    expect(existsSync(file) && statSync(file).size > 1000).toBe(true)
    const info = probe(file)
    const v = info.streams.find((s) => s.codec_type === 'video')!
    expect(v).toMatchObject({ codec_name: 'h264', width: W, height: H })
    expect(info.streams.find((s) => s.codec_type === 'audio')?.codec_name).toBe('aac')
    expect(Number(info.format.duration)).toBeGreaterThan(2)
    expect(statuses).toContain('recording')
  }, 60000)

  it('streaming: the controller sends real RTMP to a listening ffmpeg, goes live, and stops cleanly', async () => {
    const port = 19000 + Math.floor(Math.random() * 500)
    const out = join(dir, 'received.flv')
    const listener: ChildProcess = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-listen', '1', '-i', `rtmp://127.0.0.1:${port}/live/KEY123`, '-c', 'copy', '-f', 'flv', out], { stdio: 'ignore' })
    await sleep(1200)
    const seen: string[] = []; let live: { bitrateKbps: number; fps: number } | null = null
    const sc = new StreamController({
      settings: () => cfg({ url: `rtmp://127.0.0.1:${port}/live` }), key: () => 'KEY123', platform: 'linux', findFfmpeg: () => 'ffmpeg',
      spawn: (c, a) => spawn(c, a, { stdio: ['pipe', 'ignore', 'pipe'] }) as unknown as ChildLike,
      startCapture: (_w, _h, _f, onFrame) => feeder(onFrame),
      emit: (s) => { seen.push(s.state); if (s.state === 'live') live = { bitrateKbps: s.bitrateKbps, fps: s.fps } }
    })
    sc.start()
    await waitFor(() => sc.get().state === 'live', 20000, 'the stream to go live')
    await sleep(3000)
    sc.stop()
    await waitFor(() => sc.get().state === 'idle', 20000, 'the stream to stop')
    await new Promise<void>((r) => { listener.on('exit', () => r()); setTimeout(() => { listener.kill(); r() }, 6000) })
    expect(seen[0]).toBe('starting'); expect(seen).toContain('live'); expect(seen.at(-1)).toBe('idle')
    expect(live).not.toBeNull()
    const info = probe(out)
    expect(info.streams.find((s) => s.codec_type === 'video')).toMatchObject({ codec_name: 'h264', width: W, height: H })
    expect(info.streams.find((s) => s.codec_type === 'audio')?.codec_name).toBe('aac')
    expect(Number(info.format.duration)).toBeGreaterThan(2)
    // the key must not have been left in anything we kept
    expect(JSON.stringify(seen)).not.toContain('KEY123')
    expect(readFileSync(out).length).toBeGreaterThan(1000)
  }, 60000)

  it('several destinations: one encode goes to RTMP and SRT at once, and a dead extra destination is dropped with a warning', async () => {
    const port = 19600 + Math.floor(Math.random() * 300), sport = port + 400
    const rtmpOut = join(dir, 'multi.flv'), srtOut = join(dir, 'multi.ts')
    const rl: ChildProcess = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-listen', '1', '-i', `rtmp://127.0.0.1:${port}/live/MAINKEY`, '-c', 'copy', '-f', 'flv', rtmpOut], { stdio: 'ignore' })
    const sl: ChildProcess = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', `srt://127.0.0.1:${sport}?mode=listener`, '-c', 'copy', '-f', 'mpegts', srtOut], { stdio: 'ignore' })
    await sleep(1200)
    const warnings: string[] = []; const logs: string[] = []
    const sc = new StreamController({
      settings: () => cfg({ url: `rtmp://127.0.0.1:${port}/live` }), key: () => 'MAINKEY', platform: 'linux', findFfmpeg: () => 'ffmpeg',
      extras: () => [
        { id: 'a1', label: 'SRT box', url: `srt://127.0.0.1:${sport}`, key: 'SRTSECRET' },
        { id: 'a2', label: 'Dead one', url: 'rtmp://127.0.0.1:1/live', key: 'DEADKEY' }
      ],
      spawn: (c, a) => spawn(c, a, { stdio: ['pipe', 'ignore', 'pipe'] }) as unknown as ChildLike,
      startCapture: (_w, _h, _f, onFrame) => feeder(onFrame),
      emit: (s) => { if (s.warning && !warnings.includes(s.warning)) warnings.push(s.warning) },
      log: (_l, m) => logs.push(m)
    })
    sc.start()
    await waitFor(() => sc.get().state === 'live', 20000, 'the stream to go live')
    await sleep(3000)
    expect(sc.get().state).toBe('live') // the dead destination did not stop the stream
    sc.stop()
    await waitFor(() => sc.get().state === 'idle', 20000, 'the stream to stop')
    await Promise.all([rl, sl].map((l) => new Promise<void>((r) => { l.on('exit', () => r()); setTimeout(() => { l.kill(); r() }, 6000) })))
    for (const f of [rtmpOut, srtOut]) {
      const info = probe(f)
      expect(info.streams.find((s) => s.codec_type === 'video')).toMatchObject({ codec_name: 'h264', width: W, height: H })
      expect(info.streams.find((s) => s.codec_type === 'audio')?.codec_name).toBe('aac')
    }
    expect(warnings.join(' ')).toContain('Dead one')
    const kept = JSON.stringify({ warnings, logs })
    for (const k of ['MAINKEY', 'SRTSECRET', 'DEADKEY']) expect(kept).not.toContain(k)
  }, 60000)

  it('a closed port is reported as a connection problem, with retries, and the key is not shown', async () => {
    let status = ''; let message = ''
    const timers: { fn: () => void; ms: number }[] = []
    const sc = new StreamController({
      settings: () => cfg({ url: 'rtmp://127.0.0.1:1/live' }), key: () => 'SECRETKEY', platform: 'linux', findFfmpeg: () => 'ffmpeg',
      spawn: (c, a) => spawn(c, a, { stdio: ['pipe', 'ignore', 'pipe'] }) as unknown as ChildLike,
      startCapture: (_w, _h, _f, onFrame) => feeder(onFrame),
      schedule: (fn, ms) => { timers.push({ fn, ms }); return timers.length }, cancel: () => {},
      emit: (s) => { status = s.state; message = s.message ?? '' }
    })
    sc.start()
    await waitFor(() => status === 'reconnecting', 20000, 'a failed connection')
    expect(message).toMatch(/Could not reach/)
    expect(timers[0].ms).toBe(2000)
    expect(message).not.toContain('SECRETKEY')
    sc.stop()
    await waitFor(() => sc.get().state === 'idle', 10000, 'stop')
  })

  it('real ffmpeg error text is understood: missing hardware encoder and missing audio device', () => {
    // ffmpeg opens the network output before it starts the encoder, so these are sent to a null output to reach the encoder step.
    const run = (args: string[]): string => spawnSync('ffmpeg', [...args.slice(0, -3), '-f', 'null', '-'], { encoding: 'utf8', input: Buffer.alloc(W * H * 4 * 3), timeout: 20000 }).stderr
    const enc = run(buildFfmpegArgs(cfg({ encoder: 'h264_nvenc', url: 'rtmp://127.0.0.1:1/live' }), 'K', 'linux'))
    expect(classifyFailure(enc)).toMatchObject({ fatal: true })
    expect(classifyFailure(enc).message).toMatch(/video encoder/)
    const audio = run(buildFfmpegArgs(cfg({ audioDevice: 'no-such-device-xyz', url: 'rtmp://127.0.0.1:1/live' }), 'K', 'linux'))
    expect(classifyFailure(audio).fatal).toBe(true)
    expect(classifyFailure(audio).message).toMatch(/audio/i)
  })

  it('an unusable ffmpeg path is a clear error', async () => {
    const sc = new StreamController({
      settings: () => cfg(), key: () => 'K', platform: 'linux', findFfmpeg: () => '/definitely/not/ffmpeg',
      spawn: (c, a) => spawn(c, a, { stdio: ['pipe', 'ignore', 'pipe'] }) as unknown as ChildLike, startCapture: () => ({ stop() {} }), emit: () => {}
    })
    sc.start()
    await waitFor(() => sc.get().state === 'error', 10000, 'the error')
    expect(sc.get().message).toMatch(/could not be started/)
  })
})
