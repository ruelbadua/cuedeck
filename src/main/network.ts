import type { FontFile } from '@shared/fonts'
import type { PtzCommand } from '@shared/ptz'
import { randomBytes, randomInt } from 'node:crypto'
import { allTimers, hiddenFromAudience } from '@shared/overlays'
import { browserMediaOf, buildBrowserOutput, mediaSignature, type BrowserOutput } from '@shared/browserOutput'
import { buildRemoteState, type NetworkInfo, type OutlineSlide, type RemoteCommand, type RemoteOutline, type RemoteState } from '@shared/remote'
import { buildStagePayload, type StagePayload } from '@shared/stagePayload'
import { layoutById } from '@shared/stage'
import type { MacroAction } from '@shared/macros'
import type { AudioBinState, AudioRequest } from '@shared/audioBin'
import type { CameraLayout, CameraTarget } from '@shared/camera'
import type { RecordStatus } from '@shared/record'
import type { StreamStatus } from '@shared/stream'
import { stepZoom } from '@shared/liveReducer'
import type { LiveCommand, LiveState, MediaState, OverlayCommand, OverlayState, Settings, StageFeed } from '@shared/types'
import type { MacroRunner } from './macroRunner'
import { quickMessage, type QuickRequest } from '@shared/chat'
import type { ChatService } from './chatService'
import { RemoteAuth } from './remoteAuth'
import { WebServer, type MediaFile, type WebServerStatus } from './webServer'

/** IPv4 addresses that other devices on the same network can reach. */
export function lanAddresses(ifaces: Record<string, { address: string; family: string | number; internal: boolean }[] | undefined>): string[] {
  const out: string[] = []
  for (const list of Object.values(ifaces)) {
    for (const i of list ?? []) {
      if ((i.family === 'IPv4' || i.family === 4) && !i.internal && !i.address.startsWith('169.254.')) out.push(i.address)
    }
  }
  return [...new Set(out)]
}

export interface NetworkDeps {
  settings: { get<K extends keyof Settings>(key: K): Settings[K]; set(key: string, value: unknown): unknown }
  live: { get(): LiveState; output(): LiveState; dispatch(c: LiveCommand): unknown }
  overlay: { get(): OverlayState; dispatch(c: OverlayCommand): unknown }
  chat: ChatService
  media: { get(): MediaState }
  setCameraLayout(target: CameraTarget, layout: CameraLayout): void
  setCameraSource?(id: string): void
  ptz?(cmd: PtzCommand): Promise<void>
  audio: { get(): AudioBinState; request(r: AudioRequest): unknown }
  stream: { get(): StreamStatus; start(): Promise<void> | void; stop(): void }
  record: { get(): RecordStatus; start(): Promise<void> | void; stop(): void }
  macros: MacroRunner
  feed(): StageFeed
  mediaFile(id: number): MediaFile | null
  fonts?(): FontFile[]
  fontPath?(file: string): string | null
  /** Asks the operator window to move to the next or previous slide (it owns the playlist position). */
  relay(cmd: { type: 'next' | 'previous' } | { type: 'goto'; slideId: string } | { type: 'sermon'; op: 'next' | 'previous' }): void
  interfaces(): Parameters<typeof lanAddresses>[0]
  log?: (level: 'info' | 'warn' | 'error', message: string, e?: unknown) => void
}

/** Owns the built-in web server: starts it when a feature needs it, builds what it serves, and runs what phones ask for. */
export class NetworkManager {
  readonly auth = new RemoteAuth()
  private server: WebServer
  private needs = new Set<string>() // what needs the output page on this computer: 'stream', 'record'
  private last: WebServerStatus = { running: false, host: '127.0.0.1', port: 0, error: null }
  private applying: Promise<void> = Promise.resolve()

  constructor(private d: NetworkDeps) {
    this.server = new WebServer({
      network: () => d.settings.get('network'),
      outputKey: () => d.settings.get('outputKey'),
      outputAllowed: () => d.settings.get('network').outputEnabled || this.needs.size > 0,
      churchName: () => d.settings.get('churchName'),
      remoteDesign: () => d.settings.get('remoteDesign'),
      state: () => this.remoteState(),
      output: () => this.output(),
      stage: () => this.stage(),
      outline: () => this.outline(),
      execute: (c) => this.execute(c),
      chatList: (since) => d.chat.list(since),
      chatPost: (client, name, text) => d.chat.fromPhone(client, name, text),
      quick: (q) => this.quick(q),
      media: (id) => d.mediaFile(id),
      fontPath: (f) => d.fontPath?.(f) ?? null,
      auth: this.auth
    })
  }

  /** Overlays as the audience may see them: hidden while the operator is rehearsing. */
  private audienceOverlay(): OverlayState { return this.d.live.get().rehearsal ? hiddenFromAudience(this.d.overlay.get()) : this.d.overlay.get() }

  output(): BrowserOutput {
    const s = this.d.settings
    return buildBrowserOutput(this.d.live.output(), this.audienceOverlay(), {
      transitionType: s.get('transitionType'), transitionMs: s.get('transitionMs'), width: s.get('outputWidth'), height: s.get('outputHeight'),
      media: this.d.media.get(), camera: s.get('camera'), creditScale: s.get('ccli')?.creditScale, altStyle: s.get('secondLanguage') ?? null, layout: s.get('audienceLayout') ?? null,
      props: s.get('props'), timers: allTimers({ countdown: s.get('countdown'), timers: s.get('timers') }), now: Date.now(), fonts: this.d.fonts?.() ?? []
    })
  }

  remoteState(): RemoteState {
    const s = this.d.settings
    return buildRemoteState({
      feed: this.d.feed(), macros: s.get('macros'), timers: allTimers({ countdown: s.get('countdown'), timers: s.get('timers') }), messages: s.get('messages'), props: s.get('props'),
      overlay: this.d.overlay.get(), audio: this.d.audio.get(), stream: this.d.stream.get(), record: this.d.record.get(), camera: s.get('camera'), allowStream: s.get('network').allowStream, allowOverlay: s.get('network').allowOverlay === true, zoom: this.d.live.get().zoom,
      liveSlideId: this.d.live.get().current?.id ?? null, outlineRev: this.outlineRev
    })
  }

  private outlineSlides: OutlineSlide[] = []
  private outlineRev = 0
  outline(): RemoteOutline { return { rev: this.outlineRev, slides: this.outlineSlides } }
  /** The operator window publishes the slide list the live slide came from; phones pick from it. */
  setOutline(slides: OutlineSlide[]): void {
    if (JSON.stringify(slides) === JSON.stringify(this.outlineSlides)) return
    this.outlineSlides = slides
    this.outlineRev++
  }

  stage(): StagePayload {
    const s = this.d.settings
    return buildStagePayload(this.d.feed(), layoutById(s.get('stageLayouts'), s.get('stageLayoutId')), this.audienceOverlay(), allTimers({ countdown: s.get('countdown'), timers: s.get('timers') }), Date.now())
  }

  pushOutput(): void { this.server.pushOutput(); this.server.pushStage() }

  private lastMedia = ''
  /** Called on every media report (several a second). Browser sources are only told when the video itself changes. */
  onMedia(state: MediaState): void {
    const sig = mediaSignature(browserMediaOf(state))
    if (sig === this.lastMedia) return
    this.lastMedia = sig
    this.pushOutput()
  }

  /** Creates the output key and PIN the first time they are needed. */
  ensureSecrets(): void {
    if (this.d.settings.get('outputKey') === '') this.d.settings.set('outputKey', randomBytes(16).toString('hex'))
    const n = this.d.settings.get('network')
    if (n.pin === '') this.d.settings.set('network', { ...n, pin: String(randomInt(100000, 1000000)) })
  }

  /** A new key makes every old browser-source address stop working. */
  regenerateOutputKey(): void { this.d.settings.set('outputKey', randomBytes(16).toString('hex')); this.pushOutput() }
  regeneratePin(): void { const n = this.d.settings.get('network'); this.d.settings.set('network', { ...n, pin: String(randomInt(100000, 1000000)) }); this.auth.revokeAll() }

  /** The stream and the recorder draw the output page, even when browser sources are off. */
  needOutput(reason: 'stream' | 'record', on: boolean): Promise<void> {
    if (on) this.needs.add(reason); else this.needs.delete(reason)
    return this.apply()
  }
  setStreaming(on: boolean): Promise<void> { return this.needOutput('stream', on) }

  /** Starts, restarts or stops the web server to match the settings. Safe to call at any time; calls run one after another. */
  apply(): Promise<void> {
    this.applying = this.applying.then(() => this.applyNow()).catch((e) => this.d.log?.('error', 'Web server change failed', e))
    return this.applying
  }

  private async applyNow(): Promise<void> {
    const n = this.d.settings.get('network')
    const lan = n.remoteEnabled || n.outputEnabled
    const needed = lan || this.needs.size > 0
    if (needed) this.ensureSecrets() // the stream renderer needs the output key too, even when nothing is exposed to the network
    if (!n.remoteEnabled) this.auth.revokeAll()
    if (!needed) { await this.server.stop(); this.last = { ...this.server.status }; return }
    const host = lan ? '0.0.0.0' : '127.0.0.1'
    const cur = this.server.status
    if (cur.running && cur.host === host && cur.port === n.port) return
    this.last = await this.server.start(host, n.port)
    this.d.log?.(this.last.running ? 'info' : 'warn', this.last.running ? `Web server listening on ${host}:${this.last.port}` : (this.last.error ?? 'Web server did not start'))
  }

  /** Where the stream renderer loads the output page from. */
  internalOutputUrl(): string {
    return `http://127.0.0.1:${this.server.status.port}/output?key=${this.d.settings.get('outputKey')}`
  }
  get serverRunning(): boolean { return this.server.status.running }

  info(): NetworkInfo {
    const n = this.d.settings.get('network')
    const key = this.d.settings.get('outputKey')
    const addresses = lanAddresses(this.d.interfaces())
    const st = this.server.status
    const lan = st.running && st.host === '0.0.0.0'
    const urls = (path: string): string[] => (lan ? addresses : []).map((a) => `http://${a}:${st.port}${path}`)
    return {
      running: st.running, error: this.last.error, port: st.running ? st.port : n.port, addresses,
      remoteUrls: n.remoteEnabled ? urls('/') : [],
      outputUrls: n.outputEnabled && key ? urls(`/output?key=${key}`) : [],
      lyricsUrls: n.outputEnabled && key ? urls(`/output?mode=lyrics&plate=1&key=${key}`) : [],
      stageUrls: n.outputEnabled && key ? urls(`/stage?key=${key}`) : [],
      clients: this.server.clients, sessions: this.auth.activeSessions
    }
  }

  /** A short announcement from a phone. While the operator rehearses, the audience screen ignores it like any other message. */
  quick(q: QuickRequest): void {
    if (this.d.settings.get('network').allowOverlay !== true) throw new Error('Announcements from a phone are turned off.')
    this.d.overlay.dispatch({ type: 'showMessage', message: quickMessage(q, Date.now()) })
  }

  async execute(cmd: RemoteCommand): Promise<void> {
    const run = (a: MacroAction): void => {
      const r = this.d.macros.runActions([a])
      if (r.warnings.length > 0) throw new Error(r.warnings[0])
    }
    switch (cmd.type) {
      case 'next': case 'previous': return this.d.relay({ type: cmd.type })
      case 'camera': return this.d.setCameraLayout(cmd.target, cmd.layout)
      case 'cameraSource': return this.d.setCameraSource?.(cmd.id)
      case 'ptz': return this.d.ptz?.(cmd.cmd)
      case 'goto': return this.d.relay({ type: 'goto', slideId: cmd.slideId })
      case 'sermon': return this.d.relay({ type: 'sermon', op: cmd.op })
      case 'zoom': {
        const live = this.d.live.get()
        if (!live.current && !live.frozen) throw new Error('Nothing is live to zoom into.')
        const z = stepZoom(live.zoom, cmd.step)
        this.d.live.dispatch({ type: 'zoom', scale: z.scale, x: z.x, y: z.y })
        return
      }
      case 'black': case 'freeze': return run({ type: cmd.type, state: cmd.state })
      case 'clear': return run({ type: 'clear', what: cmd.what })
      case 'macro': { const r = this.d.macros.run(cmd.id); if (r.warnings.length > 0) throw new Error(r.warnings[0]); return }
      case 'timer': return run({ type: 'timer', op: cmd.op, timerId: cmd.id })
      case 'message': return run({ type: 'message', op: cmd.op, messageId: cmd.id })
      case 'prop': return run({ type: 'prop', op: cmd.op, propId: cmd.id })
      case 'hideOverlays': return run({ type: 'hideOverlays' })
      case 'audio': this.d.audio.request(cmd.request); return
      case 'stream': if (cmd.op === 'start') await this.d.stream.start(); else this.d.stream.stop(); return
      case 'record': if (cmd.op === 'start') await this.d.record.start(); else this.d.record.stop(); return
    }
  }

  async dispose(): Promise<void> { await this.server.stop() }
}
