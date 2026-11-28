import type { RemoteDesign } from '../shared/remoteDesign'
import { randomBytes } from 'node:crypto'
import { createReadStream, statSync } from 'node:fs'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { transitionAnimations } from '../shared/animation'
import type { BrowserOutput } from '../shared/browserOutput'
import { parseQuickRequest, type ChatMessage, type QuickRequest } from '../shared/chat'
import type { PhoneChatResult } from './chatService'
import { parseRemoteCommand, type NetworkSettings, type RemoteCommand, type RemoteOutline, type RemoteState } from '../shared/remote'
import type { StagePayload } from '../shared/stagePayload'
import { RemoteAuth, safeEqual } from './remoteAuth'
import { outputPage, remotePage, stagePage } from './web/pages'

export interface MediaFile { path: string; mime: string }

export interface WebServerDeps {
  network(): NetworkSettings
  outputKey(): string
  /** True when browser-source pages may be loaded: the operator turned them on, or the app's own stream renderer needs them. */
  outputAllowed(): boolean
  churchName(): string
  remoteDesign?(): RemoteDesign
  state(): RemoteState
  output(): BrowserOutput
  stage(): StagePayload
  outline(): RemoteOutline
  execute(cmd: RemoteCommand): Promise<void>
  chatList(since: number): { messages: ChatMessage[]; lastId: number; epoch: number }
  chatPost(client: string, name: unknown, text: unknown): PhoneChatResult
  /** Shows a short announcement over the screens. May throw with a message the phone can show. */
  quick(req: QuickRequest): void
  media(id: number): MediaFile | null
  /** Where an added font's file is (the stream and OBS pages load the fonts imported presentations use). */
  fontPath?(file: string): string | null
  auth: RemoteAuth
}

export interface WebServerStatus { running: boolean; host: string; port: number; error: string | null }

const MAX_BODY = 4096
const MAX_SSE_CLIENTS = 20

/** "bytes=START-END", "bytes=START-" or "bytes=-SUFFIX". Returns null for anything unsatisfiable. */
export function parseRange(header: string | undefined, size: number): { start: number; end: number } | null | 'none' {
  if (!header) return 'none'
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (!m || (m[1] === '' && m[2] === '') || size <= 0) return null
  let start: number, end: number
  if (m[1] === '') { const n = Number(m[2]); if (n === 0) return null; start = Math.max(0, size - n); end = size - 1 }
  else { start = Number(m[1]); end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1) }
  return start <= end && start < size ? { start, end } : null
}

export class WebServer {
  private server: http.Server | null = null
  private sse = new Set<http.ServerResponse>()
  private stageSse = new Set<http.ServerResponse>()
  private lastStage = ''
  private stageTicker: ReturnType<typeof setInterval> | null = null
  private keepAlive: ReturnType<typeof setInterval> | null = null
  status: WebServerStatus = { running: false, host: '127.0.0.1', port: 0, error: null }

  constructor(private deps: WebServerDeps) {}

  async start(host: string, port: number): Promise<WebServerStatus> {
    await this.stop()
    const server = http.createServer((req, res) => { void this.handle(req, res).catch(() => this.fail(res, 500, 'Something went wrong.')) })
    server.requestTimeout = 30_000
    server.headersTimeout = 10_000
    server.keepAliveTimeout = 5_000
    return new Promise((resolve) => {
      server.once('error', (e: NodeJS.ErrnoException) => {
        this.status = { running: false, host, port, error: e.code === 'EADDRINUSE' ? `Port ${port} is already in use. Choose another port.` : e.code === 'EACCES' ? `Not allowed to use port ${port}.` : `The web server could not start (${e.code ?? e.message}).` }
        resolve(this.status)
      })
      server.listen(port, host, () => {
        this.server = server
        this.status = { running: true, host, port: (server.address() as AddressInfo).port, error: null }
        this.keepAlive = setInterval(() => { for (const c of [...this.sse, ...this.stageSse]) c.write(': keep-alive\n\n') }, 15_000)
        // Clocks and timers on the stage display change every second even when nothing else does.
        this.stageTicker = setInterval(() => { this.pushStage(); this.tickOutput() }, 1000)
        resolve(this.status)
      })
    })
  }

  async stop(): Promise<void> {
    if (this.keepAlive) clearInterval(this.keepAlive)
    this.keepAlive = null
    if (this.stageTicker) clearInterval(this.stageTicker)
    this.stageTicker = null
    for (const c of [...this.sse, ...this.stageSse]) c.end()
    this.sse.clear(); this.stageSse.clear(); this.lastStage = ''
    const s = this.server
    this.server = null
    this.status = { ...this.status, running: false }
    if (!s) return
    s.closeAllConnections()
    await new Promise<void>((r) => s.close(() => r()))
  }

  /** Called whenever the live output or overlays change. */
  pushOutput(): void {
    if (this.sse.size === 0) return
    const json = this.outputJson()
    this.lastOutput = json
    const data = `data: ${json}\n\n`
    for (const c of this.sse) c.write(data)
  }

  /** Timers and clocks in props tick every second: browser sources get the new text, but only when it changed. */
  private tickOutput(): void {
    if (this.sse.size === 0) return
    const json = this.outputJson()
    if (json === this.lastOutput) return
    this.lastOutput = json
    const data = `data: ${json}\n\n`
    for (const c of this.sse) c.write(data)
  }
  private lastOutput = ''

  /** Sends the stage display to tablets, but only when what they would see has changed. */
  pushStage(): void {
    if (this.stageSse.size === 0) return
    const json = JSON.stringify(this.deps.stage())
    if (json === this.lastStage) return
    this.lastStage = json
    const data = `data: ${json}\n\n`
    for (const c of this.stageSse) c.write(data)
  }

  get clients(): number { return this.sse.size + this.stageSse.size }

  private outputJson(): string {
    const o = this.deps.output()
    return JSON.stringify({ ...o, anim: o.transition.cut ? {} : transitionAnimations(o.transition.type, o.transition.ms) })
  }

  private baseHeaders(extra: http.OutgoingHttpHeaders = {}): http.OutgoingHttpHeaders {
    return { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store', 'Cross-Origin-Resource-Policy': 'same-origin', ...extra }
  }

  private json(res: http.ServerResponse, status: number, body: unknown, extra: http.OutgoingHttpHeaders = {}): void {
    res.writeHead(status, this.baseHeaders({ 'Content-Type': 'application/json; charset=utf-8', ...extra }))
    res.end(JSON.stringify(body))
  }

  private fail(res: http.ServerResponse, status: number, error: string): void {
    if (res.headersSent) { res.end(); return }
    this.json(res, status, { error })
  }

  private html(res: http.ServerResponse, nonce: string, body: string): void {
    res.writeHead(200, this.baseHeaders({
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; img-src 'self' data:; media-src 'self'; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`
    }))
    res.end(body)
  }

  private bearer(req: http.IncomingMessage): string | null {
    const h = req.headers.authorization
    return h && h.startsWith('Bearer ') ? h.slice(7).trim() : null
  }

  private keyOk(url: URL): boolean {
    const key = this.deps.outputKey()
    const given = url.searchParams.get('key') ?? ''
    return this.deps.outputAllowed() && key !== '' && safeEqual(given, key)
  }

  private readBody(req: http.IncomingMessage): Promise<unknown> {
    return new Promise((resolve, reject) => {
      if (!(req.headers['content-type'] ?? '').toLowerCase().startsWith('application/json')) return reject(new Error('bad-type'))
      let size = 0
      const chunks: Buffer[] = []
      req.on('data', (c: Buffer) => { size += c.length; if (size > MAX_BODY) { reject(new Error('too-big')); req.destroy() } else chunks.push(c) })
      req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))) } catch { reject(new Error('bad-json')) } })
      req.on('error', reject)
    })
  }

  private async handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const method = req.method ?? 'GET'
    if (method !== 'GET' && method !== 'HEAD' && method !== 'POST') return this.fail(res, 405, 'Method not allowed.')
    let url: URL
    try { url = new URL(req.url ?? '/', 'http://localhost') } catch { return this.fail(res, 400, 'Bad request.') }
    const net = this.deps.network()
    const path = url.pathname
    const client = req.socket.remoteAddress ?? 'unknown'

    // ----- Phone remote
    if (path === '/' && method !== 'POST') {
      if (!net.remoteEnabled) return this.fail(res, 404, 'Not found.')
      const nonce = randomBytes(16).toString('base64')
      return this.html(res, nonce, remotePage(nonce, this.deps.churchName(), this.deps.remoteDesign?.()))
    }
    if (path === '/api/login' && method === 'POST') {
      if (!net.remoteEnabled) return this.fail(res, 404, 'Not found.')
      let body: unknown
      try { body = await this.readBody(req) } catch { return this.fail(res, 400, 'Bad request.') }
      const pin = typeof (body as { pin?: unknown })?.pin === 'string' ? (body as { pin: string }).pin.slice(0, 20) : ''
      const r = this.deps.auth.login(client, pin, net.pin)
      if (r.ok) return this.json(res, 200, { token: r.token })
      if (r.reason === 'locked') return this.json(res, 429, { error: `Too many wrong PINs. Try again in ${Math.max(1, Math.ceil(r.retryAfterMs / 1000))} seconds.` }, { 'Retry-After': String(Math.ceil(r.retryAfterMs / 1000)) })
      return this.json(res, 401, { error: 'That PIN is not right.' })
    }
    if (path === '/api/state' && method === 'GET') {
      if (!net.remoteEnabled) return this.fail(res, 404, 'Not found.')
      if (!this.deps.auth.check(this.bearer(req))) return this.fail(res, 401, 'Sign in again.')
      return this.json(res, 200, this.deps.state())
    }
    if (path === '/api/outline' && method === 'GET') {
      if (!net.remoteEnabled) return this.fail(res, 404, 'Not found.')
      if (!this.deps.auth.check(this.bearer(req))) return this.fail(res, 401, 'Sign in again.')
      return this.json(res, 200, this.deps.outline())
    }
    if (path === '/api/command' && method === 'POST') {
      if (!net.remoteEnabled) return this.fail(res, 404, 'Not found.')
      if (!this.deps.auth.check(this.bearer(req))) return this.fail(res, 401, 'Sign in again.')
      let body: unknown
      try { body = await this.readBody(req) } catch { return this.fail(res, 400, 'Bad request.') }
      const cmd = parseRemoteCommand(body)
      if (!cmd) return this.fail(res, 400, 'That command is not allowed.')
      if ((cmd.type === 'stream' || cmd.type === 'record') && !net.allowStream) return this.fail(res, 403, 'Starting the stream or a recording from a phone is turned off in CueDeck → Phone and OBS.')
      try { await this.deps.execute(cmd); return this.json(res, 200, { ok: true }) } catch (e) { return this.fail(res, 409, e instanceof Error ? e.message : 'Could not do that.') }
    }

    if (path === '/api/chat' && method === 'GET') {
      if (!net.remoteEnabled) return this.fail(res, 404, 'Not found.')
      if (!this.deps.auth.check(this.bearer(req))) return this.fail(res, 401, 'Sign in again.')
      const since = Number(url.searchParams.get('since') ?? 0)
      return this.json(res, 200, this.deps.chatList(Number.isInteger(since) && since >= 0 ? since : 0))
    }
    if (path === '/api/chat' && method === 'POST') {
      if (!net.remoteEnabled) return this.fail(res, 404, 'Not found.')
      if (!this.deps.auth.check(this.bearer(req))) return this.fail(res, 401, 'Sign in again.')
      let body: unknown
      try { body = await this.readBody(req) } catch { return this.fail(res, 400, 'Bad request.') }
      const b = (body ?? {}) as { name?: unknown; text?: unknown }
      const r = this.deps.chatPost(client, b.name, b.text)
      return r.ok ? this.json(res, 200, { ok: true, message: r.message }) : this.fail(res, r.error.startsWith('You are') ? 429 : 400, r.error)
    }
    if (path === '/api/quick' && method === 'POST') {
      if (!net.remoteEnabled) return this.fail(res, 404, 'Not found.')
      if (!this.deps.auth.check(this.bearer(req))) return this.fail(res, 401, 'Sign in again.')
      if (!net.allowOverlay) return this.fail(res, 403, 'Showing announcements from a phone is turned off in CueDeck → Phone and OBS.')
      let body: unknown
      try { body = await this.readBody(req) } catch { return this.fail(res, 400, 'Bad request.') }
      const q = parseQuickRequest(body)
      if (!q) return this.fail(res, 400, 'Type the announcement first.')
      try { this.deps.quick(q); return this.json(res, 200, { ok: true }) } catch (e) { return this.fail(res, 409, e instanceof Error ? e.message : 'Could not do that.') }
    }

    // ----- Output for OBS / vMix (and the app's own stream renderer)
    if (path === '/output' && method !== 'POST') {
      if (!this.keyOk(url)) return this.fail(res, 404, 'Not found.')
      const nonce = randomBytes(16).toString('base64')
      return this.html(res, nonce, outputPage(nonce))
    }
    if (path === '/stage' && method !== 'POST') {
      if (!this.keyOk(url)) return this.fail(res, 404, 'Not found.')
      const nonce = randomBytes(16).toString('base64')
      return this.html(res, nonce, stagePage(nonce))
    }
    if (path === '/api/stage/events' && method === 'GET') {
      if (!this.keyOk(url)) return this.fail(res, 404, 'Not found.')
      if (this.sse.size + this.stageSse.size >= MAX_SSE_CLIENTS) return this.fail(res, 503, 'Too many viewers.')
      res.writeHead(200, this.baseHeaders({ 'Content-Type': 'text/event-stream; charset=utf-8', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' }))
      res.write(`retry: 2000\ndata: ${JSON.stringify(this.deps.stage())}\n\n`)
      this.stageSse.add(res)
      req.on('close', () => this.stageSse.delete(res))
      return
    }
    if (path === '/api/output/events' && method === 'GET') {
      if (!this.keyOk(url)) return this.fail(res, 404, 'Not found.')
      if (this.sse.size + this.stageSse.size >= MAX_SSE_CLIENTS) return this.fail(res, 503, 'Too many viewers.')
      res.writeHead(200, this.baseHeaders({ 'Content-Type': 'text/event-stream; charset=utf-8', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' }))
      res.write(`retry: 2000\ndata: ${this.outputJson()}\n\n`)
      this.sse.add(res)
      req.on('close', () => this.sse.delete(res))
      return
    }
    const fm = /^\/fonts\/([a-z0-9-]{1,80}\.woff2)$/.exec(path)
    if (fm && method === 'GET') {
      if (!this.keyOk(url)) return this.fail(res, 404, 'Not found.')
      const p = this.deps.fontPath?.(fm[1])
      if (!p) return this.fail(res, 404, 'Not found.')
      res.writeHead(200, { 'Content-Type': 'font/woff2', 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' })
      return void createReadStream(p).on('error', () => res.destroy()).pipe(res)
    }
    const mm = /^\/media\/(\d{1,12})$/.exec(path)
    if (mm && method !== 'POST') {
      if (!this.keyOk(url)) return this.fail(res, 404, 'Not found.')
      const file = this.deps.media(Number(mm[1]))
      if (!file) return this.fail(res, 404, 'Not found.')
      let size: number
      try { size = statSync(file.path).size } catch { return this.fail(res, 404, 'Not found.') }
      const range = parseRange(req.headers.range, size)
      const common = { 'Content-Type': file.mime, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' }
      if (range === null) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); return void res.end() }
      if (range === 'none') {
        res.writeHead(200, { ...common, 'Content-Length': size })
        if (method === 'HEAD') return void res.end()
        return void createReadStream(file.path).on('error', () => res.destroy()).pipe(res)
      }
      res.writeHead(206, { ...common, 'Content-Range': `bytes ${range.start}-${range.end}/${size}`, 'Content-Length': range.end - range.start + 1 })
      if (method === 'HEAD') return void res.end()
      return void createReadStream(file.path, { start: range.start, end: range.end }).on('error', () => res.destroy()).pipe(res)
    }

    return this.fail(res, 404, 'Not found.')
  }
}
