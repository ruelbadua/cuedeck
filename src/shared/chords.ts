/**
 * Chords and Nashville numbers.
 *
 * Chords live inline in a slide's text in ChordPro style: `[G]Amazing [C]grace`. A line that is only
 * `[Label]` is still a section header (see lyrics.ts), so chords never collide with headers unless a
 * line holds a single chord and nothing else.
 *
 * Everything here is pure: transposing or converting returns new text and never touches the original song.
 * A minor key is read through its relative major for Nashville numbers (in Em, G is 1 and Em is 6m).
 */

const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']
const LETTER: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
const DEGREES = ['1', 'b2', '2', 'b3', '3', '4', 'b5', '5', 'b6', '6', 'b7', '7']
const DEGREE_INDEX: Record<string, number> = { '1': 0, '2': 2, '3': 4, '4': 5, '5': 7, '6': 9, '7': 11 }

/**
 * What may follow a chord's root: maj, min, dim, aug, sus, add, m, M, digits, # b + ° ø ( ) , - and nothing else. That keeps
 * a section label like [Chorus] or [Bridge], which also starts with A–G, from being read as a chord.
 */
const QUALITY = String.raw`(?:maj|min|dim|aug|sus|add|[mM0-9#b+°ø(),\-])*`

/** An inline chord: `[` root, accidental, quality, optional slash bass `]`. */
export const INLINE_CHORD = new RegExp(String.raw`\[([A-G][#b]?${QUALITY}(?:\/[A-G][#b]?)?)\]`, 'g')

export interface ParsedChord { root: number; quality: string; bass: number | null }
export type ChordMode = 'letters' | 'numbers'

const mod12 = (n: number) => ((n % 12) + 12) % 12

function noteIndex(text: string): number | null {
  const m = /^([A-G])([#b]?)$/.exec(text)
  if (!m) return null
  return mod12(LETTER[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0))
}

export function parseChord(token: string): ParsedChord | null {
  const m = new RegExp(String.raw`^([A-G][#b]?)(${QUALITY})(?:\/([A-G][#b]?))?$`).exec(token.trim())
  if (!m) return null
  const root = noteIndex(m[1])
  if (root === null) return null
  const bass = m[3] ? noteIndex(m[3]) : null
  return { root, quality: m[2], bass }
}

/** The key's tonic as a pitch class and whether it is minor. "Em" -> { tonic: 4, minor: true }. */
export function parseKey(key: string): { tonic: number; minor: boolean } | null {
  const m = /^([A-G][#b]?)(m|min|minor)?$/.exec(key.trim())
  if (!m) return null
  const tonic = noteIndex(m[1])
  return tonic === null ? null : { tonic, minor: !!m[2] }
}

const FLAT_KEYS_MAJOR = new Set([5, 10, 3, 8, 1, 6]) // F Bb Eb Ab Db Gb

/** Flats or sharps for a key: F, Bb, Eb, Ab, Db, Gb and their relative minors use flats. */
export function preferFlats(key: string): boolean {
  const k = parseKey(key)
  if (!k) return false
  return FLAT_KEYS_MAJOR.has(k.minor ? mod12(k.tonic + 3) : k.tonic)
}

const name = (pc: number, flats: boolean) => (flats ? FLATS : SHARPS)[mod12(pc)]

function format(c: ParsedChord, shift: number, flats: boolean): string {
  return name(c.root + shift, flats) + c.quality + (c.bass !== null ? '/' + name(c.bass + shift, flats) : '')
}

export function transposeChord(token: string, semitones: number, flats = false): string {
  const c = parseChord(token)
  return c ? format(c, Math.round(semitones), flats) : token
}

/** Semitones to go from one key to another (0..11, upward). Returns null if either key is unreadable. */
export function semitonesBetween(from: string, to: string): number | null {
  const a = parseKey(from), b = parseKey(to)
  return a && b ? mod12(b.tonic - a.tonic) : null
}

/** Transposes every inline chord. Text outside chords is untouched. */
export function transposeText(text: string, semitones: number, flats = false): string {
  return text.replace(INLINE_CHORD, (_m, ch: string) => `[${transposeChord(ch, semitones, flats)}]`)
}

/** The tonic used for numbering: a minor key counts from its relative major. */
function numberingTonic(key: string): number | null {
  const k = parseKey(key)
  return k ? (k.minor ? mod12(k.tonic + 3) : k.tonic) : null
}

export function toNashville(token: string, key: string): string {
  const tonic = numberingTonic(key)
  const c = parseChord(token)
  if (tonic === null || !c) return token
  const deg = (pc: number) => DEGREES[mod12(pc - tonic)]
  return deg(c.root) + c.quality + (c.bass !== null ? '/' + deg(c.bass) : '')
}

export function parseNashville(token: string): { root: number; quality: string; bass: number | null } | null {
  const m = /^([b#]?)([1-7])([^/]*)(?:\/([b#]?)([1-7]))?$/.exec(token.trim())
  if (!m) return null
  const pc = (acc: string, d: string) => mod12(DEGREE_INDEX[d] + (acc === '#' ? 1 : acc === 'b' ? -1 : 0))
  return { root: pc(m[1], m[2]), quality: m[3], bass: m[5] ? pc(m[4], m[5]) : null }
}

export function fromNashville(token: string, key: string, flats = preferFlats(key)): string {
  const tonic = numberingTonic(key)
  const n = parseNashville(token)
  if (tonic === null || !n) return token
  return format({ root: n.root, quality: n.quality, bass: n.bass }, tonic, flats)
}

/** Rewrites inline chords as letters or Nashville numbers. Already-matching tokens are left alone. */
export function convertText(text: string, mode: ChordMode, key: string): string {
  return text.replace(/\[([^\][\s]+)\]/g, (whole, ch: string) => {
    if (mode === 'numbers') return parseChord(ch) ? `[${toNashville(ch, key)}]` : whole
    return parseNashville(ch) && !parseChord(ch) ? `[${fromNashville(ch, key)}]` : whole
  })
}

/** Slide text without chords: what the audience and the projector see. */
export function stripChords(text: string): string {
  return text.replace(INLINE_CHORD, '').replace(/\[[1-7b#][^\][\s]*\]/g, (m) => (parseNashville(m.slice(1, -1)) ? '' : m))
}

export function hasChords(text: string): boolean {
  INLINE_CHORD.lastIndex = 0
  const found = INLINE_CHORD.test(text)
  INLINE_CHORD.lastIndex = 0
  return found
}

/** A chord written as letters (`[G]`) or as a Nashville number (`[4]`, `[b7]`, `[5/7]`). */
const INLINE_ANY = new RegExp(String.raw`\[([A-G][#b]?${QUALITY}(?:\/[A-G][#b]?)?|[b#]?[1-7]${QUALITY}(?:\/[b#]?[1-7])?)\]`, 'g')

/** One line of text split into a chord row and a lyric row, aligned for a monospace or stage display. */
export function chordRows(line: string): { chords: string; lyrics: string } {
  let chords = '', lyrics = ''
  let last = 0
  line.replace(INLINE_ANY, (m: string, ch: string, offset: number) => {
    lyrics += line.slice(last, offset)
    last = offset + m.length
    if (chords.length > lyrics.length) lyrics = lyrics.padEnd(chords.length + 1) // chord would overlap the previous one
    chords = chords.padEnd(lyrics.length) + ch
    return m
  })
  lyrics += line.slice(last)
  return { chords: chords.trimEnd(), lyrics }
}

/** A whole slide as alternating chord/lyric rows; lines without chords produce no chord row. */
export function chordSheet(text: string): { chords: string | null; lyrics: string }[] {
  return text.split('\n').map((l) => {
    const r = chordRows(l)
    return { chords: r.chords ? r.chords : null, lyrics: r.lyrics }
  })
}

/** The chord sheet as plain monospace text: a chord row above each lyric line that has chords. */
export function sheetText(text: string): string {
  return chordSheet(text).flatMap((r) => (r.chords ? [r.chords, r.lyrics] : [r.lyrics])).join('\n')
}

// ---------- Editing one line of a chord sheet ----------

export interface ChordLine { text: string; chords: { at: number; chord: string }[] }

/** Splits `[G]Amazing [C]grace` into the plain words and where each chord sits (a position in the plain words). */
export function parseLine(line: string): ChordLine {
  let text = '', last = 0
  const chords: { at: number; chord: string }[] = []
  line.replace(INLINE_ANY, (m: string, ch: string, offset: number) => {
    text += line.slice(last, offset)
    last = offset + m.length
    const at = text.length
    const i = chords.findIndex((c) => c.at === at)
    if (i >= 0) chords[i] = { at, chord: ch } // two chords in the same spot: the later one wins
    else chords.push({ at, chord: ch })
    return m
  })
  return { text: text + line.slice(last), chords }
}

export function buildLine(l: ChordLine): string {
  const sorted = [...l.chords].sort((a, b) => a.at - b.at)
  let out = '', pos = 0
  for (const c of sorted) {
    const at = Math.min(Math.max(0, c.at), l.text.length)
    out += l.text.slice(pos, at) + `[${c.chord}]`
    pos = at
  }
  return out + l.text.slice(pos)
}

/** Puts a chord before the character at `at` (a position in the plain words). A chord already there is replaced. */
export function insertChordAt(line: string, at: number, chord: string): string {
  const l = parseLine(line)
  return buildLine({ text: l.text, chords: [...l.chords.filter((c) => c.at !== at), { at, chord }] })
}

export function removeChordAt(line: string, at: number): string {
  const l = parseLine(line)
  return buildLine({ text: l.text, chords: l.chords.filter((c) => c.at !== at) })
}

const QUALITIES = ['', 'm', 'm', '', '', 'm', 'dim']
const SCALE = [0, 2, 4, 5, 7, 9, 11]

/** The seven chords that belong to a key, as letters: in G they are G, Am, Bm, C, D, Em, F#dim. A minor key uses its relative major. */
export function diatonicChords(key: string): string[] {
  const k = parseKey(key)
  if (!k) return []
  const tonic = k.minor ? mod12(k.tonic + 3) : k.tonic
  const flats = preferFlats(key)
  return SCALE.map((s, i) => name(tonic + s, flats) + QUALITIES[i])
}

/** The new key after moving up `semitones` (spelled as the song's service view shows it), and whether chords should be spelled with flats. Without a key, sharps. (See `transposeKey` for the editor's list spelling.) */
export function transposeKeyFlats(key: string, semitones: number): { key: string; flats: boolean } {
  if (!key || !parseKey(key)) return { key: '', flats: false }
  const sharp = transposeChord(key, semitones, false)
  return preferFlats(sharp) ? { key: transposeChord(key, semitones, true), flats: true } : { key: sharp, flats: false }
}

// ---------- Stage chords and the chord editor ----------

/** Per-song chord settings. All optional: a song with none of them behaves as before (no chords on stage). */
export interface SongChordSettings { key?: string; stageKey?: string; chordMode?: ChordMode }

export const CHORD_KEYS: readonly string[] = [
  'C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B',
  'Cm', 'C#m', 'Dm', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'G#m', 'Am', 'Bbm', 'Bm'
]

/** True when the text holds any chord, written as letters (`[G]`) or as Nashville numbers (`[1]`). */
export const hasAnyChords = (text: string): boolean => stripChords(text) !== text

/** The chord row sits directly above its lyric row, and a line with no chords has just its lyric row. Spaces keep the columns aligned. */
export function renderChordSheet(text: string): string {
  return chordSheet(text).map((r) => (r.chords !== null ? `${r.chords}\n${r.lyrics}` : r.lyrics)).join('\n')
}

/**
 * What the stage should show for a slide's chords: the written chords moved to the key the band plays in, and written as
 * letters or numbers. Returns '' when the slide has no chords. Numbers written in the song are read in the song's key.
 */
export function stageChordText(body: string, s: SongChordSettings): string {
  if (!hasAnyChords(body)) return ''
  let t = body
  const written = s.key ? parseKey(s.key) : null
  if (written) t = convertText(t, 'letters', s.key as string) // numbers in the song become letters in its own key
  const play = s.stageKey && parseKey(s.stageKey) ? s.stageKey : s.key ?? ''
  const semis = written && play ? semitonesBetween(s.key as string, play) : null
  if (semis) t = transposeText(t, semis, preferFlats(play))
  if (s.chordMode === 'numbers' && parseKey(play)) t = convertText(t, 'numbers', play)
  return renderChordSheet(t)
}

/** `{ chords }` for a song slide that has chords, or nothing. Spread into the slide it belongs to. */
export const slideChords = (body: string, s: SongChordSettings): { chords?: string } => {
  const t = stageChordText(body, s)
  return t ? { chords: t } : {}
}

/** A song slide's chords as the band plays them: inline letters, moved to the stage key and then to this service's transpose. */
export interface PlayedChords { chords: string; chordKey: string }

/**
 * The chords of one song slide as the stage should receive them (still inline, like `[G]Amazing`): numbers written in the song
 * become letters in its own key, the written key moves to the key the band plays in (`stageKey`), and a service's `transpose`
 * (half steps, for this service only) is applied on top. `chordKey` is the key the chords are now in ('' when the song has none).
 * Returns null when the slide has no chords. The stored song is never changed.
 */
export function playedChords(body: string, s: SongChordSettings, transpose = 0): PlayedChords | null {
  if (!hasAnyChords(body)) return null
  let t = body
  const written = s.key && parseKey(s.key) ? s.key : ''
  if (written) t = convertText(t, 'letters', written)
  let play = written
  if (written && s.stageKey && parseKey(s.stageKey)) {
    play = s.stageKey
    const semis = semitonesBetween(written, play)
    if (semis) t = transposeText(t, semis, preferFlats(play))
  }
  if (transpose) {
    const moved = play ? transposeKeyFlats(play, transpose) : { key: '', flats: false }
    t = transposeText(t, transpose, moved.flats)
    play = moved.key
  }
  return { chords: t, chordKey: play }
}

/** The seven chords of a key, for the editor's palette: C → C Dm Em F G Am Bdim; Em → Em F#dim G Am Bm C D. */
export function keyChords(key: string): string[] {
  const k = parseKey(key)
  if (!k) return []
  const flats = preferFlats(key)
  const steps = k.minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11]
  const quality = k.minor ? ['m', 'dim', '', 'm', 'm', '', ''] : ['', 'm', 'm', '', '', 'm', 'dim']
  return steps.map((st, i) => name(k.tonic + st, flats) + quality[i])
}

const MAJOR_KEYS = CHORD_KEYS.slice(0, 12)
const MINOR_KEYS = CHORD_KEYS.slice(12)

/** A key written the way the editor lists it (Db → C#, A#m → Bbm), or '' if it cannot be read. */
export function canonicalKey(key: string): string {
  const k = parseKey(key)
  return k ? (k.minor ? MINOR_KEYS : MAJOR_KEYS)[k.tonic] : ''
}

/** The key written for a transposed song: Em up 2 semitones is F#m. Unreadable keys come back unchanged. */
export function transposeKey(key: string, semitones: number): string {
  const k = parseKey(key)
  if (!k) return key
  return (k.minor ? MINOR_KEYS : MAJOR_KEYS)[mod12(k.tonic + Math.round(semitones))]
}

/**
 * A best guess at a song's key from its chords, for when nobody typed one: the key whose seven chords cover the most of
 * what is played, with a nudge for songs that start or end on the tonic. Returns null when there are no letter chords.
 */
export function guessKey(text: string): string | null {
  const found: ParsedChord[] = []
  text.replace(INLINE_CHORD, (_m, ch: string) => { const c = parseChord(ch); if (c) found.push(c); return _m })
  if (found.length === 0) return null
  const first = found[0], last = found[found.length - 1]
  let best: { key: string; score: number } | null = null
  for (const key of CHORD_KEYS) {
    const k = parseKey(key)
    if (!k) continue
    const steps = k.minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11]
    const minorQ = k.minor ? [true, false, false, true, true, false, false] : [false, true, true, false, false, true, false]
    let score = 0
    for (const c of found) {
      const i = steps.findIndex((st) => mod12(k.tonic + st) === c.root)
      if (i < 0) continue
      const isMinor = /^m(?!aj)/.test(c.quality)
      score += isMinor === minorQ[i] ? 2 : 1 // right note and right kind of chord counts more than the right note alone
    }
    if (first.root === k.tonic && /^m(?!aj)/.test(first.quality) === k.minor) score += 2
    if (last.root === k.tonic && /^m(?!aj)/.test(last.quality) === k.minor) score += 3
    if (!best || score > best.score) best = { key, score }
  }
  return best ? best.key : null
}
