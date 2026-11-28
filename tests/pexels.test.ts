import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, promises as fs, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { PexelsError, PexelsService } from '../src/main/pexels'
import { isPexelsUrl, isPlausibleKey, libraryName, parsePhoto, parseSearch, parseSearchRequest, parseVideo } from '../src/shared/pexels'

const dirs: string[] = []
afterEach(() => { while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true }) })
const tmp = (): string => { const d = mkdtempSync(join(tmpdir(), 'pex-')); dirs.push(d); return d }

const photo = (id: number, over: Record<string, unknown> = {}) => ({
  id, width: 6000, height: 4000, url: `https://www.pexels.com/photo/x-${id}/`, photographer: 'Jane Doe', alt: 'Sunrise',
  src: { original: `https://images.pexels.com/photos/${id}/o.jpeg`, large2x: `https://images.pexels.com/photos/${id}/l2.jpeg`, large: `https://images.pexels.com/photos/${id}/l.jpeg`, medium: `https://images.pexels.com/photos/${id}/m.jpeg`, small: `https://images.pexels.com/photos/${id}/s.jpeg`, tiny: `https://images.pexels.com/photos/${id}/t.jpeg` },
  ...over
})
const file = (w: number, link: string, type = 'video/mp4') => ({ id: w, quality: 'hd', file_type: type, width: w, height: Math.round(w * 0.5625), link })
const video = (id: number, files: unknown[], over: Record<string, unknown> = {}) => ({
  id, width: 3840, height: 2160, duration: 14, url: `https://www.pexels.com/video/v-${id}/`, image: `https://images.pexels.com/videos/${id}/pic.jpeg`,
  user: { name: 'Sam Roe' }, video_files: files, ...over
})

describe('what comes back from Pexels', () => {
  it('picks the 1880 px photo to download and a small preview', () => {
    const r = parsePhoto(photo(7))!
    expect(r.target).toMatchObject({ url: 'https://images.pexels.com/photos/7/l2.jpeg', ext: 'jpg' })
    expect(r.thumbUrl).toBe('https://images.pexels.com/photos/7/m.jpeg')
    expect(r.item).toMatchObject({ id: 7, kind: 'photo', creator: 'Jane Doe' })
  })
  it('picks the mp4 closest to 1080p and never 4K or other formats', () => {
    const r = parseVideo(video(9, [file(3840, 'https://videos.pexels.com/uhd.mp4'), file(1920, 'https://videos.pexels.com/hd.mp4'), file(1280, 'https://videos.pexels.com/m.mp4'), file(1920, 'https://videos.pexels.com/hd.webm', 'video/webm')]))!
    expect(r.target!.url).toBe('https://videos.pexels.com/hd.mp4')
    expect(parseVideo(video(9, [file(1280, 'https://videos.pexels.com/m.mp4'), file(960, 'https://videos.pexels.com/s.mp4')]))!.target!.url).toBe('https://videos.pexels.com/m.mp4')
    expect(parseVideo(video(9, [file(3840, 'https://videos.pexels.com/uhd.mp4')]))!.target).toBeNull()
    expect(parseVideo(video(9, []))!.target).toBeNull()
  })
  it('leaves out anything that is not on pexels.com', () => {
    // a file address off pexels.com is skipped in favour of the next size that is on pexels.com
    expect(parsePhoto(photo(1, { src: { large2x: 'https://evil.example/x.jpg', large: 'https://images.pexels.com/l.jpg', medium: 'https://images.pexels.com/m.jpg' } }))!.target!.url).toBe('https://images.pexels.com/l.jpg')
    expect(parsePhoto(photo(1, { src: { large2x: 'https://evil.example/x.jpg', large: 'https://evil.example/y.jpg', original: 'https://evil.example/z.jpg', medium: 'https://images.pexels.com/m.jpg' } }))).toBeNull()
    expect(parseVideo(video(2, [file(1920, 'https://evil.example/v.mp4')]))!.target).toBeNull()
    expect(parseVideo(video(2, [file(1920, 'https://videos.pexels.com/v.mp4')], { url: 'https://evil.example/page' }))!.item.pageUrl).toBe('https://www.pexels.com/')
  })
  it('only accepts https addresses on pexels.com', () => {
    for (const ok of ['https://pexels.com/a', 'https://www.pexels.com/a', 'https://images.pexels.com/a.jpg']) expect(isPexelsUrl(ok)).toBe(true)
    for (const bad of ['http://images.pexels.com/a', 'https://evilpexels.com/a', 'https://pexels.com.evil.io/a', 'https://user:pw@images.pexels.com/a', 'file:///etc/passwd', 'javascript:alert(1)', '', 5, null]) expect(isPexelsUrl(bad)).toBe(false)
  })
  it('reads a page, ignoring entries it cannot use, and knows whether there is more', () => {
    const p = parseSearch('photo', { page: 2, total_results: 80, next_page: 'https://api.pexels.com/v1/search?page=3', photos: [photo(1), { id: 'bad' }, photo(3)] })!
    expect(p.results.map((r) => r.item.id)).toEqual([1, 3])
    expect(p).toMatchObject({ page: 2, hasMore: true, total: 80 })
    expect(parseSearch('photo', { photos: [] })!.hasMore).toBe(false)
    expect(parseSearch('video', { photos: [] })).toBeNull()
    expect(parseSearch('photo', 'nope')).toBeNull()
  })
  it('names saved files with the creator and validates searches and keys', () => {
    expect(libraryName({ kind: 'photo', id: 5, creator: 'A/B:C*"x"' })).toBe('Pexels photo 5 by A B C x')
    expect(parseSearchRequest({ kind: 'video', query: ' sunrise ', page: 2 })).toEqual({ kind: 'video', query: 'sunrise', page: 2 })
    expect(parseSearchRequest({ kind: 'audio', query: 'x' })).toBeNull()
    expect(parseSearchRequest({ kind: 'photo', query: '' })).toBeNull()
    expect(parseSearchRequest({ kind: 'photo', query: 'x', page: 0 })).toBeNull()
    expect(isPlausibleKey('abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJKLMNOPQRST')).toBe(true)
    expect(isPlausibleKey('short')).toBe(false)
    expect(isPlausibleKey('has spaces in it, not a key at all really')).toBe(false)
  })
})

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(40, 1)])
interface Call { url: string; auth: string | null }

function service(handler: (url: string) => Response | Promise<Response>, key = 'KEY123', dir = tmp()) {
  const calls: Call[] = []
  const f = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    calls.push({ url, auth: new Headers(init?.headers).get('authorization') })
    if ((init as { redirect?: string } | undefined)?.redirect !== 'manual') throw new Error('redirects must be checked by hand')
    return handler(url)
  }) as unknown as typeof fetch
  return { svc: new PexelsService({ get: () => key, has: () => key !== '' }, dir, f), calls, dir }
}
const json = (b: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json', ...headers } })
const image = () => new Response(JPEG, { status: 200, headers: { 'content-type': 'image/jpeg' } })

describe('searching and saving', () => {
  it('searches photos with the key, asks for landscape, and returns data-URL previews', async () => {
    const { svc, calls } = service((u) => (u.startsWith('https://api.pexels.com/') ? json({ page: 1, total_results: 2, next_page: 'x', photos: [photo(1), photo(2)] }, 200, { 'x-ratelimit-remaining': '19990' }) : image()))
    const page = await svc.search({ kind: 'photo', query: 'sun rise', page: 1 })
    const first = calls[0]
    expect(first.auth).toBe('KEY123')
    expect(first.url).toMatch(/^https:\/\/api\.pexels\.com\/v1\/search\?/)
    expect(first.url).toContain('query=sun+rise')
    expect(first.url).toContain('orientation=landscape')
    expect(page.items).toHaveLength(2)
    expect(page.items[0].thumb).toMatch(/^data:image\/jpeg;base64,/)
    expect(page).toMatchObject({ hasMore: true, total: 2, remaining: 19990 })
  })
  it('searches videos on the current videos path', async () => {
    const { svc, calls } = service((u) => (u.startsWith('https://api.pexels.com/') ? json({ page: 1, videos: [video(4, [file(1920, 'https://videos.pexels.com/a.mp4')])] }) : image()))
    const page = await svc.search({ kind: 'video', query: 'clouds', page: 1 })
    expect(calls[0].url).toMatch(/^https:\/\/api\.pexels\.com\/v1\/videos\/search\?/)
    expect(page.items[0]).toMatchObject({ kind: 'video', durationSec: 14, creator: 'Sam Roe' })
  })
  it('says what went wrong in plain words', async () => {
    await expect(service(() => json({}, 401)).svc.search({ kind: 'photo', query: 'x', page: 1 })).rejects.toThrow(/did not accept the key/)
    await expect(service(() => json({}, 429)).svc.search({ kind: 'photo', query: 'x', page: 1 })).rejects.toThrow(/limit has been reached/)
    await expect(service(() => json({}, 500)).svc.search({ kind: 'photo', query: 'x', page: 1 })).rejects.toThrow(/error 500/)
    await expect(service(() => new Response('<html>', { status: 200 })).svc.search({ kind: 'photo', query: 'x', page: 1 })).rejects.toThrow(/could not read/)
    await expect(service(() => { throw new Error('offline') }).svc.search({ kind: 'photo', query: 'x', page: 1 })).rejects.toThrow(/Could not reach Pexels/)
    await expect(service(() => json({}), '').svc.search({ kind: 'photo', query: 'x', page: 1 })).rejects.toThrow(/Add your Pexels key/)
    expect(PexelsError.name).toBe('PexelsError')
  })
  it('drops a preview it cannot use but keeps the result', async () => {
    const { svc } = service((u) => (u.startsWith('https://api.pexels.com/') ? json({ photos: [photo(1)] }) : new Response('nope', { status: 404 })))
    const page = await svc.search({ kind: 'photo', query: 'x', page: 1 })
    expect(page.items[0].thumb).toBe('')
  })
  it('downloads only what the last search returned, into a file named with the credit', async () => {
    const { svc, calls, dir } = service((u) => (u.startsWith('https://api.pexels.com/') ? json({ photos: [photo(11)] }) : image()))
    await expect(svc.download('photo', 11)).rejects.toThrow(/Search again/) // nothing searched yet
    await svc.search({ kind: 'photo', query: 'x', page: 1 })
    await expect(svc.download('photo', 999)).rejects.toThrow(/Search again/)
    await expect(svc.download('video', 11)).rejects.toThrow(/Search again/)
    const got = await svc.download('photo', 11)
    expect(got.path).toBe(join(dir, 'Pexels photo 11 by Jane Doe.jpg'))
    expect((await fs.readFile(got.path)).equals(JPEG)).toBe(true)
    expect(calls.at(-1)!.url).toBe('https://images.pexels.com/photos/11/l2.jpeg')
    expect(calls.at(-1)!.auth).toBeNull() // the key is only ever sent to the API, never to file servers
  })
  it('refuses a file that is too big and cleans up', async () => {
    const big = new Response(Buffer.alloc(1024), { status: 200, headers: { 'content-length': String(500 * 1024 * 1024) } })
    const { svc, dir } = service((u) => (u.startsWith('https://api.pexels.com/') ? json({ photos: [photo(12)] }) : u.includes('/12/l2') ? big : image()))
    await svc.search({ kind: 'photo', query: 'x', page: 1 })
    await expect(svc.download('photo', 12)).rejects.toThrow(/larger than the app will download/)
    expect(await fs.readdir(dir)).toEqual([])
  })
  it('a new search replaces the list, so old results cannot be downloaded', async () => {
    const { svc } = service((u) => (u.startsWith('https://api.pexels.com/') ? json({ photos: [photo(21)] }) : image()))
    await svc.search({ kind: 'photo', query: 'x', page: 1 })
    const again = service((u) => (u.startsWith('https://api.pexels.com/') ? json({ photos: [photo(22)] }) : image()))
    await again.svc.search({ kind: 'photo', query: 'y', page: 1 })
    await expect(again.svc.download('photo', 21)).rejects.toThrow(/Search again/)
  })
  it('follows a redirect to another pexels.com address without sending the key, and refuses any other', async () => {
    const hop = service((u) => {
      if (u.startsWith('https://api.pexels.com/')) return json({ photos: [photo(31)] })
      if (u.includes('/31/l2')) return new Response(null, { status: 302, headers: { location: 'https://cdn.pexels.com/real/31.jpeg' } })
      return image()
    })
    await hop.svc.search({ kind: 'photo', query: 'x', page: 1 })
    const got = await hop.svc.download('photo', 31)
    expect((await fs.readFile(got.path)).equals(JPEG)).toBe(true)
    expect(hop.calls.at(-1)).toEqual({ url: 'https://cdn.pexels.com/real/31.jpeg', auth: null })

    const evil = service((u) => {
      if (u.startsWith('https://api.pexels.com/')) return json({ photos: [photo(32)] })
      if (u.includes('/32/l2')) return new Response(null, { status: 302, headers: { location: 'https://evil.example/steal.jpg' } })
      return image()
    })
    await evil.svc.search({ kind: 'photo', query: 'x', page: 1 })
    await expect(evil.svc.download('photo', 32)).rejects.toThrow(/somewhere it does not trust/)
    expect(evil.calls.some((c) => c.url.includes('evil.example'))).toBe(false)

    const loop = service((u) => (u.startsWith('https://api.pexels.com/') ? json({ photos: [photo(33)] }) : new Response(null, { status: 302, headers: { location: u } })))
    await loop.svc.search({ kind: 'photo', query: 'x', page: 1 })
    await expect(loop.svc.download('photo', 33)).rejects.toThrow(/circles/)
  })
})
