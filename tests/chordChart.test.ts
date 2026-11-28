import { describe, expect, it } from 'vitest'
import { capoShapeKey, chartKey, chartSlideText, chordChartHtml, DEFAULT_CHORD_CHART, parseChordChartOptions, serviceChartSongs, type ChartSong } from '../src/shared/chordChart'
import { song } from './helpers'
import type { SongFull } from '../src/shared/types'

const full = (over = {}): SongFull => ({ ...song(over), id: 1, createdAt: '', updatedAt: '' })
const g: ChartSong = { song: full({ key: 'G', sections: [{ id: 'v', kind: 'verse', label: 'Verse 1', slides: [{ id: 'v1', body: '[G]Amazing [C]grace\nhow [D]sweet', background: null, media: null, format: null }] }] }), transpose: 0 }

describe('chord charts', () => {
  it('keeps chords in the written key by default and lines them up over the words', () => {
    expect(chartSlideText(g.song.sections[0].slides[0].body, g, DEFAULT_CHORD_CHART)).toBe('[G]Amazing [C]grace\nhow [D]sweet')
    const html = chordChartHtml([g], DEFAULT_CHORD_CHART)
    expect(html).toContain('<div class="c">G       C</div><div class="l">Amazing grace</div>')
    expect(html).toContain('Key G')
  })
  it('follows the stage key, the service transpose, the capo and numbers', () => {
    const s: ChartSong = { song: { ...g.song, stageKey: 'A' }, transpose: 2 }
    expect(chartKey(s)).toBe('B')
    expect(chartSlideText('[G]Amazing', s, DEFAULT_CHORD_CHART)).toBe('[B]Amazing')
    expect(capoShapeKey('B', 2)).toBe('A')
    expect(chartSlideText('[G]Amazing', s, { ...DEFAULT_CHORD_CHART, capo: 2 })).toBe('[A]Amazing')
    expect(chartSlideText('[G]A [C]b [D]c', g, { ...DEFAULT_CHORD_CHART, mode: 'numbers' })).toBe('[1]A [4]b [5]c')
    expect(chordChartHtml([s], { ...DEFAULT_CHORD_CHART, capo: 2 })).toContain('Capo 2 · play A shapes')
  })
  it('makes a lyric sheet without chords, and escapes library text', () => {
    const x: ChartSong = { song: { ...g.song, title: '<script>x</script>' }, transpose: 0 }
    const html = chordChartHtml([x], { ...DEFAULT_CHORD_CHART, chords: false })
    expect(html).not.toContain('class="c"')
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;script&gt;')
    expect(html).toContain('Amazing grace')
  })
  it('collects the songs of a service in order with their transpose, skipping missing ones', async () => {
    const items = [
      { type: 'song' as const, refId: 1, transpose: 2, missing: false }, { type: 'media' as const, refId: 9, transpose: 0, missing: false },
      { type: 'song' as const, refId: 2, transpose: 0, missing: true }, { type: 'song' as const, refId: 3, transpose: 0, missing: false }
    ]
    const got = await serviceChartSongs(items, (id) => (id === 3 ? null : full({ title: `Song ${id}` })))
    expect(got.map((c) => [c.song.title, c.transpose])).toEqual([['Song 1', 2]])
  })
  it('validates options', () => {
    expect(parseChordChartOptions(DEFAULT_CHORD_CHART)).toEqual(DEFAULT_CHORD_CHART)
    expect(parseChordChartOptions({ ...DEFAULT_CHORD_CHART, capo: 12 })).toBeNull()
    expect(parseChordChartOptions({ ...DEFAULT_CHORD_CHART, columns: 3 })).toBeNull()
  })
})
