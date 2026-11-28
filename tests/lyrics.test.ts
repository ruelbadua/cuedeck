import { describe, expect, it } from 'vitest'
import { buildSections, chunkLines, parseHeader, parseLyrics, songToText } from '../src/shared/lyrics'

let n = 0
const id = () => `id${++n}`

describe('parseHeader', () => {
  it('recognises bracketed and bare section headers', () => {
    expect(parseHeader('[Verse 1]')).toEqual({ kind: 'verse', label: 'Verse 1' })
    expect(parseHeader('chorus:')).toEqual({ kind: 'chorus', label: 'Chorus' })
    expect(parseHeader('Pre-Chorus')?.kind).toBe('pre-chorus')
    expect(parseHeader('[Hallelujah Chant]')).toEqual({ kind: 'custom', label: 'Hallelujah Chant' })
  })
  it('does not treat lyric lines as headers', () => {
    expect(parseHeader('(Hallelujah)')).toBeNull()
    expect(parseHeader('Chorus of angels sing')).toBeNull()
  })
})

describe('chunkLines', () => {
  it('splits evenly', () => {
    expect(chunkLines(['1', '2', '3', '4', '5'], 4).map((c) => c.length)).toEqual([3, 2])
    expect(chunkLines(['1', '2', '3', '4'], 4)).toHaveLength(1)
  })
})

describe('parseLyrics', () => {
  it('uses headers and blank lines', () => {
    const p = parseLyrics('[Verse 1]\nline a\nline b\n\nline c\n\n[Chorus]\nsing')
    expect(p).toEqual([
      { kind: 'verse', label: 'Verse 1', slides: ['line a\nline b', 'line c'] },
      { kind: 'chorus', label: 'Chorus', slides: ['sing'] }
    ])
  })
  it('numbers header-less paragraphs as verses', () => {
    const p = parseLyrics('one\n\ntwo')
    expect(p.map((s) => s.label)).toEqual(['Verse 1', 'Verse 2'])
  })
  it('splits long paragraphs by max lines', () => {
    const p = parseLyrics('1\n2\n3\n4\n5\n6\n7', 4)
    expect(p[0].slides).toEqual(['1\n2\n3\n4', '5\n6\n7'])
  })
  it('keeps a blank slide for an empty header', () => {
    expect(parseLyrics('[Instrumental]')).toEqual([{ kind: 'interlude', label: 'Instrumental', slides: [''] }])
  })
  it('never drops a lyric line', () => {
    const lines = Array.from({ length: 37 }, (_, i) => `lyric ${i}`)
    const text = lines.map((l, i) => (i % 9 === 8 ? `${l}\n` : l)).join('\n')
    for (const max of [1, 2, 3, 4, 6, 12]) {
      const out = parseLyrics(text, max).flatMap((s) => s.slides).join('\n').split('\n').filter(Boolean)
      expect(out).toEqual(lines)
    }
  })
  it('handles Windows line endings', () => {
    expect(parseLyrics('a\r\nb\r\n\r\nc')).toHaveLength(2)
  })
})

describe('round trip', () => {
  it('songToText then parseLyrics preserves sections and manual slide breaks', () => {
    const sections = buildSections(parseLyrics('[Verse 1]\na\nb\n\nc\n\n[Bridge]\nd', 4), id)
    const again = parseLyrics(songToText(sections), 4)
    expect(again.map((s) => [s.label, s.slides])).toEqual([['Verse 1', ['a\nb', 'c']], ['Bridge', ['d']]])
  })
})
