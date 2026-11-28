import { describe, expect, it } from 'vitest'
import { ChatLog, MAX_CHAT_LOG, MAX_CHAT_TEXT, RateLimiter, cleanText, parseQuickRequest, quickMessage } from '../src/shared/chat'
import { ChatService } from '../src/main/chatService'
import { DEFAULT_NETWORK, isNetworkSettings } from '../src/shared/remote'

describe('cleanText', () => {
  it('removes control and direction-override characters and collapses whitespace', () => {
    expect(cleanText('  a\u0000b \n\t c\u202e ', 50)).toBe('a b c')
    expect(cleanText(42, 10)).toBe('')
    expect(cleanText('x'.repeat(500), 10)).toHaveLength(10)
  })
})

describe('ChatLog', () => {
  it('numbers messages, counts unread phone messages, and clears', () => {
    const log = new ChatLog(() => 1000)
    expect(log.add('phone', 'Sam', 'hello')).toMatchObject({ id: 1, name: 'Sam', from: 'phone' })
    expect(log.add('phone', '', 'again')?.name).toBe('Phone')
    expect(log.add('operator', 'whatever', 'ok')?.name).toBe('Operator')
    expect(log.unread).toBe(2)
    log.markRead()
    expect(log.unread).toBe(0)
    expect(log.since(1).map((m) => m.id)).toEqual([2, 3])
    const before = log.epoch
    log.clear()
    expect(log.all()).toEqual([])
    expect(log.epoch).toBe(before + 1)
    expect(log.add('phone', 'Sam', 'next')?.id).toBe(4) // ids never repeat
  })
  it('ignores empty text, cuts long text and keeps only the newest messages', () => {
    const log = new ChatLog()
    expect(log.add('phone', 'a', '  \n ')).toBeNull()
    expect(log.add('phone', 'a', 'x'.repeat(1000))?.text).toHaveLength(MAX_CHAT_TEXT)
    for (let i = 0; i < MAX_CHAT_LOG + 20; i++) log.add('phone', 'a', `m${i}`)
    expect(log.all()).toHaveLength(MAX_CHAT_LOG)
    expect(log.all().at(-1)?.text).toBe(`m${MAX_CHAT_LOG + 19}`)
  })
})

describe('RateLimiter', () => {
  it('allows a few messages in the window, then waits, per sender', () => {
    let t = 0
    const r = new RateLimiter(3, 1000, () => t)
    expect([r.allow('a'), r.allow('a'), r.allow('a'), r.allow('a')]).toEqual([true, true, true, false])
    expect(r.allow('b')).toBe(true)
    t = 1500
    expect(r.allow('a')).toBe(true)
  })
})

describe('ChatService', () => {
  it('tells the operator window about every change and marks read on reply', () => {
    const seen: { unread: number; n: number }[] = []
    const chat = new ChatService((s) => seen.push({ unread: s.unread, n: s.messages.length }))
    expect(chat.fromPhone('1.1.1.1', 'Sam', 'hello').ok).toBe(true)
    expect(chat.fromPhone('1.1.1.1', 'Sam', '  ').ok).toBe(false)
    chat.fromOperator('on it')
    expect(seen).toEqual([{ unread: 1, n: 1 }, { unread: 0, n: 2 }])
    expect(() => chat.fromOperator('   ')).toThrow()
  })
  it('limits one device without affecting another', () => {
    const chat = new ChatService(() => {}, undefined, new RateLimiter(2, 10_000))
    expect(chat.fromPhone('a', 'x', '1').ok && chat.fromPhone('a', 'x', '2').ok).toBe(true)
    expect(chat.fromPhone('a', 'x', '3').ok).toBe(false)
    expect(chat.fromPhone('b', 'x', '1').ok).toBe(true)
  })
})

describe('quick overlay', () => {
  it('reads a request safely, with sensible defaults and limits', () => {
    expect(parseQuickRequest({ text: '  Hi  ' })).toEqual({ text: 'Hi', target: 'audience', seconds: 20, position: 'lower' })
    expect(parseQuickRequest({ text: 'Hi', target: 'nope', position: 'nope', seconds: 1 })).toMatchObject({ target: 'audience', position: 'lower', seconds: 3 })
    expect(parseQuickRequest({ text: 'Hi', target: 'both', seconds: 9999 })).toMatchObject({ target: 'both', seconds: 120 })
    expect(parseQuickRequest({ text: '   ' })).toBeNull()
    expect(parseQuickRequest(null)).toBeNull()
  })
  it('builds a self-hiding message with its own id each time', () => {
    const r = parseQuickRequest({ text: 'Room 3', target: 'stage', seconds: 10, position: 'top' })!
    const a = quickMessage(r, 5), b = quickMessage(r, 5)
    expect(a).toMatchObject({ text: 'Room 3', target: 'stage', position: 'top', autoHideSec: 10 })
    expect(a.id).not.toBe(b.id)
    expect(a.id.startsWith('quick-')).toBe(true)
  })
})

describe('network settings', () => {
  it('still accepts settings saved before announcements existed, and refuses a wrong type', () => {
    const { allowOverlay: _omit, ...old } = DEFAULT_NETWORK
    expect(isNetworkSettings(old)).toBe(true)
    expect(isNetworkSettings({ ...DEFAULT_NETWORK, allowOverlay: 'yes' })).toBe(false)
    expect(DEFAULT_NETWORK.allowOverlay).toBe(false)
  })
})
