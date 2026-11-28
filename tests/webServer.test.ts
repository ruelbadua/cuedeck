import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { RemoteAuth } from '../src/main/remoteAuth'
import { WebServer, parseRange } from '../src/main/webServer'
import { outputPage, remotePage, stagePage } from '../src/main/web/pages'
import { buildBrowserOutput } from '../src/shared/browserOutput'
import { initialAudio } from '../src/shared/audioBin'
import { initialStream } from '../src/shared/stream'
import { initialRecord } from '../src/shared/record'
import { DEFAULT_CAMERA } from '../src/shared/camera'
import { buildRemoteState, DEFAULT_NETWORK, type NetworkSettings, type RemoteCommand } from '../src/shared/remote'
import { reduceLive } from '../src/shared/liveReducer'
import { buildStagePayload } from '../src/shared/stagePayload'
import { BUILTIN_LAYOUTS, SAMPLE_FEED } from '../src/shared/stage'
import { ChatService } from '../src/main/chatService'
import type { QuickRequest } from '../src/shared/chat'
import type { LiveState, OverlayState } from '../src/shared/types'

const KEY = 'a'.repeat(32)
const dir = mkdtempSync(join(tmpdir(), 'shepherd-web-'))
const mediaPath = join(dir, 'clip.bin')
writeFileSync(mediaPath, Buffer.from('0123456789'))

let net: NetworkSettings = { ...DEFAULT_NETWORK, remoteEnabled: true, outputEnabled: true, pin: '4821' }
let live: LiveState = reduceLive({ current: null, black: false, textCleared: false, bgCleared: false, frozen: null, testPattern: false, cut: false, build: 0, zoom: { scale: 1, x: 50, y: 50 }, rehearsal: false, revision: 0 }, { type: 'goLive', slide: { id: 's', text: 'Hello church', background: '#112233', label: 'Verse' } })
const overlay: OverlayState = { timers: {}, messages: [], props: [], revision: 0 }
const executed: RemoteCommand[] = []
let outputAllowed = true
const chat = new ChatService(() => {})
const quickShown: QuickRequest[] = []
const server = new WebServer({
  network: () => net, outputKey: () => KEY, outputAllowed: () => outputAllowed, churchName: () => 'Grace <b>Church</b>',
  state: () => buildRemoteState({
    feed: { hasLive: true, title: 'Song', section: 'Verse', current: 'Hello church', next: 'More', nextSection: '', nextItem: '', position: '1 / 4', notes: '', chords: '', key: '', black: false, frozen: false, textCleared: false },
    macros: [{ id: 'm1', name: 'Start', color: '#336699', actions: [] }], timers: [], messages: [], props: [], overlay, audio: initialAudio, stream: initialStream, record: initialRecord, camera: DEFAULT_CAMERA, allowStream: net.allowStream, allowOverlay: net.allowOverlay, liveSlideId: 's1', outlineRev: 3
  }),
  stage: () => buildStagePayload(SAMPLE_FEED, BUILTIN_LAYOUTS[0], overlay, [], 0),
  outline: () => ({ rev: 3, slides: [{ id: 's1', label: 'Verse 1', group: 'Song', text: 'Hello church' }] }),
  output: () => buildBrowserOutput(live, overlay, { transitionType: 'push', transitionMs: 400, width: 1920, height: 1080 }),
  execute: async (c) => { if (c.type === 'macro' && c.id === 'boom') throw new Error('No such macro.'); executed.push(c) },
  chatList: (since) => chat.list(since), chatPost: (client, name, text) => chat.fromPhone(client, name, text), quick: (q) => { quickShown.push(q) },
  media: (id) => (id === 7 ? { path: mediaPath, mime: 'video/mp4' } : null),
  auth: new RemoteAuth()
})
let base = ''
beforeAll(async () => { const s = await server.start('127.0.0.1', 0); base = `http://127.0.0.1:${s.port}` })
afterAll(async () => { await server.stop() })

const post = (path: string, body: unknown, headers: Record<string, string> = {}) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) })
const login = async (): Promise<string> => { const r = await post('/api/login', { pin: '4821' }); return ((await r.json()) as { token: string }).token }

describe('phone remote', () => {
  it('serves the page only when remote control is on, with a nonce-based CSP, and escapes the church name', async () => {
    const r = await fetch(base + '/')
    const html = await r.text()
    const csp = r.headers.get('content-security-policy') ?? ''
    const nonce = /nonce-([^']+)'/.exec(csp)?.[1]
    expect(r.status).toBe(200)
    expect(nonce).toBeTruthy()
    expect(html).toContain(`nonce="${nonce}"`)
    expect(html).not.toContain('<b>Church')
    net = { ...net, remoteEnabled: false }
    expect((await fetch(base + '/')).status).toBe(404)
    expect((await post('/api/login', { pin: '4821' })).status).toBe(404)
    net = { ...net, remoteEnabled: true }
  })
  it('logs in with the PIN and rejects a wrong one', async () => {
    expect((await post('/api/login', { pin: '0000' })).status).toBe(401)
    const r = await post('/api/login', { pin: '4821' })
    expect(r.status).toBe(200)
    expect(((await r.json()) as { token: string }).token).toMatch(/^[0-9a-f]{48}$/)
  })
  it('state and commands need a token', async () => {
    expect((await fetch(base + '/api/state')).status).toBe(401)
    expect((await fetch(base + '/api/state', { headers: { Authorization: 'Bearer nope' } })).status).toBe(401)
    expect((await post('/api/command', { type: 'next' })).status).toBe(401)
    const token = await login()
    const s = await fetch(base + '/api/state', { headers: { Authorization: `Bearer ${token}` } })
    const state = (await s.json()) as { live: { current: string }; macros: { name: string }[] }
    expect(state.live.current).toBe('Hello church')
    expect(state.macros[0].name).toBe('Start')
  })
  it('runs allowed commands, refuses everything else, and reports failures', async () => {
    const token = await login()
    const h = { Authorization: `Bearer ${token}` }
    expect((await post('/api/command', { type: 'next' }, h)).status).toBe(200)
    expect((await post('/api/command', { type: 'macro', id: 'm1' }, h)).status).toBe(200)
    expect(executed).toEqual([{ type: 'next' }, { type: 'macro', id: 'm1' }])
    for (const bad of [{ type: 'deleteSong', id: 1 }, { type: 'setSetting', key: 'pin', value: '1' }, { type: 'macro' }, 'not json at all']) {
      expect((await post('/api/command', bad, h)).status).toBe(400)
    }
    const r = await post('/api/command', { type: 'macro', id: 'boom' }, h)
    expect(r.status).toBe(409)
    expect(((await r.json()) as { error: string }).error).toBe('No such macro.')
  })
  it('streaming from a phone needs its own switch', async () => {
    const h = { Authorization: `Bearer ${await login()}` }
    expect((await post('/api/command', { type: 'stream', op: 'start' }, h)).status).toBe(403)
    net = { ...net, allowStream: true }
    expect((await post('/api/command', { type: 'stream', op: 'start' }, h)).status).toBe(200)
    expect((await post('/api/command', { type: 'record', op: 'start' }, h)).status).toBe(200) // allowed while the switch is on
    net = { ...net, allowStream: false }
    expect((await post('/api/command', { type: 'record', op: 'start' }, h)).status).toBe(403)
  })
  it('refuses forged cross-site style requests: wrong content type, oversized or malformed bodies', async () => {
    const h = { Authorization: `Bearer ${await login()}` }
    expect((await fetch(base + '/api/command', { method: 'POST', headers: { ...h, 'Content-Type': 'text/plain' }, body: '{"type":"next"}' })).status).toBe(400)
    expect((await post('/api/command', 'x'.repeat(10000), h).catch(() => ({ status: 400 }))).status).toBe(400)
    expect((await post('/api/login', '{bad')).status).toBe(400)
    expect(await fetch(base + '/api/command', { method: 'PUT', headers: h })).toHaveProperty('status', 405)
  })
})

describe('browser-source output', () => {
  it('needs the output key and the output switch', async () => {
    expect((await fetch(base + '/output')).status).toBe(404)
    expect((await fetch(base + '/output?key=wrong')).status).toBe(404)
    expect((await fetch(base + `/output?key=${KEY}`)).status).toBe(200)
    outputAllowed = false
    expect((await fetch(base + `/output?key=${KEY}`)).status).toBe(404)
    expect((await fetch(base + `/api/output/events?key=${KEY}`)).status).toBe(404)
    outputAllowed = true
  })
  it('streams the live output as server-sent events, with the transition animation precomputed', async () => {
    const ctrl = new AbortController()
    const r = await fetch(base + `/api/output/events?key=${KEY}`, { signal: ctrl.signal })
    expect(r.headers.get('content-type')).toContain('text/event-stream')
    const reader = r.body!.getReader()
    const dec = new TextDecoder()
    const next = async (): Promise<Record<string, unknown>> => {
      let buf = ''
      for (;;) { const { value } = await reader.read(); buf += dec.decode(value); const m = /data: (.*)\n\n/.exec(buf); if (m) return JSON.parse(m[1]) }
    }
    const first = await next() as { lyrics: string; anim: { in: string }; revision: number }
    expect(first.lyrics).toBe('Hello church')
    expect(first.anim.in).toBe('pushin 400ms ease both')
    live = reduceLive(live, { type: 'black' })
    server.pushOutput()
    const second = await next() as { lyrics: string; revision: number }
    expect(second.lyrics).toBe('')
    expect(second.revision).not.toBe(first.revision)
    expect(server.clients).toBe(1)
    ctrl.abort()
    await new Promise((r) => setTimeout(r, 50))
    expect(server.clients).toBe(0)
  })
  it('serves only library media by numeric id, with range support', async () => {
    const get = (p: string, h: Record<string, string> = {}) => fetch(base + p, { headers: h })
    expect((await get('/media/7')).status).toBe(404) // no key
    const full = await get(`/media/7?key=${KEY}`)
    expect(full.status).toBe(200)
    expect(await full.text()).toBe('0123456789')
    const part = await get(`/media/7?key=${KEY}`, { Range: 'bytes=2-4' })
    expect(part.status).toBe(206)
    expect(part.headers.get('content-range')).toBe('bytes 2-4/10')
    expect(await part.text()).toBe('234')
    expect((await get(`/media/7?key=${KEY}`, { Range: 'bytes=50-60' })).status).toBe(416)
    expect((await get(`/media/8?key=${KEY}`)).status).toBe(404) // not in the library
    expect((await get(`/media/..%2F..%2Fetc%2Fpasswd?key=${KEY}`)).status).toBe(404)
    expect((await get(`/media/7abc?key=${KEY}`)).status).toBe(404)
  })
  it('never exposes other routes', async () => {
    for (const p of ['/etc/passwd', '/api/settings', '/.env', '/admin']) expect((await fetch(base + p)).status).toBe(404)
  })
})

describe('stage display and slide list', () => {
  it('the stage page needs the key and the switch, like the output page', async () => {
    expect((await fetch(base + '/stage')).status).toBe(404)
    expect((await fetch(base + '/stage?key=wrong')).status).toBe(404)
    const r = await fetch(base + `/stage?key=${KEY}`)
    expect(r.status).toBe(200)
    expect(r.headers.get('content-security-policy')).toContain("default-src 'none'")
    outputAllowed = false
    expect((await fetch(base + `/stage?key=${KEY}`)).status).toBe(404)
    expect((await fetch(base + `/api/stage/events?key=${KEY}`)).status).toBe(404)
    outputAllowed = true
  })
  it('stage events deliver the resolved stage and tablets are counted', async () => {
    const ctrl = new AbortController()
    const r = await fetch(base + `/api/stage/events?key=${KEY}`, { signal: ctrl.signal })
    const reader = r.body!.getReader(); const dec = new TextDecoder()
    let buf = ''
    for (;;) { const { value } = await reader.read(); buf += dec.decode(value); if (/data: (.*)\n\n/.test(buf)) break }
    const payload = JSON.parse(/data: (.*)\n\n/.exec(buf)![1]) as { items: { kind: string; text: string }[]; hasLive: boolean }
    expect(payload.items.find((i) => i.kind === 'current')?.text).toBe(SAMPLE_FEED.current)
    expect(payload.hasLive).toBe(true)
    expect(server.clients).toBeGreaterThan(0)
    ctrl.abort()
    await new Promise((res) => setTimeout(res, 50))
    expect(server.clients).toBe(0)
  })
  it('the slide list needs a PIN login', async () => {
    expect((await fetch(base + '/api/outline')).status).toBe(401)
    const r = await fetch(base + '/api/outline', { headers: { Authorization: `Bearer ${await login()}` } })
    expect(r.status).toBe(200)
    expect(await r.json()).toEqual({ rev: 3, slides: [{ id: 's1', label: 'Verse 1', group: 'Song', text: 'Hello church' }] })
    net = { ...net, remoteEnabled: false }
    expect((await fetch(base + '/api/outline')).status).toBe(404)
    net = { ...net, remoteEnabled: true }
  })
  it('a phone can pick a slide', async () => {
    const h = { Authorization: `Bearer ${await login()}` }
    expect((await post('/api/command', { type: 'goto', slideId: 's1' }, h)).status).toBe(200)
    expect(executed.at(-1)).toEqual({ type: 'goto', slideId: 's1' })
    expect((await post('/api/command', { type: 'goto', slideId: '' }, h)).status).toBe(400)
  })
})

describe('range parsing', () => {
  it('handles the forms browsers send', () => {
    expect(parseRange(undefined, 100)).toBe('none')
    expect(parseRange('bytes=0-9', 100)).toEqual({ start: 0, end: 9 })
    expect(parseRange('bytes=90-', 100)).toEqual({ start: 90, end: 99 })
    expect(parseRange('bytes=-10', 100)).toEqual({ start: 90, end: 99 })
    expect(parseRange('bytes=5-500', 100)).toEqual({ start: 5, end: 99 })
    expect(parseRange('bytes=100-', 100)).toBeNull()
    expect(parseRange('bytes=9-2', 100)).toBeNull()
    expect(parseRange('garbage', 100)).toBeNull()
    expect(parseRange('bytes=-0', 100)).toBeNull()
  })
})

describe('page scripts', () => {
  const scriptOf = (html: string): string => /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(html)![1]
  it('the output and remote scripts are valid JavaScript', () => {
    expect(() => new Function(scriptOf(outputPage('n')))).not.toThrow()
    expect(() => new Function(scriptOf(remotePage('n', 'Church')))).not.toThrow()
    expect(() => new Function(scriptOf(stagePage('n')))).not.toThrow()
  })
  it('pages carry no inline style attributes (the security policy would block them, and the layout would silently break)', () => {
    for (const html of [outputPage('n'), remotePage('n', 'x'), stagePage('n')]) {
      const markup = html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '')
      expect(markup).not.toMatch(/\sstyle\s*=/)
    }
  })
  it('pages load nothing from outside', () => {
    for (const html of [outputPage('n'), remotePage('n', 'x'), stagePage('n')]) expect(html).not.toMatch(/(src|href)="https?:/)
  })
})

describe('phone chat and quick overlay', () => {
  const authed = async () => ({ Authorization: `Bearer ${await login()}` })

  it('needs a signed-in phone to read or write chat', async () => {
    net = { ...net, remoteEnabled: true }
    expect((await fetch(base + '/api/chat')).status).toBe(401)
    expect((await post('/api/chat', { text: 'hi' })).status).toBe(401)
  })

  it('takes a phone message, cleans it, and returns it only to those asking after it', async () => {
    const h = await authed()
    const r = await post('/api/chat', { name: '  Sam\u0000  ', text: '  Need   water\n at the back  ' }, h)
    expect(r.status).toBe(200)
    const list = (await (await fetch(base + '/api/chat?since=0', { headers: h })).json()) as { messages: { id: number; name: string; text: string; from: string }[]; lastId: number }
    const mine = list.messages.find((m) => m.text === 'Need water at the back')
    expect(mine).toMatchObject({ name: 'Sam', from: 'phone' })
    const after = (await (await fetch(base + `/api/chat?since=${list.lastId}`, { headers: h })).json()) as { messages: unknown[] }
    expect(after.messages).toEqual([])
  })

  it('refuses an empty message and a flood', async () => {
    const h = await authed()
    expect((await post('/api/chat', { text: '   ' }, h)).status).toBe(400)
    let limited = 0
    for (let i = 0; i < 12; i++) if ((await post('/api/chat', { text: `m${i}` }, h)).status === 429) limited++
    expect(limited).toBeGreaterThan(0)
  })

  it('shows an announcement only when the operator allowed it', async () => {
    const h = await authed()
    net = { ...net, allowOverlay: false }
    expect((await post('/api/quick', { text: 'Parents: room 3', target: 'audience' }, h)).status).toBe(403)
    expect(quickShown).toHaveLength(0)
    net = { ...net, allowOverlay: true }
    expect((await post('/api/quick', { text: 'Parents: room 3', target: 'audience', seconds: 5000 }, h)).status).toBe(200)
    expect(quickShown[0]).toMatchObject({ text: 'Parents: room 3', target: 'audience', seconds: 120, position: 'lower' })
    expect((await post('/api/quick', { text: '  ' }, h)).status).toBe(400)
    expect((await fetch(base + '/api/state', { headers: h }).then((r) => r.json()) as { quick: { allowed: boolean } }).quick.allowed).toBe(true)
    net = { ...net, allowOverlay: false }
  })
})
