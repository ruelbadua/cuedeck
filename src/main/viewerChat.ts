import { connect as tlsConnect } from 'node:tls'
import type { Duplex } from 'node:stream'
import { mergeMessages, parseTwitchLine, readYouTubeMessages, youtubeVideoId, type ChatPlatform, type ChatSourceStatus, type ViewerChatSettings, type ViewerChatState, type ViewerMessage } from '@shared/viewerChat'

export interface ViewerChatDeps {
  settings(): ViewerChatSettings
  youtubeKey(): string
  emit(s: ViewerChatState): void
  /** Opens Twitch's chat server (TLS). Tests give a local socket. */
  connectTwitch?(): Duplex
  fetch?: typeof fetch
  youtubeBase?: string
  log?(level: 'info' | 'warn', message: string): void
}

const YT = 'https://www.googleapis.com/youtube/v3'

/**
 * Reads the viewers' chat from YouTube and Twitch while it is switched on. Each source reconnects by itself (backing off up to a
 * minute) and reports its state in plain words; nothing is ever posted to either service.
 */
export class ViewerChat {
  private messages: ViewerMessage[] = []
  private status: Record<ChatPlatform, ChatSourceStatus> = { youtube: { platform: 'youtube', state: 'off', message: null }, twitch: { platform: 'twitch', state: 'off', message: null } }
  private twitch: { sock: Duplex; channel: string } | null = null
  private twitchRetry: ReturnType<typeof setTimeout> | null = null
  private twitchTries = 0
  private yt: { video: string; timer: ReturnType<typeof setTimeout> | null; stopped: boolean } | null = null
  private key = ''

  constructor(private d: ViewerChatDeps) {}

  state(): ViewerChatState { return { messages: this.messages, sources: [this.status.youtube, this.status.twitch] } }
  private push(): void { this.d.emit(this.state()) }
  private set(p: ChatPlatform, state: ChatSourceStatus['state'], message: string | null = null): void { this.status[p] = { platform: p, state, message }; this.push() }
  private add(m: ViewerMessage[]): void { const next = mergeMessages(this.messages, m); if (next !== this.messages) { this.messages = next; this.push() } }

  /** Starts, stops or changes the sources to match the settings (and the saved YouTube key). */
  apply(): void {
    const s = this.d.settings()
    const channel = s.on ? s.twitch.trim().toLowerCase() : ''
    if (this.twitch?.channel !== channel || (!channel && this.status.twitch.state !== 'off')) {
      this.stopTwitch()
      if (channel) { this.twitchTries = 0; this.startTwitch(channel) }
    }
    const video = s.on ? youtubeVideoId(s.youtube) ?? '' : ''
    const key = this.d.youtubeKey()
    if (this.yt?.video !== video || this.key !== key || (!video && this.status.youtube.state !== 'off')) {
      this.stopYouTube()
      this.key = key
      if (s.on && s.youtube.trim() && !video) this.set('youtube', 'error', 'That is not a YouTube address. Paste the address of the live stream.')
      else if (video && !key) this.set('youtube', 'error', 'Add a YouTube API key to read the YouTube chat.')
      else if (video) this.startYouTube(video)
    }
  }

  clear(): void { this.messages = []; this.push() }

  // ---------- Twitch: anonymous, read-only IRC over TLS ----------
  private startTwitch(channel: string): void {
    this.set('twitch', 'connecting')
    let sock: Duplex
    try { sock = this.d.connectTwitch ? this.d.connectTwitch() : tlsConnect({ host: 'irc.chat.twitch.tv', port: 6697, servername: 'irc.chat.twitch.tv' }) } catch (e) { this.twitchFailed(channel, (e as Error).message); return }
    this.twitch = { sock, channel }
    let buf = ''
    const nick = `justinfan${10000 + Math.floor(Math.random() * 80000)}` // Twitch's name for anonymous readers
    sock.write(`CAP REQ :twitch.tv/tags\r\nPASS SCHMOOPIIE\r\nNICK ${nick}\r\nJOIN #${channel}\r\n`)
    sock.on('data', (chunk: Buffer) => {
      buf += chunk.toString('utf8')
      const lines = buf.split('\r\n'); buf = lines.pop() ?? ''
      const got: ViewerMessage[] = []
      for (const line of lines) {
        if (/ 366 /.test(line) || / JOIN #/.test(line)) { if (this.status.twitch.state !== 'live') { this.twitchTries = 0; this.set('twitch', 'live') } }
        if (/:Login unsuccessful|NOTICE \* :Improperly formatted/.test(line)) this.set('twitch', 'error', 'Twitch refused the connection.')
        const r = parseTwitchLine(line)
        if (r && 'ping' in r) sock.write(`PONG ${r.ping}\r\n`)
        else if (r) got.push(r)
      }
      this.add(got)
    })
    sock.on('error', (e: Error) => { this.d.log?.('warn', `Twitch chat: ${e.message}`) })
    sock.on('close', () => { if (this.twitch?.sock === sock) { this.twitch = null; this.twitchFailed(channel, 'The connection to Twitch closed.') } })
  }
  private twitchFailed(channel: string, why: string): void {
    const wait = Math.min(60_000, 2000 * 2 ** this.twitchTries++)
    this.set('twitch', 'error', `${why} Trying again in ${Math.round(wait / 1000)} s.`)
    this.twitchRetry = setTimeout(() => { this.twitchRetry = null; if (this.d.settings().on && this.d.settings().twitch.trim().toLowerCase() === channel) this.startTwitch(channel) }, wait)
    this.twitchRetry.unref?.()
  }
  private stopTwitch(): void {
    if (this.twitchRetry) { clearTimeout(this.twitchRetry); this.twitchRetry = null }
    const t = this.twitch
    this.twitch = null
    if (t) { t.sock.removeAllListeners('close'); t.sock.destroy() }
    if (this.status.twitch.state !== 'off') this.set('twitch', 'off')
  }

  // ---------- YouTube: the Data API, polled as often as YouTube asks ----------
  private startYouTube(video: string): void {
    const run = { video, timer: null as ReturnType<typeof setTimeout> | null, stopped: false }
    this.yt = run
    this.set('youtube', 'connecting')
    const f = this.d.fetch ?? fetch
    const base = this.d.youtubeBase ?? YT
    const key = encodeURIComponent(this.key)
    const later = (ms: number, fn: () => void) => { if (!run.stopped) { run.timer = setTimeout(fn, ms); run.timer.unref?.() } }
    const fail = (why: string, retryMs = 60_000) => { if (run.stopped) return; this.set('youtube', 'error', why); later(retryMs, () => void find()) }
    const errorOf = async (r: Response): Promise<string> => {
      let reason = ''
      try { reason = ((await r.json()) as { error?: { errors?: { reason?: string }[] } }).error?.errors?.[0]?.reason ?? '' } catch { /* not JSON */ }
      if (/keyInvalid|API key not valid/i.test(reason) || r.status === 400) return 'YouTube did not accept the API key.'
      if (/quotaExceeded|rateLimitExceeded/i.test(reason)) return 'The YouTube API key has used up today’s allowance. The chat comes back tomorrow, or use another key.'
      if (r.status === 403) return 'YouTube refused: the key may not have the YouTube Data API turned on.'
      return `YouTube answered ${r.status}.`
    }
    const find = async (): Promise<void> => {
      try {
        const r = await f(`${base}/videos?part=liveStreamingDetails&id=${video}&key=${key}`)
        if (run.stopped) return
        if (!r.ok) { fail(await errorOf(r)); return }
        const j = (await r.json()) as { items?: { liveStreamingDetails?: { activeLiveChatId?: string } }[] }
        const chatId = j.items?.[0]?.liveStreamingDetails?.activeLiveChatId
        if (!j.items?.length) { fail('That YouTube video was not found.'); return }
        if (!chatId) { fail('That stream is not live yet (or its chat is off). Checking again every minute.'); return }
        void poll(chatId, null)
      } catch (e) { fail(`Could not reach YouTube: ${(e as Error).message}`) }
    }
    const poll = async (chatId: string, page: string | null): Promise<void> => {
      try {
        const r = await f(`${base}/liveChat/messages?liveChatId=${encodeURIComponent(chatId)}&part=snippet,authorDetails&maxResults=200${page ? `&pageToken=${encodeURIComponent(page)}` : ''}&key=${key}`)
        if (run.stopped) return
        if (!r.ok) { fail(await errorOf(r)); return }
        const out = readYouTubeMessages(await r.json())
        if (this.status.youtube.state !== 'live') this.set('youtube', 'live')
        this.add(out.messages)
        if (out.ended) { this.set('youtube', 'error', 'The YouTube stream has ended.'); return }
        later(out.waitMs, () => void poll(chatId, out.nextPageToken))
      } catch (e) { fail(`Could not reach YouTube: ${(e as Error).message}`, 15_000) }
    }
    void find()
  }
  private stopYouTube(): void {
    if (this.yt) { this.yt.stopped = true; if (this.yt.timer) clearTimeout(this.yt.timer) }
    this.yt = null
    if (this.status.youtube.state !== 'off') this.set('youtube', 'off')
  }

  dispose(): void { this.stopTwitch(); this.stopYouTube() }
}
