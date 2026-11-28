import { describe, expect, it } from 'vitest'
import { parsePro7, readMessage } from '../src/shared/pro7'

// A tiny protobuf writer, enough to build ProPresenter 7 files in the published layout.
const enc = new TextEncoder()
const varint = (n: number): number[] => { const o: number[] = []; do { let b = n % 128; n = Math.floor(n / 128); if (n) b |= 128; o.push(b) } while (n); return o }
const bytes = (no: number, b: Uint8Array | number[]): number[] => [...varint(no * 8 + 2), ...varint(b.length), ...b]
const s = (no: number, t: string) => bytes(no, enc.encode(t))
const msg = (no: number, ...parts: number[][]) => bytes(no, parts.flat())
const int = (no: number, n: number) => [...varint(no * 8), ...varint(n)]
const uuid = (no: number, id: string) => msg(no, s(1, id))
const rtf = (t: string) => `{\\rtf1\\ansi\\ansicpg1252{\\fonttbl\\f0\\fswiss Helvetica;}{\\colortbl;\\red255\\green255\\blue255;}\\f0\\fs120 ${t.replace(/\n/g, '\\par ')}}`
// A cue: uuid, then the slide → element → text → rtf nested a few levels deep (as in real files).
const cue = (id: string, text: string) => msg(13, uuid(1, id), s(2, ''), msg(10, msg(4, msg(2, msg(1, msg(3, msg(5, bytes(3, enc.encode(rtf(text))))))))))
const group = (id: string, name: string, cues: string[]) => msg(12, msg(1, uuid(1, id), s(2, name)), ...cues.map((c) => uuid(2, c)))

const file = (extra: number[][] = []) => new Uint8Array([
  ...msg(1, s(1, 'ProPresenter')), ...uuid(2, 'P1'), ...s(3, 'Rock of Ages (file)'),
  ...group('g1', 'Verse 1', ['c1', 'c2']), ...group('g2', 'Chorus', ['c3']),
  ...cue('c1', 'Rock of Ages, cleft for me,\nLet me hide myself in Thee'), ...cue('c2', 'Let the water and the blood'), ...cue('c3', 'Be of sin the double cure'),
  ...msg(14, s(1, 'Augustus Toplady'), s(2, 'Augustus Toplady | Thomas Hastings'), s(3, 'Rock of Ages'), s(4, 'Public Domain'), int(5, 1763), int(6, 22156)),
  ...extra.flat()
])

describe('ProPresenter 7 import', () => {
  it('reads groups, slides and CCLI details', () => {
    const { song, warnings } = parsePro7(file(), 'fallback')
    expect(song.title).toBe('Rock of Ages')
    expect(song.author).toBe('Augustus Toplady, Thomas Hastings')
    expect(song.copyright).toBe('© 1763 Public Domain')
    expect(song.ccliNumber).toBe('22156')
    expect(song.sections.map((x) => x.label)).toEqual(['Verse 1', 'Chorus'])
    expect(song.sections[0].slides.map((x) => x.body)).toEqual(['Rock of Ages, cleft for me,\nLet me hide myself in Thee', 'Let the water and the blood'])
    expect(warnings).toEqual([])
  })
  it('follows the selected arrangement, repeats included', () => {
    const arr = [msg(11, uuid(1, 'A1'), s(2, 'Live'), uuid(3, 'g2'), uuid(3, 'g1'), uuid(3, 'g2')), uuid(10, 'A1')]
    const { song, warnings } = parsePro7(file(arr), 'x')
    expect(song.sections.map((x) => x.label)).toEqual(['Chorus', 'Verse 1', 'Chorus'])
    expect(warnings[0]).toContain('Live')
  })
  it('falls back to every text in file order when the groups cannot be read', () => {
    const odd = new Uint8Array([...s(3, 'Odd'), ...msg(40, msg(2, bytes(7, enc.encode(rtf('Only words here')))))])
    const { song, warnings } = parsePro7(odd, 'Odd file')
    expect(song.title).toBe('Odd')
    expect(song.sections[0].slides[0].body).toBe('Only words here')
    expect(warnings[0]).toContain('file order')
  })
  it('refuses files that are not ProPresenter 7', () => {
    expect(() => parsePro7(enc.encode('<RVPresentationDocument/>'), 'x')).toThrow()
    expect(() => parsePro7(new Uint8Array([]), 'x')).toThrow()
    expect(readMessage(new Uint8Array([0x0a, 0x05, 0x61]))).toBeNull() // length past the end
  })
})
