import { transposeKeyFlats } from './chords'
import type { PlaylistFull, PlaylistItem } from './types'

/** What goes on the printed service order (run sheet) for the band, the tech team and the preacher. */
export interface RunSheetOptions {
  lyrics: boolean // every slide's words, under each item
  notes: boolean // the operator notes of each item
  keys: boolean // the key each song is played in today
}
export const DEFAULT_RUN_SHEET: RunSheetOptions = { lyrics: false, notes: true, keys: true }

export function parseRunSheetOptions(x: unknown): RunSheetOptions | null {
  if (typeof x !== 'object' || x === null) return null
  const o = x as Record<string, unknown>
  return typeof o.lyrics === 'boolean' && typeof o.notes === 'boolean' && typeof o.keys === 'boolean' ? { lyrics: o.lyrics, notes: o.notes, keys: o.keys } : null
}

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)

const KIND: Record<PlaylistItem['type'], string> = { song: 'Song', slide: 'Text', media: 'Media', presentation: 'Presentation', bible: 'Scripture' }

/** The key a song item is played in for this service ('' when the song has no key). */
export function playedKey(item: Pick<PlaylistItem, 'type' | 'baseKey' | 'transpose'>): string {
  if (item.type !== 'song' || !item.baseKey) return ''
  return transposeKeyFlats(item.baseKey, item.transpose).key || item.baseKey
}

export function formatDate(d: string | null): string {
  if (!d) return ''
  const t = Date.parse(`${d}T12:00:00`)
  return Number.isNaN(t) ? d : new Date(t).toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })
}

/**
 * A self-contained, printable HTML page (no scripts, no outside files) listing the service in order.
 * Rendered to PDF by the main process; every value from the library is escaped.
 */
export function runSheetHtml(p: PlaylistFull, churchName: string, o: RunSheetOptions, printedAt = new Date()): string {
  const rows: string[] = []
  let group = ''
  let n = 0
  for (const item of p.items) {
    if (item.group && item.group !== group) {
      rows.push(`<tr class="grp"><td colspan="4">${esc(item.group)}</td></tr>`)
    }
    group = item.group
    n += 1
    const key = o.keys ? playedKey(item) : ''
    const keyCell = key ? `<span class="key">${esc(key)}${item.transpose !== 0 && item.baseKey && key !== item.baseKey ? ` <small>(written ${esc(item.baseKey)})</small>` : ''}</span>` : ''
    const flags = [item.missing ? '<span class="flag">MISSING</span>' : '', item.inTrash ? '<span class="flag">IN DELETED</span>' : ''].join('')
    const detail: string[] = []
    if (item.subtitle) detail.push(`<div class="sub">${esc(item.subtitle)}</div>`)
    if (o.notes && item.notes.trim()) detail.push(`<div class="notes"><b>Notes:</b> ${esc(item.notes.trim()).replace(/\n/g, '<br>')}</div>`)
    if (o.lyrics && item.slides.some((s) => s.text.trim())) {
      let last = ''
      const parts = item.slides.filter((s) => s.text.trim()).map((s) => {
        const label = s.label && s.label !== last && s.label !== item.title ? `<div class="lbl">${esc(s.label)}</div>` : ''
        last = s.label
        return `${label}<div class="slide">${esc(s.text.trim()).replace(/\n/g, '<br>')}</div>`
      })
      detail.push(`<div class="lyrics">${parts.join('')}</div>`)
    }
    rows.push(`<tr><td class="n">${n}</td><td class="kind">${KIND[item.type]}</td><td><div class="title">${esc(item.title)}${flags}</div>${detail.join('')}</td><td class="k">${keyCell}</td></tr>`)
  }
  const title = esc(p.name)
  const sub = [esc(p.eventName), esc(formatDate(p.serviceDate))].filter(Boolean).join(' · ')
  const stamp = esc(printedAt.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }))
  return `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>
@page{size:A4;margin:14mm 12mm}
*{box-sizing:border-box}
body{font:11pt/1.4 "Segoe UI",system-ui,sans-serif;color:#111;margin:0}
header{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #111;padding-bottom:6px;margin-bottom:10px}
h1{font-size:18pt;margin:0}
.meta{color:#444;font-size:10pt}
.church{font-weight:600;font-size:10pt;text-align:right}
table{width:100%;border-collapse:collapse}
td{vertical-align:top;padding:6px 6px;border-bottom:1px solid #ddd}
tr{break-inside:avoid}
.n{width:2.2em;font-weight:700;text-align:right;color:#555}
.kind{width:6.5em;color:#555;font-size:9pt;text-transform:uppercase;letter-spacing:.04em;padding-top:8px}
.title{font-weight:600}
.k{width:7em;text-align:right}
.key{display:inline-block;border:1.5px solid #111;border-radius:4px;padding:0 6px;font-weight:700}
.key small{font-weight:400;color:#555}
.sub{color:#555;font-size:9.5pt}
.notes{margin-top:3px;background:#fff7d6;border-left:3px solid #e0b400;padding:3px 6px;font-size:10pt}
.lyrics{margin-top:4px;columns:2;column-gap:18px;font-size:9.5pt}
.lbl{font-weight:700;font-size:8.5pt;text-transform:uppercase;color:#555;break-after:avoid}
.slide{margin-bottom:7px;break-inside:avoid}
.grp td{background:#eee;font-weight:700;font-size:9.5pt;text-transform:uppercase;letter-spacing:.05em;border-bottom:0}
.flag{margin-left:8px;color:#b00020;font-size:8.5pt;font-weight:700;border:1px solid #b00020;border-radius:3px;padding:0 4px}
footer{margin-top:10px;color:#777;font-size:8.5pt;text-align:right}
.empty{color:#777;font-style:italic;padding:16px 0}
</style></head><body>
<header><div><h1>${title}</h1>${sub ? `<div class="meta">${sub}</div>` : ''}</div><div class="church">${esc(churchName)}</div></header>
${p.items.length ? `<table>${rows.join('\n')}</table>` : '<div class="empty">This service has no items yet.</div>'}
<footer>${p.items.length} item${p.items.length === 1 ? '' : 's'} · printed ${stamp}</footer>
</body></html>`
}
