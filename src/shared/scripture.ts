import { referenceForVerses } from './bibleRef'
import { DEFAULT_FORMAT } from './format'
import { layoutElements } from './slideElements'
import type { BibleOptions, BibleVerse, PlaylistSlide, SlideElement, TextFormat } from './types'

/**
 * The text size (percent) that fits `chars` characters into a box of `boxW` × `boxH` percent of a `aspect` (w/h) screen, never larger
 * than `max`. The renderer draws 100% text at a height of 1/13 of the screen; an average character is about half as wide as it is tall.
 */
export function fitScale(chars: number, breaks: number, lineHeight: number, max: number, boxW = 84, boxH = 64, aspect = 16 / 9): number {
  const h = 1000
  const w = h * aspect
  const W = (w * boxW) / 100
  const H = (h * boxH) / 100 * 0.9 // a little room to spare
  // Lines needed at font size f: chars × 0.52f / W plus the forced line breaks; they must fit in H.
  // Solve (chars × 0.52 f / W + breaks) × lineHeight × f ≤ H for f.
  const a = (chars * 0.52 * lineHeight) / W
  const b = breaks * lineHeight
  const f = (-b + Math.sqrt(b * b + 4 * a * H)) / (2 * a)
  const pct = Math.floor((f / (h / 13)) * 100)
  return Math.max(30, Math.min(max, pct))
}

/** Splits text into pieces no longer than `max`, at sentence, clause or word boundaries. Nothing is ever dropped. */
export function splitText(text: string, max: number): string[] {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (clean.length <= max) return [clean]
  const out: string[] = []
  let rest = clean
  while (rest.length > max) {
    const window = rest.slice(0, max + 1)
    let cut = Math.max(window.lastIndexOf('. '), window.lastIndexOf('? '), window.lastIndexOf('! ')) + 1
    if (cut < max * 0.4) cut = Math.max(window.lastIndexOf('; '), window.lastIndexOf(': '), window.lastIndexOf(', ')) + 1
    if (cut < max * 0.4) cut = window.lastIndexOf(' ')
    if (cut <= 0) cut = max
    out.push(rest.slice(0, cut).trim())
    rest = rest.slice(cut).trim()
  }
  if (rest) out.push(rest)
  return out
}

interface Chunk { verse: BibleVerse; text: string; first: boolean }

/**
 * Turns verses into slides: up to `versesPerSlide` verses together while they fit `maxChars`; a longer verse is split
 * into several slides. Every slide carries the reference for exactly the verses on it.
 */
/**
 * The two text boxes of a two-translation slide, in place of the one box `main`: side by side, or one above the other. Each text is
 * sized to fit its own box. The second box's id ends in "-alt".
 */
export function parallelBoxes(main: SlideElement, body: string, alt: string, o: BibleOptions, altId: string): SlideElement[] {
  const side = o.parallelLayout !== 'stacked'
  const gap = side ? 4 : 3
  const a = side ? { x: main.x, y: main.y, w: (main.w - gap) / 2, h: main.h } : { x: main.x, y: main.y, w: main.w, h: (main.h - gap) / 2 }
  const b = side ? { ...a, x: main.x + a.w + gap } : { ...a, y: main.y + a.h + gap }
  const max = Math.round(o.format.fontScale * (main.format?.fontScale ?? 100) / 100)
  const sized = (t: string, box: typeof a) => fitScale(t.length, (t.match(/\n/g) ?? []).length, o.format.lineHeight, max, box.w, box.h)
  const scale = Math.min(sized(body, a), sized(alt, b)) // the same size on both sides looks deliberate
  const fmt = (extra: Partial<TextFormat> = {}) => ({ ...(main.format ?? {}), fontScale: scale, ...(side ? { align: 'left' as const } : {}), ...extra })
  return [
    { ...main, ...a, text: body, format: fmt() },
    { ...main, ...b, id: altId, text: alt, format: fmt({ italic: true }) }
  ]
}

export function buildScriptureSlides(
  verses: BibleVerse[], translationAbbr: string, o: BibleOptions, idPrefix = 'bible'
): PlaylistSlide[] {
  const chunks: Chunk[] = []
  // A second translation goes beside (or under) the first. Verses are then never split, so both sides always show the same verses.
  const two = !!o.parallel && verses.some((v) => v.alt?.trim())
  for (const v of verses) {
    const numberLen = o.showVerseNumbers ? String(v.verse).length + 1 : 0
    const parts = two ? [v.text] : splitText(v.text, Math.max(40, o.maxChars - numberLen))
    parts.forEach((p, i) => chunks.push({ verse: v, text: p, first: i === 0 }))
  }
  const slides: PlaylistSlide[] = []
  let group: Chunk[] = []
  const size = (g: Chunk[]) => g.reduce((n, c) => n + Math.max(c.text.length, two ? c.verse.alt?.length ?? 0 : 0) + (o.showVerseNumbers && c.first ? String(c.verse.verse).length + 1 : 0) + 1, 0)
  const flush = () => {
    if (!group.length) return
    const shown = [...new Map(group.map((c) => [c.verse.verse + ':' + c.verse.chapter, c.verse])).values()]
    const body = group.map((c) => (o.showVerseNumbers && c.first ? `${c.verse.verse} ${c.text}` : c.text)).join('\n')
    let ref = referenceForVerses(shown, o.referenceStyle)
    if (o.showTranslation && translationAbbr) ref += two ? ` (${translationAbbr} · ${o.parallel})` : ` (${translationAbbr})`
    const els = layoutElements('scripture', (() => { let n = 0; return () => `${idPrefix}-e${slides.length}-${++n}` })())
    els[0].text = body
    if (o.showReference) els[1].text = ref
    else els.pop()
    let words = body
    if (two) {
      const alt = group.filter((c) => c.first).map((c) => (o.showVerseNumbers ? `${c.verse.verse} ${c.verse.alt?.trim() ?? ''}` : c.verse.alt?.trim() ?? '')).join('\n')
      const [first, second] = parallelBoxes(els[0], body, alt, o, `${idPrefix}-e${slides.length}-alt`)
      // The order the rest of the app expects: the words first, the reference second; the second translation comes last.
      els.splice(0, els.length, first, ...(o.showReference ? [els[1]] : []), second)
      words = `${body}\n\n${alt}`
    }
    slides.push({
      id: `${idPrefix}:${slides.length}`, text: o.showReference ? `${words}\n${ref}` : words, background: o.background,
      label: ref, format: o.format ?? DEFAULT_FORMAT, media: o.media, elements: els
    })
    group = []
  }
  for (const c of chunks) {
    const startsNewVerse = c.first
    const distinct = new Set(group.map((g) => `${g.verse.chapter}:${g.verse.verse}`)).size
    if (group.length && (size([...group, c]) > o.maxChars || (startsNewVerse && distinct >= o.versesPerSlide) || (!startsNewVerse && false))) flush()
    group.push(c)
  }
  flush()
  return slides
}

/** The verses with the second translation's words attached (`alt`), matched by book, chapter and verse. Unmatched verses keep none. */
export function attachParallel(verses: BibleVerse[], second: BibleVerse[]): BibleVerse[] {
  const byRef = new Map(second.map((v) => [`${v.book}:${v.chapter}:${v.verse}`, v.text]))
  return verses.map((v) => { const alt = byRef.get(`${v.book}:${v.chapter}:${v.verse}`); return alt ? { ...v, alt } : v })
}
