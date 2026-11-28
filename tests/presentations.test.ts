import { describe, expect, it } from 'vitest'
import { importBible } from '../src/main/bibleRepo'
import { addItem, createPlaylist, getPlaylist, updateItem } from '../src/main/playlistRepo'
import { createPresentation, deletePresentation, duplicatePresentation, ensureBuiltInTemplates, getPresentation, listPresentations, restorePresentation, savePresentation } from '../src/main/presentationRepo'
import { DEFAULT_BIBLE_OPTIONS } from '../src/shared/bibleDefaults'
import { parseNativeBible } from '../src/shared/bibleImport'
import { SAMPLE_BIBLE } from '../src/shared/bibleSample'
import { DEFAULT_FORMAT } from '../src/shared/format'
import { computeView, initialLive, reduceLive } from '../src/shared/liveReducer'
import { builtInTemplates, TEMPLATE_SPECS } from '../src/shared/presentationTemplates'
import { applyBackgroundToAll, elementsText, fitBox, layoutElements, liveSlideOf, moveElementOrder, newElement, newPresSlide, SLIDE_KINDS, type SlideKind } from '../src/shared/slideElements'
import type { PresentationInput } from '../src/shared/types'
import { isElement, parsePresentationInput, parseCommand } from '../src/shared/validate'
import { testDb } from './helpers'

let n = 0
const id = () => `id${++n}`
const input = (over: Partial<PresentationInput> = {}): PresentationInput => ({
  title: 'Sunday sermon', category: 'sermon', isTemplate: false, background: '#101820', backgroundMedia: null, format: { ...DEFAULT_FORMAT },
  slides: [newPresSlide('title', id, 'Title'), newPresSlide('text', id, 'Point')], ...over
})

describe('slide layouts and editing helpers', () => {
  it('every kind of slide starts with sensible boxes', () => {
    for (const { kind } of SLIDE_KINDS) {
      const els = layoutElements(kind as SlideKind, id)
      expect(els.every(isElement)).toBe(true)
      for (const e of els) expect(e.x + e.w).toBeLessThanOrEqual(100.0001)
    }
    expect(layoutElements('title', id)).toHaveLength(2)
    expect(layoutElements('image', id)[0].kind).toBe('image')
    expect(layoutElements('video', id)).toEqual([])
    expect(layoutElements('scripture', id)[1].format?.align).toBe('right')
  })
  it('keeps boxes on the slide', () => {
    expect(fitBox({ x: 95, y: -5, w: 30, h: 2 })).toEqual({ x: 70, y: 0, w: 30, h: 4 })
    expect(fitBox({ x: 10.3, y: 10.8, w: 50, h: 50 })).toEqual({ x: 10.5, y: 11, w: 50, h: 50 })
  })
  it('reorders elements and copies a background to every slide', () => {
    const els = [newElement('text', id), newElement('image', id), newElement('text', id)]
    expect(moveElementOrder(els, els[0].id, 1).map((e) => e.id)).toEqual([els[1].id, els[0].id, els[2].id])
    expect(moveElementOrder(els, els[0].id, -1)).toEqual(els)
    const slides = input().slides
    slides[0].background = '#aa0000'
    slides[0].media = { assetId: 3, kind: 'video', dim: 20, fit: 'cover' }
    const out = applyBackgroundToAll(slides, slides[0].id)
    expect(out.every((s) => s.background === '#aa0000' && s.media !== null)).toBe(true)
    expect(out[1].elements).toEqual(slides[1].elements) // content is untouched
  })
  it('builds the live slide with the presentation’s look filled in', () => {
    const p = input({ backgroundMedia: { assetId: 9, kind: 'image', dim: 10, fit: 'cover' } })
    const s = p.slides[0]
    s.elements[0].text = 'Hello'
    expect(liveSlideOf(p, s).background).toBe('#101820')
    expect(liveSlideOf(p, s).media?.assetId).toBe(9)
    expect(liveSlideOf(p, s)).not.toHaveProperty('notes') // no notes, nothing added
    expect(liveSlideOf(p, { ...s, notes: 'Pause here' }).notes).toBe('Pause here')
    expect(liveSlideOf(p, s).text).toContain('Hello')
    s.media = 'none'
    s.background = '#223344'
    expect(liveSlideOf(p, s).media).toBeNull()
    expect(liveSlideOf(p, s).background).toBe('#223344')
    s.playback = { id: 5, kind: 'video', title: 'Intro' }
    expect(liveSlideOf(p, s, 'x:1').action?.asset.id).toBe(5)
    expect(liveSlideOf(p, s, 'x:1').id).toBe('x:1')
    expect(elementsText([{ ...s.elements[0], text: 'a' }, { ...s.elements[1], text: '  ' }])).toBe('a')
  })
  it('clear text hides the text boxes but keeps pictures', () => {
    const img = { ...newElement('image', id), assetId: 4 }
    const txt = { ...newElement('text', id), text: 'Hi' }
    let s = reduceLive(initialLive, { type: 'goLive', slide: { id: 'a', text: 'Hi', background: '#000000', elements: [txt, img] } })
    expect(computeView(s).elements).toHaveLength(2)
    s = reduceLive(s, { type: 'clearText' })
    expect(computeView(s).elements?.map((e) => e.kind)).toEqual(['image'])
    expect(computeView(initialLive).elements).toBeNull()
  })
  it('validates elements crossing into live commands', () => {
    const el = newElement('text', id)
    const slide = { id: 'a', text: '', background: '#000000', elements: [el] }
    expect(parseCommand({ type: 'goLive', slide })).not.toBeNull()
    expect(parseCommand({ type: 'goLive', slide: { ...slide, elements: [{ ...el, w: 500 }] } })).toBeNull()
    expect(parseCommand({ type: 'goLive', slide: { ...slide, elements: [{ ...el, assetId: -2 }] } })).toBeNull()
    expect(parseCommand({ type: 'goLive', slide: { ...slide, elements: Array(61).fill(el) } })).toBeNull()
    expect(parseCommand({ type: 'goLive', slide: { ...slide, elements: Array(60).fill(el) } })).not.toBeNull() // imported slides with their layout's graphics
  })
})

describe('presentation validation', () => {
  it('accepts good presentations and rejects bad ones', () => {
    expect(parsePresentationInput(input()).ok).toBe(true)
    expect(parsePresentationInput(input({ title: ' ' })).ok).toBe(false)
    expect(parsePresentationInput({ ...input(), category: 'weird' }).ok).toBe(false)
    expect(parsePresentationInput(input({ background: 'blue' })).ok).toBe(false)
    expect(parsePresentationInput({ ...input(), slides: 'x' }).ok).toBe(false)
    const bad = input()
    bad.slides[0].playback = { id: 0, kind: 'video', title: 'x' }
    expect(parsePresentationInput(bad).ok).toBe(false)
    expect(parsePresentationInput(null).ok).toBe(false)
  })
})

describe('presentation library', () => {
  it('stores and reloads slides, elements, backgrounds and notes', () => {
    const db = testDb()
    const p = input()
    p.slides[0].background = '#334455'
    p.slides[0].media = 'none'
    p.slides[1].media = { assetId: 2, kind: 'image', dim: 40, fit: 'cover' }
    p.slides[1].notes = 'Pause here'
    p.slides[1].playback = { id: 7, kind: 'audio', title: 'Hymn' }
    p.backgroundMedia = { assetId: 1, kind: 'video', dim: 30, fit: 'cover' }
    const made = createPresentation(db, p)
    const got = getPresentation(db, made.id)!
    expect(got.title).toBe('Sunday sermon')
    expect(got.backgroundMedia).toEqual(p.backgroundMedia)
    expect(got.slides.map((s) => s.name)).toEqual(['Title', 'Point'])
    expect(got.slides[0].background).toBe('#334455')
    expect(got.slides[0].media).toBe('none')
    expect(got.slides[1].media).toEqual(p.slides[1].media)
    expect(got.slides[1].notes).toBe('Pause here')
    expect(got.slides[1].playback).toEqual(p.slides[1].playback)
    expect(got.slides[0].elements).toEqual(p.slides[0].elements)
    expect(got.format).toEqual(DEFAULT_FORMAT)
  })
  it('saves atomically, searches slide text, and lists by kind', () => {
    const db = testDb()
    const made = createPresentation(db, input())
    const edited = input({ title: 'Renamed', slides: [newPresSlide('text', id, 'Only')] })
    edited.slides[0].elements[0].text = 'Grace upon grace'
    savePresentation(db, made.id, edited)
    expect(getPresentation(db, made.id)!.slides).toHaveLength(1)
    const find = (query: string, templates = false) => listPresentations(db, { query, templates, trashed: false }).map((p) => p.title)
    expect(find('')).toEqual(['Renamed'])
    expect(find('grace')).toEqual(['Renamed'])
    expect(find('nothing')).toEqual([])
    expect(find('', true)).toEqual([])
    expect(() => savePresentation(db, 9999, edited)).toThrow()
    expect((db.prepare('SELECT COUNT(*) AS n FROM slides WHERE presentation_id = ?').get(made.id) as { n: number }).n).toBe(1)
  })
  it('duplicates, makes templates and creates from them without touching the original', () => {
    const db = testDb()
    const a = createPresentation(db, input())
    const copy = duplicatePresentation(db, a.id)
    expect(copy.title).toBe('Sunday sermon (copy)')
    expect(copy.slides.map((s) => s.id)).not.toEqual(a.slides.map((s) => s.id))
    const tpl = duplicatePresentation(db, a.id, { title: 'My design', asTemplate: true })
    expect(tpl.isTemplate).toBe(true)
    const fromTpl = duplicatePresentation(db, tpl.id, { title: 'This week', asTemplate: false })
    expect(fromTpl.isTemplate).toBe(false)
    expect(fromTpl.slides).toHaveLength(2)
    savePresentation(db, copy.id, { ...input(), title: 'Changed', slides: [] })
    expect(getPresentation(db, a.id)!.slides).toHaveLength(2)
  })
  it('soft deletes and restores', () => {
    const db = testDb()
    const a = createPresentation(db, input())
    deletePresentation(db, a.id)
    expect(listPresentations(db, { query: '', templates: false, trashed: false })).toHaveLength(0)
    expect(listPresentations(db, { query: '', templates: false, trashed: true })).toHaveLength(1)
    restorePresentation(db, a.id)
    expect(listPresentations(db, { query: '', templates: false, trashed: false })).toHaveLength(1)
  })
  it('built-in templates are added once, are read only, and can be copied', () => {
    const db = testDb()
    expect(ensureBuiltInTemplates(db)).toBe(TEMPLATE_SPECS.length)
    expect(ensureBuiltInTemplates(db)).toBe(0)
    const list = listPresentations(db, { query: '', templates: true, trashed: false })
    expect(list).toHaveLength(6)
    expect(list.every((t) => t.builtin)).toBe(true)
    expect(list.map((t) => t.title)).toContain('Sermon outline')
    const t = list.find((x) => x.title === 'Sermon outline')!
    expect(t.slideCount).toBe(7)
    expect(() => deletePresentation(db, t.id)).toThrow()
    expect(() => savePresentation(db, t.id, input())).toThrow()
    const mine = duplicatePresentation(db, t.id, { title: 'Easter', asTemplate: false })
    expect(mine.builtin).toBe(false)
    expect(mine.slides[0].elements[0].text).toBe('Sermon title')
    savePresentation(db, mine.id, { ...input(), title: 'Easter' })
  })
  it('template designs are valid and every slide has something on it', () => {
    let c = 0
    for (const t of builtInTemplates(() => `k${++c}`)) {
      expect(parsePresentationInput(t).ok).toBe(true)
      expect(t.slides.every((s) => s.elements.length > 0)).toBe(true)
      expect(t.slides.every((s) => s.elements.some((e) => e.text.trim() !== ''))).toBe(true)
    }
  })
})

describe('playlist items from presentations, Bible passages and styled text slides', () => {
  it('a presentation item expands to its slides with their own backgrounds', () => {
    const db = testDb()
    const p = input()
    p.slides[0].media = { assetId: 3, kind: 'image', dim: 0, fit: 'cover' }
    const made = createPresentation(db, p)
    const pl = createPlaylist(db, { name: 'Svc', eventName: '', serviceDate: null, isTemplate: false })
    const item = addItem(db, pl.id, { type: 'presentation', presentationId: made.id }).items[0]
    expect(item.type).toBe('presentation')
    expect(item.subtitle).toBe('Presentation · 2 slides')
    expect(item.slides).toHaveLength(2)
    expect(item.slides[0].id.startsWith(`${item.id}:`)).toBe(true)
    expect(item.slides[0].media?.assetId).toBe(3)
    expect(item.slides[1].media).toBeNull()
    expect(() => addItem(db, pl.id, { type: 'presentation', presentationId: 9999 })).toThrow()
    db.prepare('DELETE FROM presentations WHERE id = ?').run(made.id)
    const gone = getPlaylist(db, pl.id)!.items[0]
    expect([gone.missing, gone.slides]).toEqual([true, []])
  })
  it('a Bible item builds slides from the installed translation, and is flagged if the translation is gone', async () => {
    const db = testDb()
    const parsed = parseNativeBible(JSON.stringify(SAMPLE_BIBLE))
    await importBible(db, parsed.meta, parsed.verses)
    const pl = createPlaylist(db, { name: 'Svc', eventName: '', serviceDate: null, isTemplate: false })
    const item = addItem(db, pl.id, { type: 'bible', translation: 'KJVS', reference: 'Psalm 23', options: { ...DEFAULT_BIBLE_OPTIONS, versesPerSlide: 3 } }).items[0]
    expect(item.title).toBe('Psalm 23')
    expect(item.slides.map((s) => s.label)).toEqual(['Psalm 23:1–3 (KJVS)', 'Psalm 23:4 (KJVS)', 'Psalm 23:5–6 (KJVS)']) // the 260-character limit decides the split
    expect(item.slides[0].elements?.[1].text).toBe('Psalm 23:1–3 (KJVS)')
    expect(item.slides[0].id).toBe(`${item.id}:0`)
    const part = addItem(db, pl.id, { type: 'bible', translation: 'KJVS', reference: 'John 3:16-19', options: DEFAULT_BIBLE_OPTIONS }).items[1]
    expect(part.subtitle).toContain('missing')
    db.prepare('DELETE FROM bible_translations').run()
    const lost = getPlaylist(db, pl.id)!.items[0]
    expect([lost.missing, lost.slides]).toEqual([true, []])
    expect(lost.subtitle).toContain('not installed')
  })
  it('text slides in a service can have their own background image or video', () => {
    const db = testDb()
    const pl = createPlaylist(db, { name: 'Svc', eventName: '', serviceDate: null, isTemplate: false })
    const media = { assetId: 5, kind: 'video' as const, dim: 25, fit: 'cover' as const }
    const added = addItem(db, pl.id, { type: 'slide', title: 'Welcome', text: 'Hello', background: '#112233', media })
    expect(added.items[0].slides[0].media).toEqual(media)
    expect(added.items[0].custom?.media).toEqual(media)
    const next = { assetId: 6, kind: 'image' as const, dim: 0, fit: 'contain' as const }
    const edited = updateItem(db, pl.id, added.items[0].id, { slide: { title: 'Welcome', text: 'Hello', background: '#112233', media: next } })
    expect(edited.items[0].slides[0].media).toEqual(next)
    const plain = addItem(db, pl.id, { type: 'slide', title: 'Plain', text: 'x', background: '#000000' }).items[1]
    expect(plain.slides[0].media).toBeNull()
  })
})
