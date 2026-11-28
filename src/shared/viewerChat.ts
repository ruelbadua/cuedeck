/**
 * The online congregation's chat, read from YouTube Live and Twitch so the operator can see questions and prayer requests and put
 * one on screen. Reading only: nothing is ever posted. Pure helpers; the connections live in the main process.
 */
export interface ViewerChatSettings {
  on: boolean
  youtube: string // the live stream's address (or video id); needs a YouTube API key
  twitch: string // the channel name; read anonymously, no key needed
}
export const DEFAULT_VIEWER_CHAT: ViewerChatSettings = { on: false, youtube: '', twitch: '' }
export function isViewerChatSettings(x: unknown): x is ViewerChatSettings {
  if (typeof x !== 'object' || x === null) return false
  const s = x as Record<string, unknown>
  return typeof s.on === 'boolean' && typeof s.youtube === 'string' && s.youtube.length <= 300 && !/[\u0000-\u001f\s"'<>]/.test(s.youtube) &&
    typeof s.twitch === 'string' && (s.twitch === '' || isTwitchChannel(s.twitch))
}
export const isTwitchChannel = (s: string): boolean => /^[a-z0-9_]{3,25}$/i.test(s)

export type ChatPlatform = 'youtube' | 'twitch'
export interface ViewerMessage { id: string; platform: ChatPlatform; author: string; text: string; at: number; color?: string }
export interface ChatSourceStatus { platform: ChatPlatform; state: 'off' | 'connecting' | 'live' | 'error'; message: string | null }
export interface ViewerChatState { messages: ViewerMessage[]; sources: ChatSourceStatus[] }
export const MAX_VIEWER_MESSAGES = 200

const clip = (s: string, n: number) => s.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n)

/** The video id from a YouTube address (watch?v=, youtu.be/, /live/, /shorts/) or a bare id; null if there is none. */
export function youtubeVideoId(input: string): string | null {
  const t = input.trim()
  if (/^[A-Za-z0-9_-]{11}$/.test(t)) return t
  try {
    const u = new URL(t)
    if (!/(^|\.)youtube\.com$|(^|\.)youtu\.be$/.test(u.hostname)) return null
    const v = u.searchParams.get('v') ?? (u.hostname.endsWith('youtu.be') ? u.pathname.slice(1) : /\/(live|shorts|embed)\/([^/?#]+)/.exec(u.pathname)?.[2] ?? '')
    return /^[A-Za-z0-9_-]{11}$/.test(v) ? v : null
  } catch { return null }
}

/** IRCv3 tag values escape spaces, semicolons and backslashes. */
const unescapeTag = (v: string) => v.replace(/\\(.)/g, (_m, c: string) => (c === 's' ? ' ' : c === ':' ? ';' : c === '\\' ? '\\' : c === 'n' ? '\n' : c === 'r' ? '' : c))

/** One line from Twitch's chat server: a chat message, a PING to answer, or something to ignore. */
export function parseTwitchLine(line: string, now = Date.now()): ViewerMessage | { ping: string } | null {
  if (line.startsWith('PING')) return { ping: line.slice(5) || ':tmi.twitch.tv' }
  const m = /^(?:@(\S+) )?:(\w+)!\S+ PRIVMSG #\w+ :(.*)$/.exec(line)
  if (!m) return null
  const tags: Record<string, string> = {}
  for (const kv of (m[1] ?? '').split(';')) { const i = kv.indexOf('='); if (i > 0) tags[kv.slice(0, i)] = unescapeTag(kv.slice(i + 1)) }
  let text = m[3]
  const action = /^\u0001ACTION (.*)\u0001$/.exec(text)
  if (action) text = action[1]
  const color = /^#[0-9a-f]{6}$/i.test(tags.color ?? '') ? tags.color : undefined
  return {
    id: `tw-${tags.id || `${now}-${Math.random().toString(36).slice(2, 8)}`}`, platform: 'twitch', author: clip(tags['display-name'] || m[2], 40),
    text: clip(text, 500), at: Number(tags['tmi-sent-ts']) || now, ...(color ? { color } : {})
  }
}

/** YouTube's liveChatMessages.list answer: the text messages, the next page token and how long to wait before asking again. */
export function readYouTubeMessages(json: unknown, now = Date.now()): { messages: ViewerMessage[]; nextPageToken: string | null; waitMs: number; ended: boolean } {
  const o = (json ?? {}) as { items?: unknown[]; nextPageToken?: unknown; pollingIntervalMillis?: unknown; offlineAt?: unknown }
  const messages: ViewerMessage[] = []
  for (const it of Array.isArray(o.items) ? o.items : []) {
    const i = it as { id?: string; snippet?: { type?: string; displayMessage?: string; publishedAt?: string }; authorDetails?: { displayName?: string } }
    const text = i.snippet?.displayMessage
    if (typeof text !== 'string' || !text.trim() || typeof i.id !== 'string') continue
    const at = Date.parse(i.snippet?.publishedAt ?? '')
    messages.push({ id: `yt-${i.id}`, platform: 'youtube', author: clip(i.authorDetails?.displayName ?? 'Viewer', 40), text: clip(text, 500), at: Number.isFinite(at) ? at : now })
  }
  const wait = typeof o.pollingIntervalMillis === 'number' ? o.pollingIntervalMillis : 8000
  return { messages, nextPageToken: typeof o.nextPageToken === 'string' ? o.nextPageToken : null, waitMs: Math.max(8000, Math.min(60000, wait)), ended: typeof o.offlineAt === 'string' }
}

/** Adds new messages (no duplicates), keeps the newest MAX_VIEWER_MESSAGES, oldest first. */
export function mergeMessages(have: readonly ViewerMessage[], add: readonly ViewerMessage[]): ViewerMessage[] {
  const seen = new Set(have.map((m) => m.id))
  const fresh = add.filter((m) => !seen.has(m.id))
  if (!fresh.length) return have as ViewerMessage[]
  const all = [...have, ...fresh].sort((a, b) => a.at - b.at)
  return all.slice(-MAX_VIEWER_MESSAGES)
}
