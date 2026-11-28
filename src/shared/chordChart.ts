import { chordSheet, convertText, hasAnyChords, parseKey, playedChords, preferFlats, stripChords, transposeKeyFlats, transposeText } from './chords'
import { formatDate } from './runSheet'
import type { PlaylistFull, PlaylistItem, SongFull } from './types'

/** What a printed chord chart (or lyric sheet) shows. */
export interface ChordChartOptions {
  chords: boolean // false = a lyric sheet: just the words
  mode: 'letters' | 'numbers' // chord letters, or Nashville numbers in the played key
  capo: number // 0..9: chords are written as the shapes played with a capo on this fret
  columns: 1 | 2
  size: 'small' | 'medium' | 'large'
  credits: boolean // author, CCLI number and copyright under each title
  pageBreaks: boolean // a service chart starts each song on a new page
}
export const DEFAULT_CHORD_CHART: ChordChartOptions = { chords: true, mode: 'letters', capo: 0, columns: 1, size: 'medium', credits: true, pageBreaks: true }

export function parseChordChartOptions(x: unknown): ChordChartOptions | null {
  if (typeof x !== 'object' || x === null) return null
  const o = x as Record<string, unknown>
  const ok = typeof o.chords === 'boolean' && (o.mode === 'letters' || o.mode === 'numbers') && Number.isInteger(o.capo) && (o.capo as number) >= 0 && (o.capo as number) <= 9 &&
    (o.columns === 1 || o.columns === 2) && (o.size === 'small' || o.size === 'medium' || o.size === 'large') && typeof o.credits === 'boolean' && typeof o.pageBreaks === 'boolean'
  return ok ? { chords: o.chords as boolean, mode: o.mode as ChordChartOptions['mode'], capo: o.capo as number, columns: o.columns as 1 | 2, size: o.size as ChordChartOptions['size'], credits: o.credits as boolean, pageBreaks: o.pageBreaks as boolean } : null
}

/** One song as it goes on the chart: the library song plus this service's transpose (half steps, 0 outside a service). */
export interface ChartSong { song: Pick<SongFull, 'title' | 'author' | 'ccliNumber' | 'copyright' | 'key' | 'stageKey' | 'sections'>; transpose: number }

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)

/** The key the band plays the song in (stage key, then this service's transpose), '' when the song has no key. */
export function chartKey(c: ChartSong): string {
  const written = c.song.key && parseKey(c.song.key) ? c.song.key : ''
  if (!written) return ''
  const play = c.song.stageKey && parseKey(c.song.stageKey) ? c.song.stageKey : written
  return c.transpose ? transposeKeyFlats(play, c.transpose).key || play : play
}

/** The key whose shapes are played with the capo: G with a capo on 2 is played as F shapes. */
export function capoShapeKey(key: string, capo: number): string {
  return capo && parseKey(key) ? transposeKeyFlats(key, -capo).key || key : key
}

/**
 * One slide's text as it goes on the chart: chords moved to the played key, then down by the capo, then written as letters or
 * numbers. Without `o.chords` the words only.
 */
export function chartSlideText(body: string, c: ChartSong, o: ChordChartOptions): string {
  if (!o.chords || !hasAnyChords(body)) return stripChords(body)
  const played = playedChords(body, { key: c.song.key, stageKey: c.song.stageKey }, c.transpose)
  let t = played?.chords ?? body
  const key = played?.chordKey ?? ''
  const shape = capoShapeKey(key, o.capo)
  if (o.capo) t = transposeText(t, -o.capo, shape ? preferFlats(shape) : false)
  if (o.mode === 'numbers' && parseKey(shape)) t = convertText(t, 'numbers', shape)
  return t
}

const SIZES = { small: '9pt', medium: '10.5pt', large: '13pt' }

function songBlock(c: ChartSong, o: ChordChartOptions): string {
  const s = c.song
  const key = chartKey(c)
  const anyChords = o.chords && s.sections.some((sec) => sec.slides.some((sl) => hasAnyChords(sl.body)))
  const badges: string[] = []
  if (key) badges.push(`<span class="key">Key ${esc(key)}</span>`)
  if (anyChords && o.capo) badges.push(`<span class="capo">Capo ${o.capo}${key ? ` · play ${esc(capoShapeKey(key, o.capo))} shapes` : ''}</span>`)
  if (anyChords && o.mode === 'numbers') badges.push('<span class="capo">Numbers</span>')
  const credits = o.credits ? [s.author, s.ccliNumber ? `CCLI ${s.ccliNumber}` : '', s.copyright].map((x) => x.trim()).filter(Boolean).map(esc).join(' · ') : ''
  const sections = s.sections.filter((sec) => sec.slides.some((sl) => sl.body.trim())).map((sec) => {
    const lines = sec.slides.filter((sl) => sl.body.trim()).map((sl) => chordSheet(chartSlideText(sl.body.trim(), c, o))
      .map((r) => (r.chords ? `<div class="c">${esc(r.chords)}</div>` : '') + `<div class="l">${esc(r.lyrics) || '&nbsp;'}</div>`).join('')).join('<div class="gap"></div>')
    return `<section><h3>${esc(sec.label || sec.kind)}</h3><div class="${anyChords ? 'mono' : 'text'}">${lines}</div></section>`
  })
  return `<article><header><div><h2>${esc(s.title)}</h2>${credits ? `<div class="cred">${credits}</div>` : ''}</div><div class="badges">${badges.join('')}</div></header>
<div class="body">${sections.join('') || '<p class="empty">This song has no words yet.</p>'}</div></article>`
}

/**
 * A printable chord chart (or lyric sheet) for one song or a whole service: a self-contained page with no scripts and no
 * outside files, rendered to PDF by the main process and shown as the preview. Every value from the library is escaped.
 */
export function chordChartHtml(songs: ChartSong[], o: ChordChartOptions, heading: { title: string; sub?: string; church?: string } | null = null): string {
  const title = heading?.title ?? songs[0]?.song.title ?? 'Chord chart'
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
@page{size:A4;margin:14mm 12mm}
*{box-sizing:border-box}
body{font:${SIZES[o.size]}/1.35 "Segoe UI",system-ui,sans-serif;color:#111;margin:0;background:#fff}
.top{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #111;padding-bottom:6px;margin-bottom:12px}
.top h1{font-size:17pt;margin:0}.top .meta{color:#555;font-size:9.5pt}.top .church{font-weight:600;font-size:9.5pt}
article{margin-bottom:18px}
article+article{${o.pageBreaks ? 'break-before:page' : 'border-top:1px solid #ccc;padding-top:12px'}}
article header{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:8px;break-after:avoid}
h2{font-size:1.65em;margin:0;line-height:1.15}
.cred{color:#555;font-size:.85em;margin-top:2px}
.badges{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}
.key{border:1.5px solid #111;border-radius:4px;padding:1px 7px;font-weight:700;white-space:nowrap}
.capo{border:1px solid #888;border-radius:4px;padding:1px 7px;color:#333;white-space:nowrap}
.body{${o.columns === 2 ? 'columns:2;column-gap:22px;column-rule:1px solid #e3e3e3' : ''}}
section{break-inside:avoid;margin-bottom:10px}
h3{font-size:.8em;text-transform:uppercase;letter-spacing:.06em;color:#555;margin:0 0 3px;break-after:avoid}
.mono{font-family:Consolas,"Cascadia Mono","Courier New",monospace}
.mono .c,.mono .l{white-space:pre}
.c{font-weight:700;color:#1d4ed8;line-height:1.15}
.gap{height:.55em}
.empty{color:#777;font-style:italic}
</style></head><body>
${heading ? `<div class="top"><div><h1>${esc(heading.title)}</h1>${heading.sub ? `<div class="meta">${esc(heading.sub)}</div>` : ''}</div>${heading.church ? `<div class="church">${esc(heading.church)}</div>` : ''}</div>` : ''}
${songs.length ? songs.map((c) => songBlock(c, o)).join('\n') : '<p class="empty">There are no songs to print.</p>'}
</body></html>`
}

/** The songs of a service, in order, each with the transpose chosen for that service. Songs that no longer exist are left out. */
export async function serviceChartSongs(items: Pick<PlaylistItem, 'type' | 'refId' | 'transpose' | 'missing'>[], load: (id: number) => SongFull | null | Promise<SongFull | null>): Promise<ChartSong[]> {
  const out: ChartSong[] = []
  for (const i of items) {
    if (i.type !== 'song' || i.refId === null || i.missing) continue
    const song = await load(i.refId)
    if (song) out.push({ song, transpose: i.transpose })
  }
  return out
}

/** The heading of a service chart: its name, the event and date. */
export const serviceHeading = (p: Pick<PlaylistFull, 'name' | 'eventName' | 'serviceDate'>, church: string): { title: string; sub: string; church: string } =>
  ({ title: p.name, sub: [p.eventName, formatDate(p.serviceDate)].filter(Boolean).join(' · '), church })
