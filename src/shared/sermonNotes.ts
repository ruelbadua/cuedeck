/**
 * Sermon notes: one document per service for whoever is preaching. A line with only `---` starts a new page; the stage display
 * shows one page at a time and the operator, the preacher's phone or a macro turns the pages. Light formatting: `# Heading`,
 * `- point`, `**bold**`.
 */
export interface SermonNotes { playlistId: number; title: string; body: string; updatedAt: string }
export const MAX_SERMON_BODY = 50_000
export const MAX_SERMON_TITLE = 120

export function sermonPages(body: string): string[] {
  const pages = body.replace(/\r\n?/g, '\n').split(/^\s*-{3,}\s*$/m).map((p) => p.replace(/^\n+|\n+$/g, ''))
  const kept = pages.filter((p) => p.trim())
  return kept.length ? kept : ['']
}

/** What the stage shows: the page's text with the light formatting turned into plain stage text (bullets kept, markers removed). */
export function stageText(page: string): string {
  return page.split('\n').map((l) => l.replace(/^#{1,3}\s+/, '').replace(/^\s*[-*]\s+/, '• ').replace(/\*\*(.+?)\*\*/g, '$1')).join('\n').trim()
}

export const parseSermonInput = (x: unknown): { title: string; body: string } | null => {
  if (typeof x !== 'object' || x === null) return null
  const o = x as Record<string, unknown>
  return typeof o.title === 'string' && o.title.length <= MAX_SERMON_TITLE && typeof o.body === 'string' && o.body.length <= MAX_SERMON_BODY ? { title: o.title, body: o.body } : null
}

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)
const inline = (s: string) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')

/** A printable page (no scripts, no outside files): each notes page on its own sheet, headings and points kept. */
export function sermonHtml(n: { title: string; body: string }, service: string): string {
  const pages = sermonPages(n.body).map((p, i, all) => {
    const html: string[] = []
    let list = false
    for (const line of p.split('\n')) {
      const h = /^(#{1,3})\s+(.*)$/.exec(line), b = /^\s*[-*]\s+(.*)$/.exec(line)
      if (b) { if (!list) { html.push('<ul>'); list = true } html.push(`<li>${inline(b[1])}</li>`); continue }
      if (list) { html.push('</ul>'); list = false }
      if (h) html.push(`<h${h[1].length + 1}>${inline(h[2])}</h${h[1].length + 1}>`)
      else if (line.trim()) html.push(`<p>${inline(line)}</p>`)
    }
    if (list) html.push('</ul>')
    return `<section>${all.length > 1 ? `<div class="pg">${i + 1} / ${all.length}</div>` : ''}${html.join('')}</section>`
  })
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(n.title || 'Sermon notes')}</title><style>
@page{size:A4;margin:16mm 16mm}
body{font:13pt/1.5 Georgia,"Times New Roman",serif;color:#111;margin:0}
header{border-bottom:2px solid #111;margin-bottom:10px;padding-bottom:6px}h1{font-size:20pt;margin:0}.sub{color:#555;font:10pt "Segoe UI",sans-serif}
section+section{break-before:page}.pg{font:9pt "Segoe UI",sans-serif;color:#777;text-align:right}
h2{font-size:16pt;margin:12px 0 6px}h3{font-size:14pt;margin:10px 0 4px}h4{font-size:13pt;margin:8px 0 4px}ul{margin:4px 0 8px 1.2em;padding:0}li{margin:2px 0}p{margin:4px 0}
</style></head><body><header><h1>${esc(n.title || 'Sermon notes')}</h1>${service ? `<div class="sub">${esc(service)}</div>` : ''}</header>${pages.join('')}</body></html>`
}
