/**
 * Songs from other programs: CCLI SongSelect (.txt lyrics download and the older .usr file) and ProPresenter 6 (.pro6).
 * Each reader turns the file into a SongInput the normal import review shows. Pure functions, so they can be tested.
 *
 * ProPresenter 7 (.pro) files are read by pro7.ts.
 */
import { DEFAULT_FORMAT } from './format'
import { buildSections, parseLyrics } from './lyrics'
import { parseXml, type XNode } from './xml'
import type { SongInput } from './types'

export interface ForeignSong { song: SongInput; warnings: string[] }

const MAX_TITLE = 200
const clip = (s: string, n: number): string => s.replace(/\s+/g, ' ').trim().slice(0, n)

/** A song from another program's words (`[Verse 1]` headings) and details. */
export function songFromForeignText(title: string, lyrics: string, meta: Partial<Pick<SongInput, 'author' | 'copyright' | 'ccliNumber' | 'key' | 'tags' | 'licenseInfo'>>, maxLines: number, original: string): SongInput {
  let n = 0
  const sections = buildSections(parseLyrics(lyrics, maxLines), () => `imp-${++n}`)
  if (!sections.some((s) => s.slides.some((x) => x.body.trim()))) throw new Error('The file has no lyrics.')
  return {
    title: clip(title, MAX_TITLE) || 'Untitled', author: clip(meta.author ?? '', 500), copyright: clip(meta.copyright ?? '', 500),
    licenseInfo: clip(meta.licenseInfo ?? '', 500), ccliNumber: clip(meta.ccliNumber ?? '', 40), language: 'en', tags: clip(meta.tags ?? '', 300),
    ...(meta.key ? { key: meta.key } : {}),
    background: '#14233f', backgroundMedia: null, format: { ...DEFAULT_FORMAT }, originalImport: original.length <= 200000 ? original : null, sections
  }
}

/** Section names SongSelect and ProPresenter use, including ones the lyric parser does not know by itself (Misc, Vamp, Turnaround…). */
const SECTION_LINE = /^(verse|chorus|refrain|pre[\s-]?chorus|bridge|tag|intro|ending|outro|interlude|instrumental|misc|vamp|turnaround|coda|channel|breakdown|post[\s-]?chorus)(\s*\d+[a-z]?)?\s*:?$/i
const KEY = /^[A-G](#|b)?m?$/

const stripBom = (s: string): string => s.replace(/^﻿/, '')

// ---------- SongSelect lyrics download (.txt) ----------

/** True when a text file looks like a SongSelect download (it ends with the CCLI footer). */
export const isSongSelectText = (text: string): boolean => /^\s*CCLI Song\s*#\s*\d+/im.test(text)

/**
 * The SongSelect text layout: the title, a blank line, sections that each start with a name ("Verse 1", "Chorus"), and a footer:
 *   CCLI Song # 4768151 / authors separated by | / © year publisher / For use solely with the SongSelect Terms of Use… / CCLI License # …
 */
export function parseSongSelectText(raw: string, maxLines = 4): ForeignSong {
  const text = stripBom(raw).replace(/\r\n?/g, '\n')
  const lines = text.split('\n')
  const warnings: string[] = []
  const first = lines.findIndex((l) => l.trim())
  if (first < 0) throw new Error('The file is empty.')
  const title = lines[first].trim()
  const footerAt = lines.findIndex((l, i) => i > first && /^\s*CCLI Song\s*#/i.test(l))
  const body = lines.slice(first + 1, footerAt < 0 ? undefined : footerAt)
  const footer = footerAt < 0 ? [] : lines.slice(footerAt).map((l) => l.trim()).filter(Boolean)
  const ccliNumber = /CCLI Song\s*#\s*(\d+)/i.exec(footer[0] ?? '')?.[1] ?? ''
  let author = ''
  let copyright = ''
  for (const l of footer.slice(1)) {
    if (/^(For use solely|CCLI License|Note:|All rights reserved)/i.test(l)) continue
    if (/^(©|\(c\)|copyright)/i.test(l)) copyright = copyright || l.replace(/^(\(c\)|copyright)\s*/i, '© ')
    else if (!author) author = l.split('|').map((x) => x.trim()).filter(Boolean).join(', ')
  }
  // A section name on its own line becomes a [header] so the lyric parser never mistakes it for words.
  const lyrics = body.map((l) => (SECTION_LINE.test(l.trim()) ? `[${l.trim().replace(/:$/, '')}]` : l)).join('\n')
  if (!ccliNumber) warnings.push('No CCLI song number was found in the file.')
  return { song: songFromForeignText(title, lyrics, { author, copyright, ccliNumber }, maxLines, raw), warnings }
}

// ---------- SongSelect .usr ----------

/** The older SongSelect "USR" file: an INI-like file with Fields= and Words= lists separated by /t and lines by /n. */
export function parseSongSelectUsr(raw: string, maxLines = 4): ForeignSong {
  const text = stripBom(raw).replace(/\r\n?/g, '\n')
  if (!/^\s*\[File\]/i.test(text) && !/^\s*Title=/im.test(text)) throw new Error('This is not a SongSelect .usr file.')
  const field = (name: string): string => {
    const m = new RegExp(`^${name}=(.*)$`, 'im').exec(text)
    return m ? m[1].trim() : ''
  }
  const warnings: string[] = []
  const title = field('Title')
  if (!title) throw new Error('The .usr file has no title.')
  const ccliNumber = /^\[S\s*A?(\d+)\]/im.exec(text)?.[1] ?? ''
  const names = field('Fields').split('/t')
  const words = field('Words').split('/t')
  if (!field('Words')) throw new Error('The .usr file has no words.')
  const parts: string[] = []
  words.forEach((w, i) => {
    const name = (names[i] ?? '').trim() || `Verse ${i + 1}`
    // Lines are separated by /n; a blank line inside a section is a new slide.
    const body = w.split('/n').map((l) => l.replace(/\s+$/, '')).join('\n').trim()
    if (body) parts.push(`[${name.replace(/[[\]]/g, '')}]\n${body}`)
  })
  if (names.length !== words.length) warnings.push('The number of section names and sections differ; check the section names.')
  const key = field('Keys').split(/[/,\s]/)[0] ?? ''
  const admin = field('Admin')
  const copyright = field('Copyright')
  return {
    song: songFromForeignText(title, parts.join('\n\n'), {
      author: field('Author').split('|').map((x) => x.trim()).filter(Boolean).join(', '),
      copyright: copyright ? `${/^©/.test(copyright) ? '' : '© '}${copyright}${admin ? ` (Admin. by ${admin})` : ''}` : '',
      ccliNumber, key: KEY.test(key) ? key : '', tags: field('Themes').split('/t').map((x) => x.trim()).filter(Boolean).join(', ')
    }, maxLines, raw),
    warnings
  }
}

// ---------- ProPresenter 6 (.pro6) ----------

const decodeBase64 = (b64: string): string => {
  const bin = atob(b64.replace(/\s+/g, ''))
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0))
  return new TextDecoder('utf-8').decode(bytes)
}

/** Plain text out of RTF (the older ProPresenter text store): control words removed, \uN escapes and \'hh bytes decoded. */
export function rtfToText(rtf: string): string {
  let out = ''
  let depth = 0
  const skipAt: number[] = [] // group depths whose content is not text (font tables, colour tables…)
  for (let i = 0; i < rtf.length; i++) {
    const c = rtf[i]
    if (c === '{') { depth++; continue }
    if (c === '}') { if (skipAt[skipAt.length - 1] === depth) skipAt.pop(); depth--; continue }
    if (c === '\\') {
      const next = rtf[i + 1]
      if (next === '\\' || next === '{' || next === '}') { if (!skipAt.length) out += next; i++; continue }
      if (next === "'") { if (!skipAt.length) out += String.fromCharCode(parseInt(rtf.slice(i + 2, i + 4), 16)); i += 3; continue }
      if (next === '*') { skipAt.push(depth); i++; continue }
      const m = /^([a-zA-Z]+)(-?\d+)? ?/.exec(rtf.slice(i + 1))
      if (!m) { i++; continue }
      i += m[0].length
      const word = m[1]
      if (['fonttbl', 'colortbl', 'stylesheet', 'info', 'expandedcolortbl', 'pict'].includes(word)) skipAt.push(depth)
      else if (!skipAt.length) {
        if (word === 'par' || word === 'line') out += '\n'
        else if (word === 'tab') out += '\t'
        else if (word === 'u' && m[2]) { out += String.fromCharCode((Number(m[2]) + 65536) % 65536); if (rtf[i + 1] === '?') i++ }
      }
      continue
    }
    if (c === '\n' || c === '\r') continue
    if (!skipAt.length && depth > 0) out += c
  }
  return out.replace(/[ \t]+\n/g, '\n').trim()
}

const deep = (n: XNode, name: string, out: XNode[] = []): XNode[] => {
  for (const c of n.children) if (typeof c !== 'string') { if (c.name === name) out.push(c); deep(c, name, out) }
  return out
}
const byIvar = (n: XNode, ivar: string): XNode | undefined =>
  n.children.find((c): c is XNode => typeof c !== 'string' && c.attrs.rvXMLIvarName === ivar)
const textContent = (n: XNode): string => n.children.map((c) => (typeof c === 'string' ? c : textContent(c))).join('')

/** The words of one ProPresenter text box: PlainText (newer files), else the RTF. */
function slideText(el: XNode): string {
  for (const ivar of ['PlainText', 'RTFData']) {
    const node = byIvar(el, ivar)
    const b64 = node ? textContent(node).trim() : ''
    if (!b64) continue
    try {
      const raw = decodeBase64(b64)
      const t = ivar === 'RTFData' ? rtfToText(raw) : raw
      if (t.trim()) return t.replace(/\r\n?/g, '\n').replace(/\u2028|\u2029/g, '\n').trim()
    } catch { /* try the next store */ }
  }
  return ''
}

/** ProPresenter 6: slide groups ("Verse 1", "Chorus") hold slides; each slide's text boxes hold the words. */
export function parsePro6(xml: string, fileTitle: string, maxLines = 4): ForeignSong {
  const root = parseXml(stripBom(xml))
  const doc = root.name === 'RVPresentationDocument' ? root : deep(root, 'RVPresentationDocument')[0]
  if (!doc) throw new Error('This is not a ProPresenter 6 file.')
  const warnings: string[] = []
  const a = doc.attrs
  const groups = deep(doc, 'RVSlideGrouping')
  const parts: string[] = []
  let skipped = 0
  for (const g of groups) {
    const slides = deep(g, 'RVDisplaySlide').filter((s) => s.attrs.enabled !== 'false')
    const texts = slides.map((s) => deep(s, 'RVTextElement').map(slideText).filter(Boolean).join('\n')).filter(Boolean)
    skipped += slides.length - texts.length
    if (texts.length) parts.push(`[${(g.attrs.name || 'Verse').replace(/[[\]]/g, '').slice(0, 40)}]\n${texts.join('\n\n')}`)
  }
  if (!parts.length) throw new Error('No words were found in this ProPresenter file.')
  if (skipped) warnings.push(`${skipped} slide${skipped === 1 ? ' has' : 's have'} no words (pictures or blank slides) and ${skipped === 1 ? 'was' : 'were'} left out.`)
  const year = a.CCLICopyrightYear && a.CCLICopyrightYear !== '0' ? a.CCLICopyrightYear : ''
  const publisher = a.CCLIPublisher ?? ''
  const title = a.CCLISongTitle || fileTitle
  return {
    song: songFromForeignText(title, parts.join('\n\n'), {
      author: (a.CCLIArtistCredits || a.CCLIAuthor || '').split('|').map((x) => x.trim()).filter(Boolean).join(', '),
      copyright: year || publisher ? `© ${[year, publisher].filter(Boolean).join(' ')}` : '',
      ccliNumber: a.CCLISongNumber && a.CCLISongNumber !== '0' ? a.CCLISongNumber : ''
    }, maxLines, xml),
    warnings
  }
}

