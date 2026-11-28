import { describe, expect, it } from 'vitest'
import { itemColor, sectionColor, slideColor, isSlideColor } from '../src/shared/slideColors'
import { createSong, getSong, saveSong } from '../src/main/songRepo'
import { createPresentation, getPresentation } from '../src/main/presentationRepo'
import { addItem, createPlaylist, updateItem } from '../src/main/playlistRepo'
import { insertAsset } from '../src/main/mediaRepo'
import { parseItemPatch, parseSongInput, isSlide } from '../src/shared/validate'
import { computeView, initialLive, reduceLive } from '../src/shared/liveReducer'
import { DEFAULT_FORMAT } from '../src/shared/format'
import { song, testDb } from './helpers'

describe('colour labels', () => {
  it('colours song sections automatically and lets a chosen colour win', () => {
    expect([sectionColor('verse'), sectionColor('chorus'), sectionColor('bridge'), sectionColor('custom')]).toEqual(['green', 'red', 'violet', null])
    expect(slideColor('blue', 'verse')).toBe('blue')
    expect(slideColor('pink', 'verse')).toBe('green') // not one of the seven: ignored
    expect(isSlideColor('indigo')).toBe(true)
  })
  it('gives each kind of service item the colour its icon has elsewhere', () => {
    const it = (type: string, slides: unknown[] = []) => itemColor({ type, subtitle: '', slides } as never)
    expect(it('song')).toBe('green')
    expect(it('bible')).toBe('indigo')
    expect(it('presentation')).toBe('blue')
    expect(it('media', [{ action: { asset: { kind: 'video' } } }])).toBe('orange')
    expect(it('media', [{ action: { asset: { kind: 'audio' } } }])).toBe('green')
    expect(it('media', [{}])).toBe('violet')
    expect(it('slide', [{ media: { kind: 'motion' } }])).toBe('orange')
  })
  it('saves a song slide’s colour, and service items show both its own and its section’s colour', () => {
    const db = testDb()
    const input = song()
    input.sections[0].slides[0] = { ...input.sections[0].slides[0], color: 'yellow' }
    expect(parseSongInput(input).ok).toBe(true)
    const s = createSong(db, input)
    expect(getSong(db, s.id)!.sections[0].slides[0].color).toBe('yellow')
    const p = createPlaylist(db, { name: 'P', eventName: '', serviceDate: null, isTemplate: false })
    const slides = addItem(db, p.id, { type: 'song', songId: s.id }).items[0].slides
    expect(slides[0]).toMatchObject({ color: 'yellow', colorAuto: 'green' })
    expect(slides[1]).toMatchObject({ colorAuto: 'red' })
    expect(slides[1].color).toBeUndefined()
    const again = getSong(db, s.id)!
    saveSong(db, s.id, { ...input, sections: again.sections.map((x) => ({ ...x, slides: x.slides.map(({ color: _c, ...sl }) => sl) })) })
    expect(getSong(db, s.id)!.sections[0].slides[0].color).toBeUndefined() // back to automatic
  })
  it('saves presentation slide and text slide colours, and never sends a colour to the screens', () => {
    const db = testDb()
    const pres = createPresentation(db, { title: 'T', category: 'other', isTemplate: false, background: '#000000', backgroundMedia: null, format: { ...DEFAULT_FORMAT },
      slides: [{ id: 'a', name: 'One', background: null, media: null, elements: [], playback: null, notes: '', color: 'violet' }] })
    expect(getPresentation(db, pres.id)!.slides[0].color).toBe('violet')
    const p = createPlaylist(db, { name: 'P', eventName: '', serviceDate: null, isTemplate: false })
    const item = addItem(db, p.id, { type: 'presentation', presentationId: pres.id }).items[0]
    expect(item.slides[0].color).toBe('violet')
    const t = addItem(db, p.id, { type: 'slide', title: 'Hi', text: 'Hi', background: '#112233' }).items[1]
    const patch = parseItemPatch({ slide: { title: 'Hi', text: 'Hello', background: '#112233', color: 'orange' } })
    if (!patch.ok) throw new Error(patch.error)
    const after = updateItem(db, p.id, t.id, patch.value)
    expect(after.items[1].slides[0]).toMatchObject({ text: 'Hello', color: 'orange' })
    expect(parseItemPatch({ slide: { title: 'Hi', text: 'x', background: '#112233', color: 'neon' } }).ok).toBe(false)
    const live = reduceLive(initialLive, { type: 'goLive', slide: { id: 'x', text: 'x', background: '#000000', color: 'red' } })
    expect(isSlide({ id: 'x', text: 'x', background: '#000000', color: 'red' })).toBe(true)
    expect(live.current).not.toHaveProperty('color')
    expect(computeView(live)).not.toHaveProperty('color')
  })
})

describe('Edit Content on service items', () => {
  it('points a media item at another file, keeping its place and notes', () => {
    const db = testDb()
    const a = insertAsset(db, { category: 'image', name: 'One', fileName: 'a.png', sha256: 'a'.repeat(64), sizeBytes: 1, mime: 'image/png' })
    const b = insertAsset(db, { category: 'image', name: 'Two', fileName: 'b.png', sha256: 'b'.repeat(64), sizeBytes: 1, mime: 'image/png' })
    const p = createPlaylist(db, { name: 'P', eventName: '', serviceDate: null, isTemplate: false })
    const item = addItem(db, p.id, { type: 'media', assetId: a.id }).items[0]
    updateItem(db, p.id, item.id, { notes: 'keep me' })
    const after = updateItem(db, p.id, item.id, { assetId: b.id })
    expect(after.items[0]).toMatchObject({ id: item.id, title: 'Two', notes: 'keep me' })
    expect(() => updateItem(db, p.id, item.id, { assetId: 9999 })).toThrow(/no longer exists/)
  })
  it('changes a Scripture item’s passage and keeps its look', () => {
    const db = testDb()
    const p = createPlaylist(db, { name: 'P', eventName: '', serviceDate: null, isTemplate: false })
    const opts = { combinePicked: true, versesPerSlide: 3, maxChars: 300, showVerseNumbers: false, showReference: true, referenceStyle: 'short' as const, showTranslation: true, background: '#101010', media: null, format: { ...DEFAULT_FORMAT } }
    const item = addItem(db, p.id, { type: 'bible', translation: 'KJV', reference: 'John 3:16', options: opts }).items[0]
    updateItem(db, p.id, item.id, { bible: { translation: 'KJV', reference: 'Psalm 23' } })
    const row = db.prepare('SELECT ref_text FROM playlist_items WHERE id = ?').get(item.id) as { ref_text: string }
    expect(JSON.parse(row.ref_text)).toMatchObject({ reference: 'Psalm 23', translation: 'KJV', options: { versesPerSlide: 3, background: '#101010' } })
    expect(parseItemPatch({ bible: { translation: 'KJV', reference: 'not a book 9' } }).ok).toBe(false)
  })
})
