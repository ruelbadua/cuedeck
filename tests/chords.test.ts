import { describe, expect, it } from 'vitest'
import {
  canonicalKey,
  chordRows,
  chordSheet,
  convertText,
  fromNashville,
  guessKey,
  hasAnyChords,
  hasChords,
  keyChords,
  parseChord,
  preferFlats,
  renderChordSheet,
  semitonesBetween,
  slideChords,
  stageChordText,
  stripChords,
  toNashville,
  transposeChord,
  transposeKey,
  transposeText,
  buildLine,
  diatonicChords,
  insertChordAt,
  parseLine,
  removeChordAt,
  transposeKeyFlats
  , playedChords
} from '../src/shared/chords'

describe('chords', () => {
  it('parses roots, qualities and slash bass', () => {
    expect(parseChord('F#m7')).toEqual({ root: 6, quality: 'm7', bass: null })
    expect(parseChord('D/F#')).toEqual({ root: 2, quality: '', bass: 6 })
    expect(parseChord('Hello')).toBeNull()
  })
  it('transposes and keeps quality and bass', () => {
    expect(transposeChord('G', 2)).toBe('A')
    expect(transposeChord('Em7', 5)).toBe('Am7')
    expect(transposeChord('D/F#', 2)).toBe('E/G#')
    expect(transposeChord('C', 1, true)).toBe('Db')
    expect(transposeChord('C', -1)).toBe('B')
  })
  it('transposes text without touching lyrics or section headers', () => {
    const t = '[Verse 1]\n[G]Amazing [C]grace [D/F#]how'
    expect(transposeText(t, 2)).toBe('[Verse 1]\n[A]Amazing [D]grace [E/G#]how')
  })
  it('finds the shift between keys and picks flats for flat keys', () => {
    expect(semitonesBetween('G', 'A')).toBe(2)
    expect(semitonesBetween('G', 'Bb')).toBe(3)
    expect(semitonesBetween('G', 'H')).toBeNull()
    expect(preferFlats('F')).toBe(true)
    expect(preferFlats('Dm')).toBe(true)
    expect(preferFlats('G')).toBe(false)
  })
  it('converts to Nashville numbers and back', () => {
    expect(toNashville('G', 'G')).toBe('1')
    expect(toNashville('Em', 'G')).toBe('6m')
    expect(toNashville('D/F#', 'G')).toBe('5/7')
    expect(toNashville('Bb', 'G')).toBe('b3')
    expect(toNashville('Em', 'Em')).toBe('6m') // minor key counts from its relative major
    expect(fromNashville('4', 'G')).toBe('C')
    expect(fromNashville('5/7', 'G')).toBe('D/F#')
    expect(fromNashville('b7', 'F')).toBe('Eb')
    expect(convertText('[G]Amazing [C]grace', 'numbers', 'G')).toBe('[1]Amazing [4]grace')
    expect(convertText('[1]Amazing [4]grace', 'letters', 'A')).toBe('[A]Amazing [D]grace')
  })
  it('strips chords so the audience never sees them', () => {
    expect(stripChords('[G]Amazing [C]grace')).toBe('Amazing grace')
    expect(stripChords('[1]Amazing [4]grace')).toBe('Amazing grace')
    expect(stripChords('[Verse 1]\nPlain line')).toBe('[Verse 1]\nPlain line')
    expect(hasChords('[Am]hi')).toBe(true)
    expect(hasChords('no chords')).toBe(false)
  })
  it('lays chords above lyrics', () => {
    expect(chordRows('[G]Amazing [C]grace')).toEqual({ chords: 'G       C', lyrics: 'Amazing grace' })
    expect(chordSheet('[G]Hi\nplain')).toEqual([{ chords: 'G', lyrics: 'Hi' }, { chords: null, lyrics: 'plain' }])
  })
})

describe('section labels are not chords', () => {
  it('leaves [Chorus], [Bridge] and [Verse 1] alone when transposing, stripping and detecting', () => {
    for (const label of ['[Chorus]', '[Bridge]', '[Interlude]', '[Verse 1]', '[Ending]']) {
      expect(transposeText(label, 2)).toBe(label)
      expect(stripChords(label)).toBe(label)
      expect(hasAnyChords(label)).toBe(false)
      expect(parseChord(label.slice(1, -1))).toBeNull()
    }
  })
  it('still reads every kind of real chord', () => {
    for (const c of ['G', 'Am', 'F#m7', 'Bb', 'Cmaj7', 'Gsus4', 'D/F#', 'A7b9', 'Dadd9', 'Fdim7', 'G5', 'Em7b5', 'C(add9)', 'Ebmaj7#11']) expect(parseChord(c)).not.toBeNull()
  })
})

describe('chords on the stage', () => {
  const body = '[G]Amazing [C]grace\nhow [D]sweet'
  it('shows the chords over the words, as written when no other key is chosen', () => {
    expect(stageChordText(body, { key: 'G' })).toBe('G       C\nAmazing grace\n    D\nhow sweet')
    expect(stageChordText(body, {})).toBe(stageChordText(body, { key: 'G' })) // no key: shown as written
  })
  it('moves the chords to the key the band plays in, without touching the song', () => {
    expect(stageChordText(body, { key: 'G', stageKey: 'A' })).toBe('A       D\nAmazing grace\n    E\nhow sweet')
    expect(stageChordText(body, { key: 'G', stageKey: 'Bb' }).split('\n')[0]).toBe('Bb      Eb') // flat keys use flats
    expect(body).toBe('[G]Amazing [C]grace\nhow [D]sweet')
  })
  it('shows numbers in the key being played, and reads numbers written in the song', () => {
    expect(stageChordText(body, { key: 'G', chordMode: 'numbers' }).split('\n')[0]).toBe('1       4')
    expect(stageChordText(body, { key: 'G', stageKey: 'A', chordMode: 'numbers' }).split('\n')[0]).toBe('1       4') // same numbers in any key
    expect(stageChordText('[1]Amazing [4]grace', { key: 'G' }).split('\n')[0]).toBe('G       C')
    expect(stageChordText('[1]Amazing [4]grace', { key: 'G', stageKey: 'Bb' }).split('\n')[0]).toBe('Bb      Eb')
  })
  it('is empty for words without chords, and slideChords adds nothing for them', () => {
    expect(stageChordText('Amazing grace', { key: 'G' })).toBe('')
    expect(slideChords('Amazing grace', { key: 'G' })).toEqual({})
    expect(slideChords(body, { key: 'G' }).chords).toContain('G       C')
  })
  it('ignores a key it cannot read', () => {
    expect(stageChordText(body, { key: 'nonsense', stageKey: 'A' })).toBe(stageChordText(body, {}))
  })
  it('lines up chord rows made of numbers too', () => {
    expect(renderChordSheet('[1]Amazing [5/7]grace')).toBe('1       5/7\nAmazing grace')
  })
})

describe('keys', () => {
  it('lists the chords of a key', () => {
    expect(keyChords('C')).toEqual(['C', 'Dm', 'Em', 'F', 'G', 'Am', 'Bdim'])
    expect(keyChords('Em')).toEqual(['Em', 'F#dim', 'G', 'Am', 'Bm', 'C', 'D'])
    expect(keyChords('Bb')[3]).toBe('Eb')
    expect(keyChords('nonsense')).toEqual([])
  })
  it('writes keys the way the editor lists them', () => {
    expect(canonicalKey('Db')).toBe('C#')
    expect(canonicalKey('A#m')).toBe('Bbm')
    expect(canonicalKey('x')).toBe('')
    expect(transposeKey('Em', 2)).toBe('F#m')
    expect(transposeKey('G', 3)).toBe('Bb')
    expect(transposeKey('G', -12)).toBe('G')
    expect(transposeKey('nope', 2)).toBe('nope')
  })
  it('guesses a key from the chords', () => {
    expect(guessKey('[G]a [C]b [D]c [Em]d [G]e')).toBe('G')
    expect(guessKey('[Am]a [F]b [C]c [G]d [Am]e')).toBe('Am')
    expect(guessKey('[Bb]x [Eb]y [F]z [Bb]w')).toBe('Bb')
    expect(guessKey('no chords here')).toBeNull()
  })
})

describe('editing a chord line', () => {
  it('splits a line into words and chord positions and builds it back', () => {
    const l = parseLine('[G]Amazing [C]grace')
    expect(l.text).toBe('Amazing grace')
    expect(l.chords).toEqual([{ at: 0, chord: 'G' }, { at: 8, chord: 'C' }])
    expect(buildLine(l)).toBe('[G]Amazing [C]grace')
  })
  it('inserts, replaces and removes a chord at a position', () => {
    expect(insertChordAt('Amazing grace', 8, 'C')).toBe('Amazing [C]grace')
    expect(insertChordAt('[G]Amazing [C]grace', 8, 'D')).toBe('[G]Amazing [D]grace')
    expect(insertChordAt('Hi', 2, 'G')).toBe('Hi[G]') // at the very end of the line
    expect(removeChordAt('[G]Amazing [C]grace', 0)).toBe('Amazing [C]grace')
    expect(insertChordAt('', 0, 'G')).toBe('[G]')
  })
  it('keeps chords in order when added out of order, and understands numbers', () => {
    expect(insertChordAt(insertChordAt('one two', 4, 'D'), 0, 'G')).toBe('[G]one [D]two')
    expect(parseLine('[1]one [5]two').chords).toEqual([{ at: 0, chord: '1' }, { at: 4, chord: '5' }])
  })
  it('lists the chords of a key', () => {
    expect(diatonicChords('G')).toEqual(['G', 'Am', 'Bm', 'C', 'D', 'Em', 'F#dim'])
    expect(diatonicChords('F')).toEqual(['F', 'Gm', 'Am', 'Bb', 'C', 'Dm', 'Edim'])
    expect(diatonicChords('Em')).toEqual(['G', 'Am', 'Bm', 'C', 'D', 'Em', 'F#dim'])
    expect(diatonicChords('nope')).toEqual([])
  })
  it('moves a key and picks flats or sharps', () => {
    expect(transposeKeyFlats('G', 2)).toEqual({ key: 'A', flats: false })
    expect(transposeKeyFlats('G', 3)).toEqual({ key: 'Bb', flats: true })
    expect(transposeKeyFlats('', 2)).toEqual({ key: '', flats: false })
  })
})

describe('chords as the band plays them (stage key and service transpose together)', () => {
  it('has nothing for words without chords', () => {
    expect(playedChords('Just words', { key: 'G' })).toBeNull()
  })
  it('leaves the written chords alone when nothing is moved', () => {
    expect(playedChords('[G]Amazing [C]grace', { key: 'G' })).toEqual({ chords: '[G]Amazing [C]grace', chordKey: 'G' })
    expect(playedChords('[G]Amazing [C]grace', {})).toEqual({ chords: '[G]Amazing [C]grace', chordKey: '' })
  })
  it('moves to the key the band plays in, then moves for the service on top', () => {
    expect(playedChords('[G]Amazing [C]grace', { key: 'G', stageKey: 'A' })).toEqual({ chords: '[A]Amazing [D]grace', chordKey: 'A' })
    expect(playedChords('[G]Amazing [C]grace', { key: 'G', stageKey: 'A' }, 1)).toEqual({ chords: '[Bb]Amazing [Eb]grace', chordKey: 'Bb' })
    expect(playedChords('[G]Amazing [C]grace', { key: 'G' }, 3)).toEqual({ chords: '[Bb]Amazing [Eb]grace', chordKey: 'Bb' })
    expect(playedChords('[G]Amazing [C]grace', {}, 2)).toEqual({ chords: '[A]Amazing [D]grace', chordKey: '' }) // no key set: still moved
  })
  it('reads numbers written in the song as letters in its own key', () => {
    expect(playedChords('[1]Amazing [4]grace', { key: 'G' })).toEqual({ chords: '[G]Amazing [C]grace', chordKey: 'G' })
  })
})
