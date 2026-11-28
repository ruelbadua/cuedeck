import { ChatLog, RateLimiter, type ChatMessage } from '@shared/chat'

export interface ChatSnapshot { messages: ChatMessage[]; unread: number }
export type PhoneChatResult = { ok: true; message: ChatMessage } | { ok: false; error: string }

/**
 * The chat between phones and the operator. Phones post through the web server; the operator reads and replies in the app.
 * Nothing is saved: closing CueDeck clears the conversation, which is what you want between services.
 */
export class ChatService {
  private log: ChatLog
  private limiter: RateLimiter

  constructor(private emit: (s: ChatSnapshot) => void, log = new ChatLog(), limiter = new RateLimiter()) {
    this.log = log
    this.limiter = limiter
  }

  snapshot(): ChatSnapshot { return { messages: this.log.all(), unread: this.log.unread } }
  private changed(): void { this.emit(this.snapshot()) }

  /** What a phone fetches: everything after `since`, plus the newest id so it knows where it is up to. */
  list(since: number): { messages: ChatMessage[]; lastId: number; epoch: number } { return { messages: this.log.since(since), lastId: this.log.lastId, epoch: this.log.epoch } }

  fromPhone(client: string, name: unknown, text: unknown): PhoneChatResult {
    if (!this.limiter.allow(client)) return { ok: false, error: 'You are sending too fast. Wait a few seconds.' }
    const m = this.log.add('phone', name, text)
    if (!m) return { ok: false, error: 'Type a message first.' }
    this.changed()
    return { ok: true, message: m }
  }

  fromOperator(text: unknown): ChatMessage {
    const m = this.log.add('operator', 'Operator', text)
    if (!m) throw new Error('Type a message first.')
    this.log.markRead() // replying means the operator has read everything so far
    this.changed()
    return m
  }

  markRead(): void { this.log.markRead(); this.changed() }
  clear(): void { this.log.clear(); this.changed() }
}
