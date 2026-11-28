import { describe, expect, it } from 'vitest'
import { spawn, spawnSync } from 'node:child_process'
import { runSelfCheck, type RunResult, type SelfCheckDeps } from '../src/main/selfCheck'
import { DEFAULT_RECORD } from '../src/shared/record'
import { DEFAULT_NETWORK } from '../src/shared/remote'
import { DEFAULT_STREAM } from '../src/shared/stream'

const HAS = spawnSync('ffmpeg', ['-version']).status === 0
const ok = (stdout = '', stderr = ''): RunResult => ({ code: 0, stdout, stderr, failedToStart: false })
const base = (o: Partial<SelfCheckDeps> = {}): SelfCheckDeps => ({
  platform: 'win32', stream: { ...DEFAULT_STREAM, audioDevice: 'Mixer' }, recording: DEFAULT_RECORD, network: DEFAULT_NETWORK, hasKey: true, keyCanBeStored: true,
  findFfmpeg: () => 'C:\\ffmpeg.exe',
  run: async (_c, a) => a.includes('-version') ? ok('ffmpeg version 7.0 Copyright') : a.includes('-encoders') ? ok(' V....D libx264 H.264\n V....D h264_nvenc NV') : a.includes('-list_devices') ? ok('', '[dshow @ 1] "Mixer" (audio)') : ok('', 'frame=100 speed=2.0x\r'),
  recordFolder: () => 'D:\\Rec', ensureFolder: () => {}, freeBytes: () => 100 * 1024 ** 3, portIsFree: async () => true, serverRunningOn: () => null,
  lanAddresses: () => ['192.168.1.5'], resolveHost: async () => true, ...o
})
const byId = (items: { id: string; status: string; detail: string }[], id: string) => items.filter((i) => i.id === id)

describe('system check', () => {
  it('a healthy computer passes everything', async () => {
    const items = await runSelfCheck(base())
    expect(items.every((i) => i.status === 'ok' || i.status === 'info')).toBe(true)
    expect(byId(items, 'speed')[0].status).toBe('ok')
    expect(byId(items, 'audio')[0].detail).toMatch(/Mixer/)
  })
  it('no ffmpeg is a clear failure and the encoding tests are skipped', async () => {
    const items = await runSelfCheck(base({ findFfmpeg: () => null }))
    expect(byId(items, 'ffmpeg')[0].status).toBe('fail')
    expect(byId(items, 'speed')).toHaveLength(0)
  })
  it('a slow computer is told to lower the settings; a missing encoder is named', async () => {
    const slow = await runSelfCheck(base({ run: async (_c, a) => (a.includes('-version') ? ok('ffmpeg version 7.0') : a.includes('-encoders') ? ok(' V....D libx264 x') : ok('', 'speed=0.6x\r')) }))
    expect(byId(slow, 'speed')[0]).toMatchObject({ status: 'fail' })
    expect(byId(slow, 'speed')[0].detail).toMatch(/too slow/)
    const noNv = await runSelfCheck(base({ stream: { ...DEFAULT_STREAM, encoder: 'h264_nvenc', audioDevice: '' } }))
    expect(byId(noNv, 'speed')[0].status).toBe('ok') // this fake ffmpeg lists nvenc
    const noEnc = await runSelfCheck(base({ stream: { ...DEFAULT_STREAM, encoder: 'h264_amf', audioDevice: '' } }))
    expect(byId(noEnc, 'speed')[0].detail).toMatch(/does not include/)
  })
  it('recording is tested separately only when its settings differ', async () => {
    expect(byId(await runSelfCheck(base({ recording: { ...DEFAULT_RECORD, width: DEFAULT_STREAM.width, height: DEFAULT_STREAM.height, fps: DEFAULT_STREAM.fps } })), 'speed')).toHaveLength(1)
    expect(byId(await runSelfCheck(base()), 'speed')).toHaveLength(2)
  })
  it('a hardware encoder that cannot start is reported with the way out', async () => {
    const items = await runSelfCheck(base({ stream: { ...DEFAULT_STREAM, encoder: 'h264_nvenc', audioDevice: '' }, run: async (_c, a) => (a.includes('-version') ? ok('ffmpeg version 7.0') : a.includes('-encoders') ? ok(' V....D h264_nvenc x\n V....D libx264 x') : a.join(' ').includes('nvenc') ? { code: 1, stdout: '', stderr: 'Cannot load nvcuda.dll', failedToStart: false } : ok('', 'speed=2x\r')) }))
    expect(byId(items, 'speed')[0].detail).toMatch(/Software \(x264\)/)
  })
  it('audio: none chosen is a warning, a missing device is a failure that names the real ones', async () => {
    expect(byId(await runSelfCheck(base({ stream: { ...DEFAULT_STREAM, audioDevice: '' } })), 'audio')[0].status).toBe('warn')
    const missing = byId(await runSelfCheck(base({ stream: { ...DEFAULT_STREAM, audioDevice: 'Old Mic' } })), 'audio')[0]
    expect(missing.status).toBe('fail')
    expect(missing.detail).toMatch(/Mixer/)
  })
  it('destination: no address is fine, a bad address or unknown host is not, a missing key is a warning', async () => {
    expect(byId(await runSelfCheck(base({ stream: { ...DEFAULT_STREAM, url: '' } })), 'destination')[0].status).toBe('info')
    expect(byId(await runSelfCheck(base({ stream: { ...DEFAULT_STREAM, url: 'http://x' } as never })), 'destination')[0].status).toBe('fail')
    expect(byId(await runSelfCheck(base({ resolveHost: async () => false })), 'destination')[0].status).toBe('fail')
    expect(byId(await runSelfCheck(base({ hasKey: false })), 'destination')[0].status).toBe('warn')
    expect(byId(await runSelfCheck(base({ keyCanBeStored: false })), 'keystore')[0].status).toBe('warn')
  })
  it('recordings folder: unusable and nearly-full are failures; modest space is a warning', async () => {
    expect(byId(await runSelfCheck(base({ ensureFolder: () => { throw new Error('denied') } })), 'folder')[0].detail).toMatch(/denied/)
    expect(byId(await runSelfCheck(base({ freeBytes: () => 500 * 1024 ** 2 })), 'folder')[0].status).toBe('fail')
    expect(byId(await runSelfCheck(base({ freeBytes: () => 5 * 1024 ** 3 })), 'folder')[0].status).toBe('warn')
  })
  it('network: off is just info; a taken port fails; no network address warns', async () => {
    expect(byId(await runSelfCheck(base()), 'network')[0].status).toBe('info')
    const on = { ...DEFAULT_NETWORK, remoteEnabled: true }
    expect(byId(await runSelfCheck(base({ network: on, portIsFree: async () => false })), 'network')[0].detail).toMatch(/another program/)
    expect(byId(await runSelfCheck(base({ network: on, portIsFree: async () => false, serverRunningOn: () => 8686 })), 'network')[0].status).toBe('ok') // our own server is the one using it
    expect(byId(await runSelfCheck(base({ network: on, lanAddresses: () => [] })), 'network')[0].status).toBe('warn')
  })
  it('one check blowing up never stops the others', async () => {
    const items = await runSelfCheck(base({ resolveHost: async () => { throw new Error('dns exploded') }, run: async (_c, a) => { if (a.includes('-list_devices')) throw new Error('spawn failed'); return a.includes('-version') ? ok('ffmpeg version 7.0') : ok('', 'speed=2x\r') } }))
    expect(byId(items, 'destination')[0].detail).toMatch(/dns exploded/)
    expect(byId(items, 'audio')[0].detail).toMatch(/spawn failed/)
    expect(byId(items, 'folder')).toHaveLength(1)
  })
})

describe.skipIf(!HAS)('system check with the real ffmpeg', () => {
  it('measures a real encoding speed and finds the real encoders', async () => {
    const real = async (cmd: string, args: string[], timeoutMs: number): Promise<RunResult> => new Promise((resolve) => {
      let stdout = '', stderr = ''
      const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] })
      const t = setTimeout(() => p.kill(), timeoutMs)
      p.stdout.on('data', (c) => { stdout += c }); p.stderr.on('data', (c) => { stderr += c })
      p.on('error', () => { clearTimeout(t); resolve({ code: null, stdout, stderr, failedToStart: true }) })
      p.on('close', (code) => { clearTimeout(t); resolve({ code, stdout, stderr, failedToStart: false }) })
    })
    const items = await runSelfCheck(base({ platform: 'linux', findFfmpeg: () => 'ffmpeg', run: real, stream: { ...DEFAULT_STREAM, width: 640, height: 360, fps: 15, audioDevice: '' }, recording: { ...DEFAULT_RECORD, width: 640, height: 360, fps: 15 } }))
    expect(byId(items, 'ffmpeg')[0].status).toBe('ok')
    const speed = byId(items, 'speed')[0]
    expect(speed.detail).toMatch(/× real time/)
    expect(['ok', 'warn']).toContain(speed.status)
  })
  it('a hardware encoder the machine lacks is reported as a failure with the fix', async () => {
    const real = async (cmd: string, args: string[], timeoutMs: number): Promise<RunResult> => new Promise((resolve) => {
      let stdout = '', stderr = ''
      const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] })
      const t = setTimeout(() => p.kill(), timeoutMs)
      p.stdout.on('data', (c) => { stdout += c }); p.stderr.on('data', (c) => { stderr += c })
      p.on('close', (code) => { clearTimeout(t); resolve({ code, stdout, stderr, failedToStart: false }) })
    })
    const items = await runSelfCheck(base({ platform: 'linux', findFfmpeg: () => 'ffmpeg', run: real, stream: { ...DEFAULT_STREAM, width: 640, height: 360, fps: 15, encoder: 'h264_nvenc', audioDevice: '' }, recording: { ...DEFAULT_RECORD, width: 640, height: 360, fps: 15, encoder: 'h264_nvenc' } }))
    expect(byId(items, 'speed')[0].status).toBe('fail')
    expect(byId(items, 'speed')[0].detail).toMatch(/Software \(x264\)/)
  })
})
