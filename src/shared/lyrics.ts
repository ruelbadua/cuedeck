import type { SongSection } from './types'

export const SECTION_KINDS = ['intro', 'verse', 'pre-chorus', 'chorus', 'bridge', 'tag', 'ending', 'interlude', 'custom'] as const

export interface ParsedSection { kind: string; label: string; slides: string[]; alts?: string[] } // alts[i]: slide i in a second language ('' = none)

/** A line with only three or more dashes splits a slide: the main words above, the same words in a second language below. */
export const ALT_SPLIT = /^\s*-{3,}\s*$/

export function kindFromLabel(label: string): string {
  const l = label.trim().toLowerCase()
  if (/^pre[\s-]?chorus/.test(l)) return 'pre-chorus'
  if (/^(chorus|refrain)/.test(l)) return 'chorus'
  if (/^verse/.test(l)) return 'verse'
  if (/^intro/.test(l)) return 'intro'
  if (/^bridge/.test(l)) return 'bridge'
  if (/^tag/.test(l)) return 'tag'
  if (/^(ending|outro)/.test(l)) return 'ending'
  if (/^(interlude|instrumental)/.test(l)) return 'interlude'
  return 'custom'
}

const BARE = /^(intro|verse|pre[\s-]?chorus|chorus|refrain|bridge|tag|ending|outro|interlude|instrumental)\s*(\d+)?$/i
const titleCase = (s: string) => s.replace(/\b([a-z])/g, (c) => c.toUpperCase())

/** `[Any label]` is always a header; bare words are headers only for the known section names. */
export function parseHeader(line: string): { kind: string; label: string } | null {
  const t = line.trim()
  const b = /^\[([^\]]{1,40})\]$/.exec(t)
  if (b) {
    const label = b[1].trim()
    return label ? { kind: kindFromLabel(label), label } : null
  }
  const bare = t.replace(/:$/, '').trim()
  if (BARE.test(bare)) return { kind: kindFromLabel(bare), label: titleCase(bare.toLowerCase().replace(/\s+/g, ' ')) }
  return null
}

/** Balanced chunks no longer than max lines (e.g. 5 lines, max 4 → 3 + 2). */
export function chunkLines(lines: string[], max: number): string[][] {
  const m = Math.min(12, Math.max(1, Math.floor(max) || 4))
  if (lines.length <= m) return [lines]
  const pieces = Math.ceil(lines.length / m)
  const per = Math.ceil(lines.length / pieces)
  const out: string[][] = []
  for (let i = 0; i < lines.length; i += per) out.push(lines.slice(i, i + per))
  return out
}

interface Draft { kind: string; label: string; explicit: boolean; paragraphs: string[][] }

/**
 * Turns pasted or typed lyrics into sections and slides.
 * - Blank lines separate slides. Header lines start sections. Paragraphs with no header become Verse 1, 2, …
 * - Paragraphs longer than maxLines are split evenly. No lyric line is ever dropped.
 */
export function parseLyrics(text: string, maxLines = 4): ParsedSection[] {
  const drafts: Draft[] = []
  let cur: Draft | null = null
  let para: string[] = []
  const flush = () => {
    if (!para.length) return
    if (cur && cur.explicit) cur.paragraphs.push(para)
    else {
      const verses = drafts.filter((d) => d.kind === 'verse').length
      cur = { kind: 'verse', label: `Verse ${verses + 1}`, explicit: false, paragraphs: [para] }
      drafts.push(cur)
    }
    para = []
  }
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    const h = parseHeader(raw)
    if (h) {
      flush()
      cur = { ...h, explicit: true, paragraphs: [] }
      drafts.push(cur)
    } else if (raw.trim() === '') flush()
    else para.push(raw.trimEnd())
  }
  flush()
  return drafts.map((d) => {
    const slides: string[] = []
    const alts: string[] = []
    for (const p of d.paragraphs) {
      const cut = p.findIndex((l) => ALT_SPLIT.test(l))
      if (cut >= 0) {
        // A slide with a translation stays one slide: splitting it would separate the two languages.
        slides.push(p.slice(0, cut).join('\n'))
        alts.push(p.slice(cut + 1).filter((l) => !ALT_SPLIT.test(l)).join('\n'))
      } else {
        for (const c of chunkLines(p, maxLines)) { slides.push(c.join('\n')); alts.push('') }
      }
    }
    if (!slides.length) { slides.push(''); alts.push('') } // a header with no lyrics keeps one blank slide
    return { kind: d.kind, label: d.label, slides, ...(alts.some(Boolean) ? { alts } : {}) }
  })
}

export function buildSections(parsed: ParsedSection[], newId: () => string): SongSection[] {
  return parsed.map((p) => ({
    id: newId(), kind: p.kind, label: p.label,
    slides: p.slides.map((body, i) => ({ id: newId(), body, background: null, media: null, format: null, ...(p.alts?.[i] ? { alt: p.alts[i] } : {}) }))
  }))
}

/** Inverse of parseLyrics: each section is a `[Label]` header, each slide a paragraph. */
export function songToText(sections: SongSection[]): string {
  return sections
    .map((s) => `[${s.label.replace(/[\[\]]/g, '')}]\n${s.slides.map((x) => (x.alt?.trim() ? `${x.body}\n---\n${x.alt}` : x.body)).join('\n\n')}`)
    .join('\n\n')
}
