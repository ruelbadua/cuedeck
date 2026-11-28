import { afterEach, describe, expect, it } from 'vitest'
import net from 'node:net'
import { NetworkManager, lanAddresses } from '../src/main/network'
import { MacroRunner } from '../src/main/macroRunner'
import { ChatService } from '../src/main/chatService'
import { initialLive, reduceLive } from '../src/shared/liveReducer'
import { initialOverlay } from '../src/shared/overlays'
import { initialAudio } from '../src/shared/audioBin'
import { initialMedia } from '../src/shared/mediaReducer'
import { initialStream } from '../src/shared/stream'
import { initialRecord } from '../src/shared/record'
import { EMPTY_FEED } from '../src/shared/stage'
import { DEFAULT_SETTINGS } from '../src/shared/validate'
import type { LiveCommand, LiveState, OverlayCommand, Settings } from '../src/shared/types'

let port = 38600 + Math.floor(Math.random() * 300)
const managers: NetworkManager[] = []
afterEach(async () => { for (const m of managers.splice(0)) await m.dispose() })

function make(over: Partial<Settings> = {}) {
  const settings: Settings = { ...DEFAULT_SETTINGS, ...over }
  const log: string[] = []
  let live: LiveState = initialLive
  const relays: string[] = []; const audioReqs: unknown[] = []; const streamCalls: string[] = []; const recordCalls: string[] = []; const cameraCalls: string[] = []
  const overlayCmds: OverlayCommand[] = []
  const runner = new MacroRunner({
    settings: { get: (k) => settings[k] }, setSetting: () => {},
    live: { get: () => live, dispatch: (c: LiveCommand) => { live = reduceLive(live, c) } },
    overlay: { dispatch: () => {} }, audio: () => {}, stream: () => {}, record: () => {}, setCameraLayout: () => {}
  })
  const m = new NetworkManager({
    settings: { get: (k) => settings[k], set: (k, v) => { (settings as unknown as Record<string, unknown>)[k] = v } },
    live: { get: () => live, output: () => live, dispatch: (c: LiveCommand) => { live = reduceLive(live, c) } }, overlay: { get: () => initialOverlay, dispatch: (c) => { overlayCmds.push(c) } }, chat: new ChatService(() => {}), media: { get: () => initialMedia }, setCameraLayout: (t, l) => { cameraCalls.push(`${t}:${l}`) }, audio: { get: () => initialAudio, request: (r) => { audioReqs.push(r) } },
    stream: { get: () => initialStream, start: () => { streamCalls.push('start') }, stop: () => { streamCalls.push('stop') } },
    record: { get: () => initialRecord, start: () => { recordCalls.push('start') }, stop: () => { recordCalls.push('stop') } },
    macros: runner, feed: () => EMPTY_FEED, mediaFile: () => null, relay: (c) => { relays.push(c.type === 'goto' ? `goto:${c.slideId}` : c.type) },
    interfaces: () => ({ Ethernet: [{ address: '192.168.1.50', family: 'IPv4', internal: false }], lo: [{ address: '127.0.0.1', family: 'IPv4', internal: true }] }),
    log: (_l, msg) => log.push(msg)
  })
  managers.push(m)
  const setLive = (c: LiveCommand): void => { live = reduceLive(live, c) }
  return { m, overlayCmds, setLive, settings, relays, audioReqs, streamCalls, recordCalls, cameraCalls, log, get live() { return live } }
}
const enable = (s: Settings, o: Partial<Settings['network']>): void => { s.network = { ...s.network, port: ++port, ...o } }

describe('lan addresses', () => {
  it('keeps real network addresses only', () => {
    expect(lanAddresses({
      a: [{ address: '192.168.1.5', family: 'IPv4', internal: false }, { address: 'fe80::1', family: 'IPv6', internal: false }],
      b: [{ address: '127.0.0.1', family: 'IPv4', internal: true }, { address: '169.254.3.3', family: 'IPv4', internal: false }],
      c: [{ address: '10.0.0.9', family: 4, internal: false }, { address: '192.168.1.5', family: 'IPv4', internal: false }]
    })).toEqual(['192.168.1.5', '10.0.0.9'])
  })
})

describe('network manager', () => {
  it('does nothing until a feature is turned on', async () => {
    const h = make(); await h.m.apply()
    expect(h.m.serverRunning).toBe(false)
    expect(h.m.info().remoteUrls).toEqual([])
  })
  it('turning on remote control creates a PIN and an output key and listens on the network', async () => {
    const h = make(); enable(h.settings, { remoteEnabled: true })
    await h.m.apply()
    expect(h.settings.network.pin).toMatch(/^\d{6}$/)
    expect(h.settings.outputKey).toMatch(/^[0-9a-f]{32}$/)
    const info = h.m.info()
    expect(info.running).toBe(true)
    expect(info.remoteUrls).toEqual([`http://192.168.1.50:${h.settings.network.port}/`])
    expect(info.outputUrls).toEqual([]) // browser sources are off
    const r = await fetch(`http://127.0.0.1:${h.settings.network.port}/`)
    expect(r.status).toBe(200)
  })
  it('browser sources give addresses with the key, and turning the switch off stops serving them', async () => {
    const h = make(); enable(h.settings, { outputEnabled: true })
    await h.m.apply()
    const key = h.settings.outputKey
    expect(h.m.info().outputUrls[0]).toContain(`/output?key=${key}`)
    expect(h.m.info().lyricsUrls[0]).toContain('mode=lyrics')
    expect((await fetch(`http://127.0.0.1:${h.settings.network.port}/output?key=${key}`)).status).toBe(200)
    h.settings.network = { ...h.settings.network, outputEnabled: false }
    await h.m.apply()
    expect(h.m.serverRunning).toBe(false)
  })
  it('streaming alone serves the output page on this computer only', async () => {
    const h = make(); enable(h.settings, {})
    expect(h.settings.outputKey).toBe('') // nothing has created a key yet
    await h.m.setStreaming(true)
    expect(h.settings.outputKey).toMatch(/^[0-9a-f]{32}$/)
    expect(h.m.serverRunning).toBe(true)
    expect(h.m.info().outputUrls).toEqual([]) // nothing advertised to the network
    expect((await fetch(h.m.internalOutputUrl())).status).toBe(200)
    expect((await fetch(`http://127.0.0.1:${h.settings.network.port}/`)).status).toBe(404) // no remote
    await h.m.setStreaming(false)
    expect(h.m.serverRunning).toBe(false)
  })
  it('a busy port is reported in plain words', async () => {
    const blocker = net.createServer(); const p = ++port
    await new Promise<void>((r) => blocker.listen(p, '0.0.0.0', r))
    const h = make(); enable(h.settings, { remoteEnabled: true, port: p }); h.settings.network = { ...h.settings.network, port: p }
    await h.m.apply()
    expect(h.m.info().error).toMatch(/already in use/)
    expect(h.m.info().running).toBe(false)
    await new Promise((r) => blocker.close(r))
  })
  it('changing the port moves the server', async () => {
    const h = make(); enable(h.settings, { remoteEnabled: true })
    await h.m.apply()
    const first = h.settings.network.port
    enable(h.settings, { remoteEnabled: true })
    await h.m.apply()
    expect((await fetch(`http://127.0.0.1:${h.settings.network.port}/`)).status).toBe(200)
    await expect(fetch(`http://127.0.0.1:${first}/`)).rejects.toBeTruthy()
  })
  it('a new PIN signs everyone out; a new output key changes the address', async () => {
    const h = make(); enable(h.settings, { remoteEnabled: true })
    await h.m.apply()
    const oldKey = h.settings.outputKey, oldPin = h.settings.network.pin
    const login = await fetch(`http://127.0.0.1:${h.settings.network.port}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: oldPin }) })
    expect(login.status).toBe(200)
    expect(h.m.auth.activeSessions).toBe(1)
    h.m.regeneratePin(); h.m.regenerateOutputKey()
    expect(h.m.auth.activeSessions).toBe(0)
    expect(h.settings.network.pin).not.toBe(oldPin)
    expect(h.settings.outputKey).not.toBe(oldKey)
  })
  it('runs what a phone asks for', async () => {
    const h = make({ messages: [], macros: [{ id: 'm', name: 'M', color: '#112233', actions: [{ type: 'black', state: 'on' }] }] })
    await h.m.execute({ type: 'next' }); await h.m.execute({ type: 'previous' })
    expect(h.relays).toEqual(['next', 'previous'])
    await h.m.execute({ type: 'goto', slideId: 'abc' })
    expect(h.relays).toEqual(['next', 'previous', 'goto:abc'])
    await h.m.execute({ type: 'black', state: 'on' })
    expect(h.live.black).toBe(true)
    await h.m.execute({ type: 'black', state: 'off' })
    expect(h.live.black).toBe(false)
    await h.m.execute({ type: 'macro', id: 'm' })
    expect(h.live.black).toBe(true)
    await h.m.execute({ type: 'audio', request: { type: 'next' } })
    expect(h.audioReqs).toEqual([{ type: 'next' }])
    await h.m.execute({ type: 'stream', op: 'start' }); await h.m.execute({ type: 'stream', op: 'stop' })
    expect(h.streamCalls).toEqual(['start', 'stop'])
    await h.m.execute({ type: 'record', op: 'start' }); await h.m.execute({ type: 'record', op: 'stop' })
    expect(h.recordCalls).toEqual(['start', 'stop'])
    await h.m.execute({ type: 'camera', target: 'stream', layout: 'pip' })
    expect(h.cameraCalls).toEqual(['stream:pip'])
  })
  it('tells the phone when something no longer exists', async () => {
    const h = make()
    await expect(h.m.execute({ type: 'message', op: 'show', id: 'gone' })).rejects.toThrow(/no longer exists/)
    await expect(h.m.execute({ type: 'timer', op: 'start', id: 'gone' })).rejects.toThrow(/no longer exists/)
    await expect(h.m.execute({ type: 'macro', id: 'gone' })).rejects.toThrow(/no longer exists/)
  })
  it('shows a phone announcement only when the operator allowed it', () => {
    const h = make()
    const req = { text: 'Room 3', target: 'audience' as const, seconds: 15, position: 'lower' as const }
    expect(() => h.m.quick(req)).toThrow(/turned off/)
    expect(h.overlayCmds).toEqual([])
    enable(h.settings, { allowOverlay: true })
    h.m.quick(req)
    const c = h.overlayCmds[0]
    expect(c.type).toBe('showMessage')
    if (c.type === 'showMessage') expect(c.message).toMatchObject({ text: 'Room 3', target: 'audience', autoHideSec: 15 })
  })
  it('tells the phone whether announcements are allowed', () => {
    const h = make()
    expect(h.m.remoteState().quick.allowed).toBe(false)
    enable(h.settings, { allowOverlay: true })
    expect(h.m.remoteState().quick.allowed).toBe(true)
  })
  it('zooms the live slide a step at a time, and says so when nothing is live', async () => {
    const h = make()
    await expect(h.m.execute({ type: 'zoom', step: 'in' })).rejects.toThrow(/Nothing is live/)
    h.setLive({ type: 'goLive', slide: { id: 'z', text: 'Words', background: '#000000' } })
    await h.m.execute({ type: 'zoom', step: 'in' })
    await h.m.execute({ type: 'zoom', step: 'in' })
    expect(h.m.remoteState().zoom).toEqual({ scale: 1.1, x: 50, y: 50 })
    await h.m.execute({ type: 'zoom', step: 'right' })
    expect(h.m.remoteState().zoom.x).toBe(60)
    await h.m.execute({ type: 'zoom', step: 'reset' })
    expect(h.m.remoteState().zoom.scale).toBe(1)
  })
})

describe('phone zoom', () => {
  it('zooms in and out, moves around, and resets', async () => {
    const h = make()
    h.setLive({ type: 'goLive', slide: { id: 'a', text: 'a', background: '#000000' } })
    expect(h.m.remoteState().live.zoom).toBe(1) // the plain magnification, for pages that only want a number
    await h.m.execute({ type: 'zoom', step: 'in' })
    await h.m.execute({ type: 'zoom', step: 'in' })
    expect(h.live.zoom.scale).toBe(1.1)
    expect(h.m.remoteState().live.zoom).toBe(1.1)
    await h.m.execute({ type: 'zoom', step: 'right' })
    expect(h.live.zoom.x).toBeGreaterThan(50)
    await h.m.execute({ type: 'zoom', step: 'out' })
    expect(h.live.zoom.scale).toBe(1.05)
    await h.m.execute({ type: 'zoom', step: 'reset' })
    expect(h.live.zoom).toEqual({ scale: 1, x: 50, y: 50 })
    expect(h.m.remoteState().live.zoom).toBe(1)
  })
})
