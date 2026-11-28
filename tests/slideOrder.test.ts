import { describe, expect, it } from 'vitest'
import { applySlideOrder, isSlideOrder } from '../src/shared/organize'
import { addItem, createPlaylist, duplicatePlaylist, getPlaylist, updateItem } from '../src/main/playlistRepo'
import { createSong, getSong, saveSong } from '../src/main/songRepo'
import { parseItemPatch } from '../src/shared/validate'
import { song, testDb } from './helpers'

describe('slide order for one service', () => {
  it('applies a valid order and ignores one that no longer fits', () => {
    expect(applySlideOrder(['a', 'b', 'c'], [2, 0, 1])).toEqual(['c', 'a', 'b'])
    expect(applySlideOrder(['a', 'b', 'c'], [1, 0])).toEqual(['a', 'b', 'c']) // slides were added since
    expect(applySlideOrder(['a', 'b'], [0, 0])).toEqual(['a', 'b'])
    expect(isSlideOrder([1, 0], 2)).toBe(true)
    expect(parseItemPatch({ slideOrder: [1, 1] }).ok).toBe(false)
    expect(parseItemPatch({ slideOrder: null }).ok).toBe(true)
  })
  it('reorders a song’s slides in this service only, keeps the key change, survives a song save and copies with the service', () => {
    const db = testDb()
    const s = createSong(db, song())
    const p = createPlaylist(db, { name: 'P', eventName: '', serviceDate: null, isTemplate: false })
    const item = addItem(db, p.id, { type: 'song', songId: s.id }).items[0]
    const labels = (it = getPlaylist(db, p.id)!.items[0]) => it.slides.map((x) => x.text.split('\n')[0])
    const original = labels()
    updateItem(db, p.id, item.id, { transpose: 2 })
    let after = updateItem(db, p.id, item.id, { slideOrder: [2, 0, 1] }).items[0]
    expect(labels(after)).toEqual([original[2], original[0], original[1]])
    expect(after.slideOrder).toEqual([2, 0, 1])
    expect(after.transpose).toBe(2) // the key change is kept
    after = updateItem(db, p.id, item.id, { transpose: 0 }).items[0]
    expect(after.slideOrder).toEqual([2, 0, 1]) // and the order is kept when the key changes
    expect(getSong(db, s.id)!.sections[0].slides[0].body).toContain('Amazing grace') // the library song is untouched
    const full = getSong(db, s.id)!
    const { id, createdAt: _c, updatedAt: _u, ...input } = full
    saveSong(db, id, input) // new slide ids, same slides: the order still applies
    expect(labels()).toEqual([original[2], original[0], original[1]])
    const copy = duplicatePlaylist(db, p.id)
    expect(copy.items[0].slides.map((x) => x.text.split('\n')[0])).toEqual([original[2], original[0], original[1]])
    after = updateItem(db, p.id, item.id, { slideOrder: null }).items[0]
    expect(labels(after)).toEqual(original)
    expect(after.slideOrder).toBeUndefined()
  })
})
