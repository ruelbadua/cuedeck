/** Web pages shown on a slide. Only https pages are allowed, and never a link that carries a user name or password. */
export function normalizeWebUrl(input: string): string | null {
  const t = input.trim()
  if (!t || t.length > 500 || /\s/.test(t)) return null
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`
  let u: URL
  try { u = new URL(withScheme) } catch { return null }
  if (u.protocol !== 'https:' || u.username || u.password) return null
  if (!u.hostname.includes('.') || u.hostname.endsWith('.')) return null
  return u.href
}

export const isWebUrl = (v: unknown): v is string => typeof v === 'string' && /^https:\/\//i.test(v) && normalizeWebUrl(v) !== null

/** A short name for a page, for lists and thumbnails: its host without "www.". */
export function webLabel(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return url.slice(0, 40) }
}

/**
 * The address to put in the frame for a page the operator pasted. Share and watch links of sites that have a separate player or
 * presentation view are turned into it, so a pasted link just works: YouTube (also youtu.be and Shorts), Vimeo, Figma, Canva,
 * Google Slides, Loom and Adobe Express. Anything else is shown as it is.
 */
export function embedUrl(url: string): string {
  let u: URL
  try { u = new URL(url) } catch { return url }
  const host = u.hostname.replace(/^(www\.|m\.)/, '')
  const yt = (id: string | null | undefined) => (id && /^[\w-]{6,20}$/.test(id) ? `https://www.youtube.com/embed/${id}?autoplay=1&rel=0&modestbranding=1&playsinline=1${u.searchParams.get('t') ? `&start=${parseInt(u.searchParams.get('t')!, 10) || 0}` : ''}` : null)
  if (host === 'youtube.com' || host === 'music.youtube.com') {
    if (u.pathname === '/watch') return yt(u.searchParams.get('v')) ?? url
    const m = /^\/(shorts|live)\/([\w-]+)/.exec(u.pathname)
    if (m) return yt(m[2]) ?? url
    return url
  }
  if (host === 'youtu.be') return yt(u.pathname.slice(1)) ?? url
  if (host === 'vimeo.com') { const m = /^\/(\d+)/.exec(u.pathname); return m ? `https://player.vimeo.com/video/${m[1]}?autoplay=1` : url }
  if (host === 'figma.com' && /^\/(file|design|proto|board|slides)\//.test(u.pathname)) return `https://www.figma.com/embed?embed_host=shepherd&url=${encodeURIComponent(url)}`
  if (host === 'canva.com' && /^\/design\//.test(u.pathname)) {
    const base = u.pathname.replace(/\/(edit|view|watch)\/?$/, '')
    return `https://www.canva.com${base}/view?embed`
  }
  if (host === 'docs.google.com' && /^\/presentation\/d\/[\w-]+/.test(u.pathname)) {
    const id = /^\/presentation\/d\/([\w-]+)/.exec(u.pathname)![1]
    return `https://docs.google.com/presentation/d/${id}/embed?start=false&loop=false&delayms=3000`
  }
  if (host === 'loom.com' && /^\/share\//.test(u.pathname)) return `https://www.loom.com/embed/${u.pathname.split('/')[2]}?autoplay=1`
  if (host === 'express.adobe.com' && /^\/page\//.test(u.pathname)) return url.includes('embed') ? url : `${url.replace(/\/$/, '')}/?embed=true`
  return url
}
