/** Pexels stock photos and videos: what the app shows, how answers from Pexels are read, and which files it will fetch. */

import type { MediaAsset } from './types'

export type PexelsKind = 'photo' | 'video'

export interface PexelsItem {
  id: number
  kind: PexelsKind
  width: number
  height: number
  creator: string // the photographer or videographer, shown with every result
  pageUrl: string // the item's page on pexels.com
  durationSec: number | null // videos only
  thumb: string // a small preview as a data: URL (filled in by the main process)
  alt: string
}

export interface PexelsPage { items: PexelsItem[]; page: number; hasMore: boolean; total: number; remaining: number | null }
export interface PexelsStatus { hasKey: boolean; keyCanBeStored: boolean }
/** Screens get a plain answer or a plain sentence, never a technical error. */
export type PexelsReply<T> = { ok: true; value: T } | { ok: false; error: string }
export interface PexelsSaveResult { asset: MediaAsset; duplicate: boolean }

export const PEXELS_SITE = 'https://www.pexels.com/'
export const PEXELS_API_PAGE = 'https://www.pexels.com/api/'
export const PER_PAGE = 24
export const MAX_PHOTO_BYTES = 30 * 1024 * 1024
export const MAX_VIDEO_BYTES = 250 * 1024 * 1024

/** Pexels keys are letters and digits. This only catches obvious typos and pasted text; Pexels is the one that accepts the key. */
export const isPlausibleKey = (k: unknown): k is string => typeof k === 'string' && /^[A-Za-z0-9]{20,120}$/.test(k.trim())

/** pexels.com or one of its subdomains, over https. Nothing else is ever downloaded or opened. */
export function isPexelsUrl(u: unknown): u is string {
  if (typeof u !== 'string' || u.length > 2000) return false
  try {
    const x = new URL(u)
    return x.protocol === 'https:' && !x.username && !x.password && (x.hostname === 'pexels.com' || x.hostname.endsWith('.pexels.com'))
  } catch { return false }
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const num = (x: unknown): number => (typeof x === 'number' && Number.isFinite(x) ? x : 0)
const str = (x: unknown, max = 200): string => (typeof x === 'string' ? x.slice(0, max) : '')

export interface PexelsTarget { url: string; ext: 'jpg' | 'mp4'; bytesMax: number }
export interface ParsedResult { item: Omit<PexelsItem, 'thumb'>; thumbUrl: string; target: PexelsTarget | null }

/** The photo to download: the 1880 px wide version, which is sharp on a 1080p projector without being huge. */
export function parsePhoto(p: unknown): ParsedResult | null {
  if (!isObj(p) || !Number.isInteger(p.id) || (p.id as number) <= 0 || !isObj(p.src)) return null
  const src = p.src
  const file = [src.large2x, src.large, src.original].find(isPexelsUrl)
  const thumb = [src.medium, src.small, src.tiny].find(isPexelsUrl)
  if (!file || !thumb) return null
  return {
    item: { id: p.id as number, kind: 'photo', width: num(p.width), height: num(p.height), creator: str(p.photographer, 80) || 'Unknown', pageUrl: isPexelsUrl(p.url) ? p.url : PEXELS_SITE, durationSec: null, alt: str(p.alt, 200) },
    thumbUrl: thumb,
    target: { url: file, ext: 'jpg', bytesMax: MAX_PHOTO_BYTES }
  }
}

/** The video to download: an mp4 as close to 1080p as possible, never 4K (too large to play smoothly behind lyrics). */
export function parseVideo(v: unknown): ParsedResult | null {
  if (!isObj(v) || !Number.isInteger(v.id) || (v.id as number) <= 0) return null
  const files = (Array.isArray(v.video_files) ? v.video_files : []).filter(isObj)
    .filter((f) => f.file_type === 'video/mp4' && isPexelsUrl(f.link) && num(f.width) > 0 && num(f.width) <= 1920)
    .sort((a, b) => Math.abs(num(a.width) - 1920) - Math.abs(num(b.width) - 1920))
  const thumb = isPexelsUrl(v.image) ? v.image : null
  if (!thumb) return null
  const user = isObj(v.user) ? v.user : {}
  const best = files[0]
  return {
    item: { id: v.id as number, kind: 'video', width: num(v.width), height: num(v.height), creator: str(user.name, 80) || 'Unknown', pageUrl: isPexelsUrl(v.url) ? v.url : PEXELS_SITE, durationSec: num(v.duration) || null, alt: '' },
    thumbUrl: thumb,
    target: best ? { url: best.link as string, ext: 'mp4', bytesMax: MAX_VIDEO_BYTES } : null
  }
}

export function parseSearch(kind: PexelsKind, body: unknown): { results: ParsedResult[]; page: number; hasMore: boolean; total: number } | null {
  if (!isObj(body)) return null
  const list = kind === 'photo' ? body.photos : body.videos
  if (!Array.isArray(list)) return null
  const parse = kind === 'photo' ? parsePhoto : parseVideo
  const results = list.map(parse).filter((r): r is ParsedResult => r !== null && r.target !== null)
  return { results, page: Math.max(1, num(body.page)), hasMore: typeof body.next_page === 'string' && body.next_page !== '', total: num(body.total_results) }
}

/** The name a saved file gets in the library: it keeps the creator's credit with the file. */
export const libraryName = (i: { kind: PexelsKind; id: number; creator: string }): string =>
  `Pexels ${i.kind} ${i.id} by ${i.creator}`.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100)

export type SearchRequest = { kind: PexelsKind; query: string; page: number }
export function parseSearchRequest(r: unknown): SearchRequest | null {
  if (!isObj(r) || (r.kind !== 'photo' && r.kind !== 'video') || typeof r.query !== 'string') return null
  const query = r.query.trim()
  const page = r.page === undefined ? 1 : r.page
  if (query.length < 1 || query.length > 100 || !Number.isInteger(page) || (page as number) < 1 || (page as number) > 50) return null
  return { kind: r.kind, query, page: page as number }
}
