import { createWriteStream, promises as fs } from 'fs'
import { join } from 'path'
import { Readable } from 'stream'
import { pipeline } from 'stream/promises'
import {
  PER_PAGE, isPexelsUrl, libraryName, parseSearch, type ParsedResult, type PexelsItem, type PexelsKind, type PexelsPage, type PexelsTarget, type SearchRequest
} from '@shared/pexels'

/** A message meant to be shown to the person as it is. */
export class PexelsError extends Error {}

export interface KeyHolder { get(): string; has(): boolean }

const API = 'https://api.pexels.com'
const TIMEOUT_MS = 20000
const MAX_THUMB_BYTES = 600 * 1024

/**
 * Searches Pexels and downloads what the person chooses. The app only ever downloads files whose addresses came back in
 * its own last search and sit on pexels.com, so the screen cannot ask it to fetch anything else.
 */
export class PexelsService {
  private targets = new Map<string, { item: Omit<PexelsItem, 'thumb'>; target: PexelsTarget }>()
  constructor(private keys: KeyHolder, private tmpDir: string, private fetchFn: typeof fetch = fetch) {}

  private async call(url: string, init: RequestInit = {}): Promise<Response> {
    if (!isPexelsUrl(url)) throw new PexelsError('That address is not on Pexels.')
    const ctl = new AbortController()
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS)
    try {
      // Redirects are followed by hand: only to https addresses on pexels.com, and the key is never forwarded to another host.
      let current = url
      for (let hop = 0; hop < 4; hop++) {
        const sameHost = new URL(current).host === new URL(url).host
        const res = await this.fetchFn(current, { ...(sameHost ? init : { ...init, headers: undefined }), signal: ctl.signal, redirect: 'manual' })
        if (![301, 302, 303, 307, 308].includes(res.status)) return res
        const where = res.headers.get('location')
        const next = where ? new URL(where, current).toString() : ''
        if (!isPexelsUrl(next)) throw new PexelsError('Pexels sent the app somewhere it does not trust.')
        current = next
      }
      throw new PexelsError('Pexels sent the app around in circles. Try again later.')
    } catch (e) {
      if (e instanceof PexelsError) throw e
      throw new PexelsError('Could not reach Pexels. Check the internet connection and try again.')
    } finally { clearTimeout(timer) }
  }

  async search(req: SearchRequest): Promise<PexelsPage> {
    const key = this.keys.get()
    if (!key) throw new PexelsError('Add your Pexels key first.')
    const path = req.kind === 'photo' ? '/v1/search' : '/v1/videos/search'
    const q = new URLSearchParams({ query: req.query, per_page: String(PER_PAGE), page: String(req.page), orientation: 'landscape' })
    const res = await this.call(`${API}${path}?${q}`, { headers: { Authorization: key } })
    if (res.status === 401 || res.status === 403) throw new PexelsError('Pexels did not accept the key. Check it and try again.')
    if (res.status === 429) throw new PexelsError('The Pexels limit has been reached. Try again later.')
    if (!res.ok) throw new PexelsError(`Pexels could not search right now (error ${res.status}). Try again in a moment.`)
    let body: unknown
    try { body = await res.json() } catch { throw new PexelsError('Pexels sent an answer the app could not read.') }
    const parsed = parseSearch(req.kind, body)
    if (!parsed) throw new PexelsError('Pexels sent an answer the app could not read.')
    const remainingHeader = Number(res.headers.get('x-ratelimit-remaining'))

    // Remember what each result would download, replacing the last search's list.
    this.targets.clear()
    for (const r of parsed.results) if (r.target) this.targets.set(`${req.kind}:${r.item.id}`, { item: r.item, target: r.target })

    const items = await Promise.all(parsed.results.map(async (r) => ({ ...r.item, thumb: await this.thumbnail(r) })))
    return { items, page: req.page, hasMore: parsed.hasMore, total: parsed.total, remaining: Number.isFinite(remainingHeader) && res.headers.get('x-ratelimit-remaining') !== null ? remainingHeader : null }
  }

  /** A small preview as a data URL, so the screen never has to load anything from the internet itself. */
  private async thumbnail(r: ParsedResult): Promise<string> {
    try {
      const res = await this.call(r.thumbUrl)
      const type = res.headers.get('content-type') ?? ''
      if (!res.ok || !/^image\/(jpeg|png|webp)/.test(type)) return ''
      const buf = Buffer.from(await res.arrayBuffer())
      return buf.length > MAX_THUMB_BYTES ? '' : `data:${type.split(';')[0]};base64,${buf.toString('base64')}`
    } catch { return '' }
  }

  /** Downloads one result from the last search into a temporary file named for the library. The caller imports it and deletes it. */
  async download(kind: PexelsKind, id: number): Promise<{ path: string; item: Omit<PexelsItem, 'thumb'> }> {
    const found = this.targets.get(`${kind}:${id}`)
    if (!found) throw new PexelsError('Search again, then choose the picture or video.')
    const res = await this.call(found.target.url)
    if (!res.ok || !res.body) throw new PexelsError(`Pexels could not send that file (error ${res.status}). Try again.`)
    const declared = Number(res.headers.get('content-length'))
    if (declared > found.target.bytesMax) throw new PexelsError('That file is larger than the app will download.')
    await fs.mkdir(this.tmpDir, { recursive: true })
    const path = join(this.tmpDir, `${libraryName(found.item)}.${found.target.ext}`)
    let size = 0
    const limit = found.target.bytesMax
    const counted = Readable.fromWeb(res.body as never)
    counted.on('data', (c: Buffer) => { size += c.length; if (size > limit) counted.destroy(new PexelsError('That file is larger than the app will download.')) })
    try {
      await pipeline(counted, createWriteStream(path))
    } catch (e) {
      await fs.rm(path, { force: true })
      throw e instanceof PexelsError ? e : new PexelsError('The download was interrupted. Try again.')
    }
    return { path, item: found.item }
  }
}
