import { DEFAULT_MESSAGE } from './overlays'
import type { MessageDef } from './types'

// ---------- Chat between phones and the operator ----------

export interface ChatMessage {
  id: number // increases by one for every message; a phone asks for "everything after id N"
  from: 'phone' | 'operator'
  name: string
  text: string
  at: number // ms since epoch
}

export const MAX_CHAT_TEXT = 300
export const MAX_CHAT_NAME = 24
export const MAX_CHAT_LOG = 200
const DEFAULT_PHONE_NAME = 'Phone'

/** Removes control characters, collapses whitespace and cuts to length. Returns '' when nothing readable is left. */
export function cleanText(v: unknown, max: number): string {
  if (typeof v !== 'string') return ''
  // eslint-disable-next-line no-control-regex
  return v.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
}

export const cleanChatName = (v: unknown): string => cleanText(v, MAX_CHAT_NAME) || DEFAULT_PHONE_NAME

/** The chat history. It lives in memory only: it is gone when the app closes, and it keeps the newest MAX_CHAT_LOG messages. */
export class ChatLog {
  private messages: ChatMessage[] = []
  private nextId = 1
  private lastRead = 0
  /** Changes whenever the chat is cleared or the app restarts, so a phone knows to throw away what it is showing. */
  epoch: number

  constructor(private now: () => number = Date.now) { this.epoch = now() }

  /** Adds a message. Returns null when the text is empty after cleaning. */
  add(from: ChatMessage['from'], name: unknown, text: unknown): ChatMessage | null {
    const t = cleanText(text, MAX_CHAT_TEXT)
    if (!t) return null
    const m: ChatMessage = { id: this.nextId++, from, name: from === 'operator' ? 'Operator' : cleanChatName(name), text: t, at: this.now() }
    this.messages.push(m)
    if (this.messages.length > MAX_CHAT_LOG) this.messages.splice(0, this.messages.length - MAX_CHAT_LOG)
    return m
  }

  /** Messages with an id greater than `since` (0 = everything still kept). */
  since(since: number): ChatMessage[] { return this.messages.filter((m) => m.id > since) }
  all(): ChatMessage[] { return [...this.messages] }
  get lastId(): number { return this.nextId - 1 }

  /** Phone messages the operator has not seen yet. */
  get unread(): number { return this.messages.filter((m) => m.from === 'phone' && m.id > this.lastRead).length }
  markRead(): void { this.lastRead = this.lastId }
  clear(): void { this.messages = []; this.lastRead = this.lastId; this.epoch++ }
}

/** Allows a few quick messages, then makes the sender wait. Keeps a stuck button or a mischievous phone from flooding the operator. */
export class RateLimiter {
  private hits = new Map<string, number[]>()
  constructor(private max = 6, private windowMs = 10_000, private now: () => number = Date.now) {}

  allow(key: string): boolean {
    const t = this.now()
    const recent = (this.hits.get(key) ?? []).filter((x) => t - x < this.windowMs)
    if (recent.length >= this.max) { this.hits.set(key, recent); return false }
    recent.push(t)
    this.hits.set(key, recent)
    if (this.hits.size > 200) this.hits.clear() // bounded memory
    return true
  }
}

// ---------- Quick Overlay: a short announcement over the screen ----------

export type QuickTarget = 'audience' | 'stage' | 'both'
export type QuickPosition = MessageDef['position']
export const QUICK_TARGETS: readonly QuickTarget[] = ['audience', 'stage', 'both']
export const QUICK_POSITIONS: readonly QuickPosition[] = ['lower', 'top', 'center']
export const QUICK_DURATIONS = [5, 10, 20, 30, 60] as const
export const DEFAULT_QUICK_SECONDS = 20
export const MAX_QUICK_TEXT = 200

export interface QuickRequest { text: string; target: QuickTarget; seconds: number; position: QuickPosition }

/** Reads a quick-overlay request from untrusted input (a phone). Returns null if there is nothing to show. */
export function parseQuickRequest(x: unknown): QuickRequest | null {
  if (typeof x !== 'object' || x === null) return null
  const o = x as Record<string, unknown>
  const text = cleanText(o.text, MAX_QUICK_TEXT)
  if (!text) return null
  const target = QUICK_TARGETS.includes(o.target as QuickTarget) ? (o.target as QuickTarget) : 'audience'
  const position = QUICK_POSITIONS.includes(o.position as QuickPosition) ? (o.position as QuickPosition) : 'lower'
  const s = Number(o.seconds)
  const seconds = Number.isFinite(s) ? Math.min(120, Math.max(3, Math.round(s))) : DEFAULT_QUICK_SECONDS
  return { text, target, seconds, position }
}

let seq = 0
/** A message that shows now and hides itself. Each one gets its own id, so two announcements can be on screen together. */
export function quickMessage(r: QuickRequest, now: number): MessageDef {
  seq = (seq + 1) % 1_000_000
  return {
    id: `quick-${now.toString(36)}-${seq}`, name: 'Quick overlay', text: r.text, ...DEFAULT_MESSAGE,
    target: r.target, position: r.position, autoHideSec: r.seconds
  }
}
