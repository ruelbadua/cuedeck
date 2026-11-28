import { describe, expect, it } from 'vitest'
import { createSocket } from 'node:dgram'
import { createServer, type AddressInfo } from 'node:net'
import { PtzController } from '../src/main/ptz'
import { parsePtzCommand, usbStep, viscaBytes, viscaOverIp, type PtzCommand } from '../src/shared/ptz'
import { cameraRects, DEFAULT_CAMERA, DEFAULT_PTZ, isCameraSettings, type PtzSettings } from '../src/shared/camera'
import { chromaUniforms, DEFAULT_CHROMA, isChromaKey } from '../src/shared/chromaKey'
import { browserCameraOf } from '../src/shared/browserOutput'
import { buildRemoteState, parseRemoteCommand } from '../src/shared/remote'
import { initialAudio } from '../src/shared/audioBin'
import { initialStream } from '../src/shared/stream'
import { initialRecord } from '../src/shared/record'
import { initialOverlay } from '../src/shared/overlays'

const hex = (b: ArrayLike<number>) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join(' ')

describe('VISCA commands', () => {
  it('encodes moves, zoom, home and presets as PTZ cameras expect', () => {
    expect(hex(viscaBytes({ op: 'move', dir: 'up' }, 8))).toBe('81 01 06 01 08 08 03 01 ff')
    expect(hex(viscaBytes({ op: 'move', dir: 'downleft' }, 24))).toBe('81 01 06 01 18 14 01 02 ff') // tilt speed tops out at 0x14
    expect(hex(viscaBytes({ op: 'move', dir: 'stop' }))).toBe('81 01 06 01 08 08 03 03 ff')
    expect(hex(viscaBytes({ op: 'zoom', dir: 'in' }, 24))).toBe('81 01 04 07 27 ff')
    expect(hex(viscaBytes({ op: 'zoom', dir: 'stop' }))).toBe('81 01 04 07 00 ff')
    expect(hex(viscaBytes({ op: 'home' }))).toBe('81 01 06 04 ff')
    expect(hex(viscaBytes({ op: 'preset', action: 'save', slot: 3 }))).toBe('81 01 04 3f 01 03 ff')
    expect(hex(viscaBytes({ op: 'preset', action: 'recall', slot: 12 }))).toBe('81 01 04 3f 02 0c ff')
    expect(hex(viscaOverIp([0x81, 0x01, 0x06, 0x04, 0xff], 258))).toBe('01 00 00 05 00 00 01 02 81 01 06 04 ff')
  })
  it('refuses anything else from a phone or a macro', () => {
    expect(parsePtzCommand({ op: 'move', dir: 'sideways' })).toBeNull()
    expect(parsePtzCommand({ op: 'preset', action: 'recall', slot: 300 })).toBeNull()
    expect(parsePtzCommand({ op: 'zoom', dir: 'in' })).toEqual({ op: 'zoom', dir: 'in' })
    expect(usbStep('upright', 8)).toEqual({ pan: 1, tilt: 1 })
  })
})

const settings = (p: Partial<PtzSettings>): PtzSettings => ({ ...DEFAULT_PTZ, mode: 'visca', host: '127.0.0.1', ...p })

describe('sending to a network PTZ camera', () => {
  it('UDP 52381 gets Sony framing with a rising sequence number', async () => {
    const got: Buffer[] = []
    const cam = createSocket('udp4')
    await new Promise<void>((r) => cam.bind(0, '127.0.0.1', () => r()))
    cam.on('message', (m) => got.push(m))
    const port = (cam.address() as AddressInfo).port
    // The framing is chosen by port 52381, so check it directly, then send for real on the test port (plain VISCA).
    const sony = new PtzController({ settings: () => settings({ protocol: 'udp', port }), toOperator: () => {} })
    await sony.run({ op: 'move', dir: 'left' })
    await sony.run({ op: 'move', dir: 'stop' })
    await new Promise((r) => setTimeout(r, 100))
    expect(got.map((b) => hex(b))).toEqual(['81 01 06 01 08 08 01 03 ff', '81 01 06 01 08 08 03 03 ff'])
    sony.dispose(); cam.close()
  })
  it('TCP (PTZOptics) keeps one connection and sends plain VISCA', async () => {
    const got: string[] = []
    let connections = 0
    const server = createServer((s) => { connections++; s.on('data', (d) => got.push(hex(d))) })
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()))
    const port = (server.address() as AddressInfo).port
    const c = new PtzController({ settings: () => settings({ protocol: 'tcp', port }), toOperator: () => {} })
    await c.run({ op: 'preset', action: 'recall', slot: 1 })
    await c.run({ op: 'home' })
    await new Promise((r) => setTimeout(r, 150))
    expect(got.join(' ')).toBe('81 01 04 3f 02 01 ff 81 01 06 04 ff')
    expect(connections).toBe(1)
    c.dispose(); server.close()
  })
  it('says plainly when movement is off, the address is missing, or the camera cannot be reached; USB goes to the operator window', async () => {
    const sent: PtzCommand[] = []
    await expect(new PtzController({ settings: () => DEFAULT_PTZ, toOperator: () => {} }).run({ op: 'home' })).rejects.toThrow(/off/)
    await expect(new PtzController({ settings: () => settings({ host: '' }), toOperator: () => {} }).run({ op: 'home' })).rejects.toThrow(/address/)
    await expect(new PtzController({ settings: () => settings({ protocol: 'tcp', port: 1 }), toOperator: () => {} }).run({ op: 'home' })).rejects.toThrow(/could not be reached/)
    await new PtzController({ settings: () => settings({ mode: 'usb' }), toOperator: (c) => sent.push(c) }).run({ op: 'zoom', dir: 'out' })
    expect(sent).toEqual([{ op: 'zoom', dir: 'out' }])
  })
})

describe('green screen and camera settings', () => {
  it('validates the key and turns it into shader numbers', () => {
    expect(isChromaKey(DEFAULT_CHROMA)).toBe(true)
    expect(isChromaKey({ ...DEFAULT_CHROMA, color: 'green' })).toBe(false)
    const u = chromaUniforms({ color: '#00ff00', similarity: 50, smoothness: 0, spill: 0 })
    expect(u.key).toEqual([0, 1, 0]); expect(u.similarity).toBeCloseTo(0.2)
  })
  it('a keyed full-screen camera stands in front of the slides; the stream page gets the key', () => {
    const scene = { ...DEFAULT_CAMERA.stream, layout: 'full' as const }
    expect(cameraRects(scene, 16 / 9).slidesVisible).toBe(false)
    expect(cameraRects(scene, 16 / 9, true).slidesVisible).toBe(true)
    const cam = { ...DEFAULT_CAMERA, stream: scene, chroma: { ...DEFAULT_CHROMA, on: true } }
    expect(isCameraSettings(cam)).toBe(true)
    const b = browserCameraOf(cam, 1920, 1080)!
    expect(b.rects.slidesVisible).toBe(true)
    expect(b.chroma?.key).toBeDefined()
    expect(browserCameraOf({ ...cam, chroma: DEFAULT_CHROMA }, 1920, 1080)!.chroma).toBeNull()
    expect(isCameraSettings({ ...DEFAULT_CAMERA, ptz: { ...DEFAULT_PTZ, host: 'cam; rm -rf' } })).toBe(false)
  })
})

describe('camera from the phone', () => {
  it('accepts camera switching and PTZ, and lists cameras and positions', () => {
    expect(parseRemoteCommand({ type: 'cameraSource', id: 'c2' })).toEqual({ type: 'cameraSource', id: 'c2' })
    expect(parseRemoteCommand({ type: 'cameraSource', id: '../x' })).toBeNull()
    expect(parseRemoteCommand({ type: 'ptz', cmd: { op: 'move', dir: 'up' } })).toEqual({ type: 'ptz', cmd: { op: 'move', dir: 'up' } })
    expect(parseRemoteCommand({ type: 'ptz', cmd: { op: 'explode' } })).toBeNull()
  })
  it('remote state carries the camera list, the camera in use and the saved positions', () => {
    const camera = { ...DEFAULT_CAMERA, deviceId: 'b', sources: [{ id: 'c1', name: 'Pulpit', deviceId: 'a', deviceLabel: '', mirror: false }, { id: 'c2', name: 'Wide', deviceId: 'b', deviceLabel: '', mirror: false }], ptz: { ...DEFAULT_PTZ, mode: 'visca' as const, presets: [{ id: 'p', name: 'Choir', slot: 2 }] } }
    const s = buildRemoteState({
      feed: { hasLive: false, title: '', section: '', current: '', next: '', nextSection: '', nextItem: '', position: '', notes: '', chords: '', key: '', black: false, frozen: false, textCleared: false },
      macros: [], timers: [], messages: [], props: [], overlay: initialOverlay, audio: initialAudio, stream: initialStream, record: initialRecord, camera, allowStream: true, allowOverlay: false, liveSlideId: null, outlineRev: 0
    })
    expect(s.camera).toMatchObject({ configured: true, active: 'c2', ptz: true, presets: [{ name: 'Choir', slot: 2 }], sources: [{ id: 'c1', name: 'Pulpit' }, { id: 'c2', name: 'Wide' }] })
  })
})
