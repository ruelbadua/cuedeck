/**
 * ProPresenter 7 songs (.pro). The file is a protocol-buffers message (rv.data.Presentation); the words of each text box are RTF.
 * This reads only what a song needs, by the field numbers of the published ProPresenter 7 schema:
 *   Presentation: 3 name, 10 selected arrangement, 11 arrangements, 12 cue groups, 13 cues, 14 CCLI
 *   CueGroup: 1 group { 1 uuid, 2 name }, 2 cue uuids      Cue: 1 uuid, then the slide somewhere inside (text boxes hold RTF)
 *   Arrangement: 1 uuid, 2 name, 3 group uuids             UUID: 1 string
 *   CCLI: 1 author, 2 artist credits, 3 song title, 4 publisher, 5 copyright year, 6 song number
 * When a file does not match that layout, every RTF text in the file is read in order instead (with a warning), so the words
 * still come across. No code from the file runs; sizes and nesting are bounded.
 */
import { rtfToText, songFromForeignText, type ForeignSong } from './foreignSongs'

type Field = { no: number; wire: number; int?: number; bytes?: Uint8Array }

const MAX_DEPTH = 24

/** One level of a protobuf message, or null when the bytes are not a well-formed message. */
export function readMessage(b: Uint8Array): Field[] | null {
  const out: Field[] = []
  let i = 0
  const varint = (): number | null => {
    let v = 0, mul = 1
    for (let k = 0; k < 10; k++) {
      if (i >= b.length) return null
      const x = b[i++]
      v += (x & 0x7f) * mul
      if (!(x & 0x80)) return v
      mul *= 128
    }
    return null
  }
  while (i < b.length) {
    const key = varint()
    if (key === null) return null
    const no = Math.floor(key / 8), wire = key % 8
    if (no < 1) return null
    if (wire === 0) { const v = varint(); if (v === null) return null; out.push({ no, wire, int: v }) }
    else if (wire === 1) { if (i + 8 > b.length) return null; i += 8; out.push({ no, wire }) }
    else if (wire === 5) { if (i + 4 > b.length) return null; i += 4; out.push({ no, wire }) }
    else if (wire === 2) {
      const len = varint()
      if (len === null || i + len > b.length) return null
      out.push({ no, wire, bytes: b.subarray(i, i + len) }); i += len
    } else return null
  }
  return out
}

const utf8 = new TextDecoder('utf-8')
const str = (f: Field | undefined): string => (f?.bytes ? utf8.decode(f.bytes) : '')
const sub = (f: Field | undefined): Field[] => (f?.bytes ? readMessage(f.bytes) ?? [] : [])
const get = (m: Field[], no: number): Field | undefined => m.find((f) => f.no === no)
const all = (m: Field[], no: number): Field[] => m.filter((f) => f.no === no)
const uuidOf = (f: Field | undefined): string => str(get(sub(f), 1)).toUpperCase()

const isRtf = (b: Uint8Array): boolean => b.length > 6 && b[0] === 0x7b && b[1] === 0x5c && b[2] === 0x72 && b[3] === 0x74 && b[4] === 0x66 // "{\rtf"

/** Every RTF text inside a message, depth first in file order. */
function rtfTexts(b: Uint8Array, depth = 0, out: string[] = []): string[] {
  if (depth > MAX_DEPTH) return out
  const m = readMessage(b)
  if (!m) return out
  for (const f of m) {
    if (!f.bytes) continue
    if (isRtf(f.bytes)) {
      // RTF is 7-bit text with escapes; Latin-1 keeps any stray byte as one character.
      const t = rtfToText(Array.from(f.bytes, (c) => String.fromCharCode(c)).join('')).replace(/\r\n?/g, '\n').replace(/\u2028|\u2029/g, '\n').trim()
      if (t) out.push(t)
    } else if (f.bytes.length > 1) rtfTexts(f.bytes, depth + 1, out)
  }
  return out
}

/** A ProPresenter 7 song as the same text the other importers make: `[Verse 1]` headings, blank lines between slides. */
export function parsePro7(bytes: Uint8Array, fileTitle: string, maxLines = 4): ForeignSong {
  const top = readMessage(bytes)
  if (!top || !top.length) throw new Error('This is not a ProPresenter 7 file.')
  const warnings: string[] = []
  // Cues (slides) by id, with their words.
  const cueText = new Map<string, string>()
  for (const c of all(top, 13)) {
    const m = sub(c)
    const id = uuidOf(get(m, 1))
    if (id) cueText.set(id, rtfTexts(c.bytes as Uint8Array).join('\n'))
  }
  // Groups ("Verse 1", "Chorus") and the cues in each.
  const groups = new Map<string, { name: string; cues: string[] }>()
  const groupOrder: string[] = []
  for (const g of all(top, 12)) {
    const m = sub(g)
    const info = sub(get(m, 1))
    const id = str(get(get(info, 1) ? sub(get(info, 1)) : [], 1)).toUpperCase() || `g${groupOrder.length}`
    groups.set(id, { name: str(get(info, 2)).trim() || 'Verse', cues: all(m, 2).map(uuidOf).filter(Boolean) })
    groupOrder.push(id)
  }
  // The selected arrangement (or the first one) decides the order and repeats; otherwise the groups in file order.
  const arrangements = all(top, 11).map((a) => { const m = sub(a); return { id: uuidOf(get(m, 1)), name: str(get(m, 2)), groups: all(m, 3).map(uuidOf) } })
  const selected = uuidOf(get(top, 10))
  const arr = arrangements.find((a) => a.id && a.id === selected) ?? arrangements[0]
  const order = arr && arr.groups.some((g) => groups.has(g)) ? arr.groups.filter((g) => groups.has(g)) : groupOrder
  if (arr && order !== groupOrder) warnings.push(`Arranged as “${arr.name || 'the selected arrangement'}”.`)

  const parts: string[] = []
  let blank = 0
  for (const gid of order) {
    const g = groups.get(gid)
    if (!g) continue
    const texts = g.cues.map((c) => cueText.get(c) ?? '').filter((t) => { if (!t.trim()) blank++; return !!t.trim() })
    if (texts.length) parts.push(`[${g.name.replace(/[[\]]/g, '').slice(0, 40)}]\n${texts.join('\n\n')}`)
  }
  let lyrics = parts.join('\n\n')
  if (!lyrics.trim()) {
    const loose = rtfTexts(bytes)
    if (!loose.length) throw new Error('No words were found in this ProPresenter 7 file.')
    lyrics = loose.join('\n\n')
    warnings.push('The slide groups could not be read, so the words come in file order without section names. Check them before importing.')
  } else if (blank) warnings.push(`${blank} slide${blank === 1 ? ' has' : 's have'} no words (pictures or blank slides) and ${blank === 1 ? 'was' : 'were'} left out.`)

  const ccli = sub(get(top, 14))
  const year = get(ccli, 5)?.int ?? 0
  const publisher = str(get(ccli, 4)).trim()
  const number = get(ccli, 6)?.int ?? 0
  const title = str(get(ccli, 3)).trim() || str(get(top, 3)).trim() || fileTitle
  return {
    song: songFromForeignText(title, lyrics, {
      author: (str(get(ccli, 2)) || str(get(ccli, 1))).split('|').map((x) => x.trim()).filter(Boolean).join(', '),
      copyright: year || publisher ? `© ${[year || '', publisher].filter(Boolean).join(' ')}` : '',
      ccliNumber: number ? String(number) : ''
    }, maxLines, lyrics),
    warnings
  }
}
