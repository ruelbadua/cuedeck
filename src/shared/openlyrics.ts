import { DEFAULT_FORMAT } from './format'
import { INLINE_CHORD } from './chords'
import { chunkLines, kindFromLabel } from './lyrics'
import type { SongInput, SongSection } from './types'
import { escapeXml, kids, parseXml, textOf, type XNode } from './xml'

const NS = 'http://openlyrics.info/namespace/2009/song'
const DEFAULT_BG = '#14233f'

const LABELS: Record<string, [string, string]> = {
  v: ['Verse', 'verse'], c: ['Chorus', 'chorus'], b: ['Bridge', 'bridge'], p: ['Pre-Chorus', 'pre-chorus'],
  i: ['Intro', 'intro'], e: ['Ending', 'ending'], o: ['Other', 'custom']
}

function labelFor(name: string): { label: string; kind: string } {
  const m = /^([a-z])(\d*)$/i.exec(name.trim())
  const known = m ? LABELS[m[1].toLowerCase()] : undefined
  if (m && known) return { label: m[2] ? `${known[0]} ${m[2]}` : known[0], kind: known[1] }
  const label = name.trim().slice(0, 40) || 'Section'
  return { label, kind: kindFromLabel(label) }
}

/** Text of a <lines> element: <br/> is a line break, a chord becomes an inline `[G]`, comments are dropped, other tags keep their text. */
function linesText(n: XNode): string {
  const walk = (x: XNode): string =>
    x.children.map((c) => {
      if (typeof c === 'string') return c.replace(/\s+/g, ' ')
      if (c.name === 'br') return '\n'
      if (c.name === 'comment') return ''
      if (c.name === 'chord') {
        // 0.8 writes <chord name="G"/>; 0.9 writes <chord root="G" structure="m7" bass="B">…</chord> around the syllable.
        const name = (c.attrs.name ?? (c.attrs.root ? `${c.attrs.root}${c.attrs.structure ?? ''}${c.attrs.bass ? `/${c.attrs.bass}` : ''}` : '')).trim()
        const tag = /^[A-G][#b]?[^\s[\]]{0,12}$/.test(name) ? `[${name}]` : ''
        return tag + walk(c)
      }
      return walk(c)
    }).join('')
  return walk(n).split('\n').map((l) => l.trim()).filter((l, i, a) => l || (i > 0 && i < a.length - 1)).join('\n').trim()
}

export interface ImportedSong { song: SongInput; warnings: string[] }

/** Reads an OpenLyrics song (versions 0.7 to 0.9 share this structure). Honors <verseOrder> when present. */
export function parseOpenLyrics(xml: string, maxLines = 4): ImportedSong {
  const root = parseXml(xml)
  if (root.name !== 'song') throw new Error('This is not an OpenLyrics song file.')
  const warnings: string[] = []
  const props = kids(root, 'properties')[0]
  const first = (path: string[]): string => {
    let nodes: XNode[] = props ? [props] : []
    for (const p of path) nodes = nodes.flatMap((n) => kids(n, p))
    return nodes[0] ? textOf(nodes[0]).replace(/\s+/g, ' ').trim() : ''
  }
  const title = first(['titles', 'title'])
  if (!title) throw new Error('The song has no title.')
  const authors = props ? kids(props, 'authors').flatMap((a) => kids(a, 'author')).map((a) => textOf(a).trim()).filter(Boolean) : []
  const themes = props ? kids(props, 'themes').flatMap((a) => kids(a, 'theme')).map((a) => textOf(a).trim()).filter(Boolean) : []
  const titleNode = props ? kids(props, 'titles').flatMap((t) => kids(t, 'title'))[0] : undefined

  const lyrics = kids(root, 'lyrics')[0]
  if (!lyrics) throw new Error('The song has no lyrics.')
  const byName = new Map<string, SongSection>()
  const docOrder: string[] = []
  let n = 0
  // Each slide remembers which <lines> it came from, so a translation lines up even when long lines were split into slides.
  const slidesOf = (v: XNode): { body: string; from: number }[] => kids(v, 'lines').flatMap((ln, from) => {
    const text = linesText(ln)
    return text ? chunkLines(text.split('\n'), maxLines).map((c) => ({ body: c.join('\n'), from })) : []
  })
  const fromOf = new Map<string, number[]>() // section name → <lines> index of each slide
  // A song in several languages repeats each <verse name> with its own lang. The first language is the lyrics; the next one
  // becomes the second-language words of the same slides (further languages are left out, with a warning).
  const mainLang = titleNode?.attrs.lang
  const verses = kids(lyrics, 'verse')
  const langOf = (v: XNode) => v.attrs.lang ?? ''
  const firstLangOf = new Map<string, string>()
  for (const v of verses) {
    const nm = v.attrs.name
    if (nm && !firstLangOf.has(nm)) firstLangOf.set(nm, mainLang && verses.some((w) => w.attrs.name === nm && langOf(w) === mainLang) ? mainLang : langOf(v))
  }
  const extraLangs = new Set<string>()
  for (const v of verses) {
    const nm = v.attrs.name
    if (nm && langOf(v) !== firstLangOf.get(nm)) continue // a translation: read below
    const name = nm || `o${++n}`
    const slides = slidesOf(v)
    if (!slides.length) { warnings.push(`Section “${name}” had no lyrics and was skipped.`); continue }
    const { label, kind } = labelFor(name)
    byName.set(name, {
      id: `ol-${name}`, kind, label, slides: slides.map(({ body }, i) => ({ id: `ol-${name}-${i}`, body, background: null, media: null, format: null }))
    })
    fromOf.set(name, slides.map((s) => s.from))
    docOrder.push(name)
  }
  let altLang = ''
  for (const v of verses) {
    const nm = v.attrs.name
    const sec = nm ? byName.get(nm) : undefined
    if (!sec || langOf(v) === firstLangOf.get(nm as string)) continue
    if (!altLang) altLang = langOf(v)
    if (langOf(v) !== altLang) { extraLangs.add(langOf(v)); continue }
    const alt = kids(v, 'lines').map(linesText)
    const from = fromOf.get(nm as string) ?? []
    // The translation of one <lines> goes on the first slide made from it.
    sec.slides = sec.slides.map((s, i) => (alt[from[i]] && from.indexOf(from[i]) === i ? { ...s, alt: alt[from[i]] } : s))
  }
  if (extraLangs.size) warnings.push(`Only two languages are kept; ${[...extraLangs].join(', ')} ${extraLangs.size === 1 ? 'was' : 'were'} left out.`)
  if (!docOrder.length) throw new Error('The song has no lyrics.')

  const orderText = first(['verseOrder'])
  let order = docOrder
  if (orderText) {
    const wanted = orderText.split(/\s+/).filter(Boolean)
    const missing = wanted.filter((w) => !byName.has(w))
    if (missing.length) warnings.push(`Verse order mentions sections that do not exist: ${missing.join(', ')}.`)
    const valid = wanted.filter((w) => byName.has(w))
    if (valid.length) order = valid
  }
  // Repeated sections (e.g. the chorus after each verse) become their own copies with fresh ids.
  const seen = new Map<string, number>()
  const sections: SongSection[] = order.map((name) => {
    const src = byName.get(name) as SongSection
    const k = (seen.get(name) ?? 0) + 1
    seen.set(name, k)
    return { ...src, id: `${src.id}#${k}`, slides: src.slides.map((s) => ({ ...s, id: `${s.id}#${k}` })) }
  })

  return {
    warnings,
    song: {
      title: title.slice(0, 200), author: authors.join(', ').slice(0, 200), copyright: first(['copyright']).slice(0, 500),
      licenseInfo: '', ccliNumber: first(['ccliNo']).slice(0, 40), language: (titleNode?.attrs.lang ?? 'en').slice(0, 40),
      tags: themes.join(', ').slice(0, 300), background: DEFAULT_BG, backgroundMedia: null, format: { ...DEFAULT_FORMAT },
      originalImport: xml.length <= 200000 ? xml : null, sections
    }
  }
}

/** Writes OpenLyrics 0.8. Slides become separate <lines> elements; a custom section name maps to the closest standard name. */
export function toOpenLyrics(song: SongInput, appVersion = '0.1.0', modified = new Date()): string {
  const prefixOf = (kind: string) => ({ verse: 'v', chorus: 'c', bridge: 'b', 'pre-chorus': 'p', intro: 'i', ending: 'e' } as Record<string, string>)[kind] ?? 'o'
  // Identical repeated sections (e.g. the chorus after every verse) share one <verse> and repeat in <verseOrder>.
  const used = new Set<string>()
  const byContent = new Map<string, string>()
  const counters: Record<string, number> = {}
  const verses: { name: string; section: SongSection }[] = []
  const order: string[] = []
  for (const s of song.sections) {
    const key = `${s.label}\u0000${s.slides.map((x) => x.body).join('\u0001')}`
    const seen = byContent.get(key)
    if (seen) { order.push(seen); continue }
    const m = /^(verse|chorus|pre-chorus|bridge|intro|ending)\s*(\d*)$/i.exec(s.label.trim())
    let name = m ? `${prefixOf(m[1].toLowerCase())}${m[2]}` : ''
    if (!name || used.has(name)) {
      const p = prefixOf(s.kind)
      do { counters[p] = (counters[p] ?? 0) + 1; name = `${p}${counters[p]}` } while (used.has(name))
    }
    used.add(name)
    byContent.set(key, name)
    verses.push({ name, section: s })
    order.push(name)
  }
  const tags = song.tags.split(',').map((t) => t.trim()).filter(Boolean)
  // Inline chords ([G]Amazing) become OpenLyrics 0.8 chord marks so other programs keep them.
  const lines = (body: string) => body.split('\n').map((l) => escapeXml(l).replace(INLINE_CHORD, (_m, ch: string) => `<chord name="${ch}"/>`)).join('<br/>')
  const lang = song.language || 'en'
  const hasAlt = song.sections.some((s) => s.slides.some((x) => x.alt?.trim()))
  const out: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<song xmlns="${NS}" version="0.8" createdIn="CueDeck ${appVersion}" modifiedIn="CueDeck ${appVersion}" modifiedDate="${modified.toISOString().slice(0, 19)}">`,
    '  <properties>',
    `    <titles><title lang="${escapeXml(song.language || 'en')}">${escapeXml(song.title)}</title></titles>`
  ]
  if (song.author) out.push(`    <authors><author>${escapeXml(song.author)}</author></authors>`)
  if (song.copyright) out.push(`    <copyright>${escapeXml(song.copyright)}</copyright>`)
  if (song.ccliNumber) out.push(`    <ccliNo>${escapeXml(song.ccliNumber)}</ccliNo>`)
  out.push(`    <verseOrder>${order.join(' ')}</verseOrder>`)
  if (tags.length) out.push(`    <themes>${tags.map((t) => `<theme>${escapeXml(t)}</theme>`).join('')}</themes>`)
  out.push('  </properties>', '  <lyrics>')
  for (const { name, section } of verses) {
    out.push(`    <verse name="${name}"${hasAlt ? ` lang="${escapeXml(lang)}"` : ''}>`)
    for (const sl of section.slides) out.push(`      <lines>${lines(sl.body)}</lines>`)
    out.push('    </verse>')
    if (section.slides.some((x) => x.alt?.trim())) {
      // The second language as its own <verse>, slide for slide ("und": the language was not recorded).
      out.push(`    <verse name="${name}" lang="und">`)
      for (const sl of section.slides) out.push(`      <lines>${lines(sl.alt ?? '')}</lines>`)
      out.push('    </verse>')
    }
  }
  out.push('  </lyrics>', '</song>', '')
  return out.join('\n')
}
