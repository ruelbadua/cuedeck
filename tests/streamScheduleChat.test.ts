import { describe, expect, it } from 'vitest'
import { createServer, connect, type AddressInfo } from 'node:net'
import { describeSchedule, isStreamSchedules, nextStart, scheduleActions, type StreamSchedule } from '../src/shared/streamSchedule'
import { isViewerChatSettings, mergeMessages, parseTwitchLine, readYouTubeMessages, youtubeVideoId, type ViewerChatState } from '../src/shared/viewerChat'
import { ViewerChat } from '../src/main/viewerChat'

// Sunday 2026-11-29 09:50 local time
const sunday = new Date(2026, 10, 29, 9, 50).getTime()
const weekly: StreamSchedule = { id: 'sun', name: 'Sunday service', enabled: true, days: [0], date: '', start: '09:55', stopAfterMin: 90 }
const min = 60_000

describe('scheduled streams', () => {
  it('finds the next start, this week or later, and one-off dates', () => {
    expect(nextStart([weekly], sunday)!.at).toBe(new Date(2026, 10, 29, 9, 55).getTime())
    expect(nextStart([weekly], sunday + 10 * min)!.at).toBe(new Date(2026, 11, 6, 9, 55).getTime()) // next Sunday
    const once = { ...weekly, id: 'easter', days: [], date: '2027-03-28', start: '07:00' }
    expect(nextStart([once], sunday)!.at).toBe(new Date(2027, 2, 28, 7, 0).getTime())
    expect(nextStart([{ ...weekly, enabled: false }], sunday)).toBeNull()
  })
  it('starts when the time comes (or a few minutes late after sleep), only once, and stops after the length', () => {
    const at = new Date(2026, 10, 29, 9, 55).getTime()
    expect(scheduleActions([weekly], sunday, sunday + 4 * min, null).start).toBeNull()
    const go = scheduleActions([weekly], sunday + 4 * min, sunday + 5 * min + 5000, null)
    expect(go.start?.at).toBe(at)
    expect(scheduleActions([weekly], sunday + 5 * min + 5000, sunday + 5 * min + 15000, { id: 'sun', at }).start).toBeNull() // not twice
    expect(scheduleActions([weekly], at - 60 * min, at + 3 * min, null).start?.at).toBe(at) // woke 3 minutes late
    expect(scheduleActions([weekly], at - 60 * min, at + 30 * min, null).start).toBeNull() // too late: not started
    expect(scheduleActions([weekly], at + 89 * min, at + 90 * min, { id: 'sun', at }).stop).toBe(true)
    expect(scheduleActions([{ ...weekly, stopAfterMin: 0 }], at + 300 * min, at + 301 * min, { id: 'sun', at }).stop).toBe(false)
  })
  it('validates and describes', () => {
    expect(isStreamSchedules([weekly])).toBe(true)
    expect(isStreamSchedules([{ ...weekly, start: '25:00' }])).toBe(false)
    expect(isStreamSchedules([{ ...weekly, days: [], date: '' }])).toBe(false) // a one-off needs its date
    expect(describeSchedule(weekly)).toBe('Every Sun at 09:55, for 1 h 30 min')
  })
})

describe('viewer chat parsing', () => {
  it('reads Twitch messages with names, colours and escaped tags, and answers PING', () => {
    const line = '@badge-info=;color=#1E90FF;display-name=Grace\\sTeam;id=abc-1;tmi-sent-ts=1700000000000 :graceteam!graceteam@graceteam.tmi.twitch.tv PRIVMSG #church :Praying for you all!'
    expect(parseTwitchLine(line)).toEqual({ id: 'tw-abc-1', platform: 'twitch', author: 'Grace Team', text: 'Praying for you all!', at: 1700000000000, color: '#1E90FF' })
    expect(parseTwitchLine('PING :tmi.twitch.tv')).toEqual({ ping: ':tmi.twitch.tv' })
    expect(parseTwitchLine(':tmi.twitch.tv 001 justinfan1 :Welcome')).toBeNull()
  })
  it('reads YouTube addresses and answers', () => {
    for (const u of ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://youtu.be/dQw4w9WgXcQ', 'https://youtube.com/live/dQw4w9WgXcQ?feature=share', 'dQw4w9WgXcQ']) expect(youtubeVideoId(u)).toBe('dQw4w9WgXcQ')
    expect(youtubeVideoId('https://evil.example/watch?v=dQw4w9WgXcQ')).toBeNull()
    const r = readYouTubeMessages({ nextPageToken: 'p2', pollingIntervalMillis: 3000, items: [{ id: 'm1', snippet: { type: 'textMessageEvent', displayMessage: 'Hello from Ohio', publishedAt: '2026-11-29T15:00:00Z' }, authorDetails: { displayName: 'Ann' } }, { id: 'm2', snippet: { type: 'superChatEvent' } }] })
    expect(r).toMatchObject({ nextPageToken: 'p2', waitMs: 8000, ended: false, messages: [{ id: 'yt-m1', platform: 'youtube', author: 'Ann', text: 'Hello from Ohio' }] })
    expect(isViewerChatSettings({ on: true, youtube: '', twitch: 'bad name!' })).toBe(false)
  })
  it('keeps the newest 200, without repeats', () => {
    const m = (i: number) => ({ id: `x${i}`, platform: 'twitch' as const, author: 'a', text: 't', at: i })
    const all = mergeMessages([], Array.from({ length: 250 }, (_, i) => m(i)))
    expect(all).toHaveLength(200); expect(all[0].id).toBe('x50')
    expect(mergeMessages(all, [m(249)])).toBe(all)
  })
})

describe('viewer chat connections', () => {
  it('joins a Twitch channel anonymously, reads messages and answers PING', async () => {
    const got: string[] = []
    const server = createServer((s) => {
      s.on('data', (d) => {
        got.push(d.toString())
        if (/JOIN #church/.test(d.toString())) s.write(':justinfan1!justinfan1@justinfan1.tmi.twitch.tv JOIN #church\r\nPING :tmi.twitch.tv\r\n@display-name=Ann;id=q1;tmi-sent-ts=5 :ann!ann@ann.tmi.twitch.tv PRIVMSG #church :Amen\r\n')
      })
    })
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()))
    const port = (server.address() as AddressInfo).port
    let state: ViewerChatState | null = null
    const chat = new ViewerChat({ settings: () => ({ on: true, youtube: '', twitch: 'Church' }), youtubeKey: () => '', emit: (s) => { state = s }, connectTwitch: () => connect(port, '127.0.0.1') })
    chat.apply()
    for (let i = 0; i < 40 && !(state as ViewerChatState | null)?.messages.length; i++) await new Promise((r) => setTimeout(r, 25))
    expect(got.join('')).toMatch(/NICK justinfan\d+\r\nJOIN #church/)
    expect(got.join('')).toContain('PONG :tmi.twitch.tv')
    expect(state!.messages).toEqual([{ id: 'tw-q1', platform: 'twitch', author: 'Ann', text: 'Amen', at: 5 }])
    expect(state!.sources.find((s) => s.platform === 'twitch')?.state).toBe('live')
    chat.dispose(); server.close()
  })
  it('finds the YouTube live chat, reads it, and explains a bad key or a stream that is not live', async () => {
    const calls: string[] = []
    const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } })
    const fake = (async (url: string) => {
      calls.push(url)
      if (url.includes('/videos')) return json({ items: [{ liveStreamingDetails: { activeLiveChatId: 'CHAT1' } }] })
      return json({ pollingIntervalMillis: 9000, items: [{ id: 'a', snippet: { displayMessage: 'Hi church', publishedAt: '2026-11-29T15:00:00Z' }, authorDetails: { displayName: 'Bo' } }] })
    }) as unknown as typeof fetch
    let state: ViewerChatState | null = null
    const chat = new ViewerChat({ settings: () => ({ on: true, youtube: 'https://youtu.be/dQw4w9WgXcQ', twitch: '' }), youtubeKey: () => 'AIzaTESTKEY', emit: (s) => { state = s }, fetch: fake, youtubeBase: 'https://yt.test' })
    chat.apply()
    for (let i = 0; i < 40 && !(state as ViewerChatState | null)?.messages.length; i++) await new Promise((r) => setTimeout(r, 25))
    expect(calls[0]).toBe('https://yt.test/videos?part=liveStreamingDetails&id=dQw4w9WgXcQ&key=AIzaTESTKEY')
    expect(calls[1]).toContain('liveChatId=CHAT1')
    expect(state!.messages[0]).toMatchObject({ platform: 'youtube', author: 'Bo', text: 'Hi church' })
    chat.dispose()

    const msgs: string[] = []
    const bad = new ViewerChat({ settings: () => ({ on: true, youtube: 'dQw4w9WgXcQ', twitch: '' }), youtubeKey: () => 'AIzaBAD', emit: (s) => { const y = s.sources.find((x) => x.platform === 'youtube'); if (y?.message) msgs.push(y.message) },
      fetch: (async () => json({ error: { errors: [{ reason: 'keyInvalid' }] } }, 400)) as unknown as typeof fetch, youtubeBase: 'https://yt.test' })
    bad.apply()
    await new Promise((r) => setTimeout(r, 60))
    expect(msgs.join(' ')).toContain('did not accept the API key')
    bad.dispose()

    const offline: string[] = []
    const off = new ViewerChat({ settings: () => ({ on: true, youtube: 'dQw4w9WgXcQ', twitch: '' }), youtubeKey: () => 'AIzaOK', emit: (s) => { const y = s.sources.find((x) => x.platform === 'youtube'); if (y?.message) offline.push(y.message) },
      fetch: (async () => json({ items: [{ liveStreamingDetails: {} }] })) as unknown as typeof fetch, youtubeBase: 'https://yt.test' })
    off.apply()
    await new Promise((r) => setTimeout(r, 60))
    expect(offline.join(' ')).toContain('not live yet')
    off.dispose()
    const nokey: string[] = []
    new ViewerChat({ settings: () => ({ on: true, youtube: 'dQw4w9WgXcQ', twitch: '' }), youtubeKey: () => '', emit: (s) => { const y = s.sources.find((x) => x.platform === 'youtube'); if (y?.message) nokey.push(y.message) } }).apply()
    expect(nokey[0]).toContain('API key')
  })
})
