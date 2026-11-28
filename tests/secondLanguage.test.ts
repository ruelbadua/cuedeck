import { describe, expect, it } from 'vitest'
import { buildSections, parseLyrics, songToText } from '../src/shared/lyrics'
import { mergeWithNext, splitSlide } from '../src/shared/songOps'
import { computeView, initialLive, reduceLive } from '../src/shared/liveReducer'
import { DEFAULT_SETTINGS, isSlide, parseSongInput, validateSetting } from '../src/shared/validate'
import { createSong, getSong } from '../src/main/songRepo'
import { addItem, createPlaylist } from '../src/main/playlistRepo'
import { buildBrowserOutput } from '../src/shared/browserOutput'
import { song, testDb } from './helpers'

const TEXT = `[Verse 1]
Amazing grace how sweet the sound
That saved a wretch like me
---
Kamangha-manghang biyaya
Na nagligtas sa akin

[Chorus]
My chains are gone
I've been set free`

let n = 0
const id = () => `x${++n}`

describe('second-language lyrics in the lyrics text', () => {
  it('splits a slide at a --- line into the words and their translation', () => {
    const parsed = parseLyrics(TEXT, 4)
    expect(parsed[0].slides).toEqual(['Amazing grace how sweet the sound\nThat saved a wretch like me'])
    expect(parsed[0].alts).toEqual(['Kamangha-manghang biyaya\nNa nagligtas sa akin'])
    expect(parsed[1].alts).toBeUndefined() // sections without a translation are unchanged
  })
  it('keeps a slide with a translation whole, even past the line limit', () => {
    const parsed = parseLyrics('a\nb\nc\nd\ne\n---\nA\nB', 2)
    expect(parsed[0].slides).toEqual(['a\nb\nc\nd\ne'])
    expect(parsed[0].alts).toEqual(['A\nB'])
  })
  it('round-trips through the song and back to text', () => {
    const sections = buildSections(parseLyrics(TEXT, 4), id)
    expect(sections[0].slides[0].alt).toBe('Kamangha-manghang biyaya\nNa nagligtas sa akin')
    expect(sections[1].slides[0]).not.toHaveProperty('alt')
    const again = buildSections(parseLyrics(songToText(sections), 4), id)
    expect(again.map((s) => s.slides.map((x) => [x.body, x.alt ?? '']))).toEqual(sections.map((s) => s.slides.map((x) => [x.body, x.alt ?? ''])))
  })
  it('merges translations with the slides, and keeps it on the first half when splitting', () => {
    const sections = [{ id: 's', kind: 'verse', label: 'Verse 1', slides: [
      { id: 'a', body: 'one', background: null, media: null, format: null, alt: 'isa' },
      { id: 'b', body: 'two', background: null, media: null, format: null, alt: 'dalawa' }] }]
    expect(mergeWithNext(sections, 'a')[0].slides[0]).toMatchObject({ body: 'one\ntwo', alt: 'isa\ndalawa' })
    const split = splitSlide([{ ...sections[0], slides: [{ ...sections[0].slides[0], body: 'one two' }] }], 'a', 3, id)
    expect(split[0].slides.map((x) => x.alt)).toEqual(['isa', undefined])
  })
})

describe('second-language lyrics are saved and played', () => {
  it('stores the translation with the slide and passes it to service items without chords', () => {
    const db = testDb()
    const input = song({ sections: [{ id: 'a', kind: 'verse', label: 'Verse 1', slides: [{ id: 'a1', body: '[G]Amazing grace', background: null, media: null, format: null, alt: '[G]Kamangha-manghang biyaya' }] }] })
    expect(parseSongInput(input).ok).toBe(true)
    const s = createSong(db, input)
    expect(getSong(db, s.id)!.sections[0].slides[0].alt).toBe('[G]Kamangha-manghang biyaya')
    const p = createPlaylist(db, { name: 'P', eventName: '', serviceDate: null, isTemplate: false })
    const slide = addItem(db, p.id, { type: 'song', songId: s.id }).items[0].slides[0]
    expect(slide.alt).toBe('Kamangha-manghang biyaya')
  })
  it('shows the translation with the words, hides it with Clear text, keeps it through Freeze, and sends it to browser sources', () => {
    let s = reduceLive(initialLive, { type: 'goLive', slide: { id: 'a', text: 'Grace', background: '#000000', alt: 'Biyaya' } })
    expect(computeView(s).alt).toBe('Biyaya')
    const o = buildBrowserOutput(s, { timers: {}, messages: [], props: [], revision: 0 }, { transitionType: 'cut', transitionMs: 0, width: 1920, height: 1080, altStyle: DEFAULT_SETTINGS.secondLanguage })
    expect(o.frame.alt).toBe('Biyaya')
    expect(o.altStyle).toEqual(DEFAULT_SETTINGS.secondLanguage)
    s = reduceLive(s, { type: 'freeze' })
    s = reduceLive(s, { type: 'goLive', slide: { id: 'b', text: 'Other', background: '#000000' } })
    expect(computeView(s).alt).toBe('Biyaya')
    s = reduceLive(reduceLive(s, { type: 'freeze' }), { type: 'clearText' })
    expect(computeView(s).alt).toBeUndefined()
  })
  it('validates the setting and the slide', () => {
    expect(validateSetting('secondLanguage', DEFAULT_SETTINGS.secondLanguage).ok).toBe(true)
    expect(validateSetting('secondLanguage', { ...DEFAULT_SETTINGS.secondLanguage, scale: 10 }).ok).toBe(false)
    expect(validateSetting('secondLanguage', { ...DEFAULT_SETTINGS.secondLanguage, color: 'red' }).ok).toBe(false)
    expect(isSlide({ id: 'a', text: '', background: '#000000', alt: 'x'.repeat(5001) })).toBe(false)
  })
})
