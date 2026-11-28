import { describe, expect, it } from 'vitest'
import { addItem, createPlaylist, duplicatePlaylist, getPlaylist, listPlaylists, reorderPlaylists, setItemGroup, setPlaylistGroup } from '../src/main/playlistRepo'
import { createPresentation, duplicatePresentation, getPresentation, listPresentations, reorderPresentations, savePresentation, setPresentationGroup } from '../src/main/presentationRepo'
import { cleanGroup, groupNames, moveId, sectionsOf } from '../src/shared/organize'
import { DEFAULT_FORMAT } from '../src/shared/format'
import { newPresSlide } from '../src/shared/slideElements'
import { parsePresentationInput } from '../src/shared/validate'
import type { PresentationInput } from '../src/shared/types'
import { testDb } from './helpers'

const meta = (name: string) => ({ name, eventName: '', serviceDate: null, isTemplate: false })
let n = 0
const pin = (title: string): PresentationInput => ({
  title, category: 'sermon', isTemplate: false, background: '#101820', backgroundMedia: null, format: { ...DEFAULT_FORMAT },
  slides: [newPresSlide('text', () => `g${++n}`, 'A')]
})

describe('group names and ordering helpers', () => {
  it('cleans names: trimmed, single spaces, no control characters, at most 60', () => {
    expect(cleanGroup('  Sunday \n  AM  ')).toBe('Sunday AM')
    expect(cleanGroup(42)).toBe('')
    expect(cleanGroup('x'.repeat(100))).toHaveLength(60)
  })
  it('moves an id and leaves unknown ids and the input alone', () => {
    const a = [1, 2, 3, 4]
    expect(moveId(a, 4, 0)).toEqual([4, 1, 2, 3])
    expect(moveId(a, 1, 99)).toEqual([2, 3, 4, 1])
    expect(moveId(a, 9, 0)).toEqual([1, 2, 3, 4])
    expect(a).toEqual([1, 2, 3, 4])
  })
  it('splits a list into loose entries and groups in first-seen order', () => {
    const items = [{ g: 'B' }, { g: '' }, { g: 'A' }, { g: 'B' }]
    const s = sectionsOf(items, (i) => i.g)
    expect(s.map((x) => [x.name, x.items.length])).toEqual([['', 1], ['B', 2], ['A', 1]])
    expect(groupNames(items, (i) => i.g)).toEqual(['B', 'A'])
  })
})

describe('playlists: groups and order', () => {
  it('groups and ungroups a service, and a copy stays in the same group', () => {
    const db = testDb()
    const p = createPlaylist(db, meta('Sunday'))
    setPlaylistGroup(db, p.id, '  November ')
    expect(listPlaylists(db, false)[0].group).toBe('November')
    const copy = duplicatePlaylist(db, p.id)
    expect(listPlaylists(db, false).find((x) => x.id === copy.id)!.group).toBe('November')
    setPlaylistGroup(db, p.id, '')
    expect(listPlaylists(db, false).find((x) => x.id === p.id)!.group).toBe('')
    expect(() => setPlaylistGroup(db, 999, 'x')).toThrow()
  })
  it('keeps a hand-made order, and puts services added later after it', () => {
    const db = testDb()
    const a = createPlaylist(db, meta('A')), b = createPlaylist(db, meta('B')), c = createPlaylist(db, meta('C'))
    reorderPlaylists(db, [c.id, a.id, b.id])
    expect(listPlaylists(db, false).map((x) => x.name)).toEqual(['C', 'A', 'B'])
    createPlaylist(db, meta('D'))
    expect(listPlaylists(db, false).map((x) => x.name)).toEqual(['C', 'A', 'B', 'D'])
  })
  it('groups service items, only inside their own playlist, and a duplicate keeps the groups', () => {
    const db = testDb()
    const p = createPlaylist(db, meta('Sunday')), other = createPlaylist(db, meta('Other'))
    const slide = (t: string) => ({ type: 'slide' as const, title: t, text: t, background: '#112233' })
    addItem(db, p.id, slide('Welcome')); addItem(db, p.id, slide('Song')); const full = addItem(db, p.id, slide('Prayer'))
    const otherFull = addItem(db, other.id, slide('Elsewhere'))
    const ids = full.items.map((i) => i.id)
    const g = setItemGroup(db, p.id, [ids[1], ids[2], otherFull.items[0].id], 'Worship')
    expect(g.items.map((i) => i.group)).toEqual(['', 'Worship', 'Worship'])
    expect(getPlaylist(db, other.id)!.items[0].group).toBe('')
    expect(duplicatePlaylist(db, p.id).items.map((i) => i.group)).toEqual(['', 'Worship', 'Worship'])
    expect(setItemGroup(db, p.id, [ids[1]], '').items.map((i) => i.group)).toEqual(['', '', 'Worship'])
  })
})

describe('presentations: groups and order', () => {
  it('groups, orders and duplicates presentations without touching their slides', () => {
    const db = testDb()
    const a = createPresentation(db, pin('Alpha')), b = createPresentation(db, pin('Bravo'))
    setPresentationGroup(db, a.id, 'Sermons')
    expect(listPresentations(db, { query: '', templates: false, trashed: false }).find((x) => x.id === a.id)!.group).toBe('Sermons')
    savePresentation(db, a.id, { ...pin('Alpha 2'), slides: getPresentation(db, a.id)!.slides }) // saving the content never ungroups
    expect(listPresentations(db, { query: '', templates: false, trashed: false }).find((x) => x.id === a.id)!.group).toBe('Sermons')
    const copy = duplicatePresentation(db, a.id)
    expect(listPresentations(db, { query: '', templates: false, trashed: false }).find((x) => x.id === copy.id)!.group).toBe('Sermons')
    reorderPresentations(db, [b.id, a.id])
    expect(listPresentations(db, { query: '', templates: false, trashed: false }).slice(0, 2).map((x) => x.id)).toEqual([b.id, a.id])
  })
  it('stores a slide group, and refuses an oversized one', () => {
    const db = testDb()
    const slides = [{ ...newPresSlide('text', () => 'x1', 'One'), group: 'Intro' }, newPresSlide('text', () => 'x2', 'Two')]
    const p = createPresentation(db, { ...pin('Grouped'), slides })
    expect(getPresentation(db, p.id)!.slides.map((s) => s.group ?? '')).toEqual(['Intro', ''])
    expect(parsePresentationInput({ ...pin('T'), slides: [{ ...slides[0], group: 'g'.repeat(61) }] }).ok).toBe(false)
  })
})
