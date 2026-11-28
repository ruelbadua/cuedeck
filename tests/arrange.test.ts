import { describe, expect, it } from 'vitest'
import { changedGroups, planDrop } from '../src/shared/organize'
import { addItem, arrangeItems, createPlaylist, getPlaylist } from '../src/main/playlistRepo'
import { testDb } from './helpers'

// a  [G: b c]  d  [H: e]
const list = [{ id: 'a', group: '' }, { id: 'b', group: 'G' }, { id: 'c', group: 'G' }, { id: 'd', group: '' }, { id: 'e', group: 'H' }]
const view = (r: ReturnType<typeof planDrop<string>>) => r && r.order.map((id) => `${id}${r.groups.get(id) ? `:${r.groups.get(id)}` : ''}`).join(' ')

describe('dragging entries in and out of groups', () => {
  it('drops an entry into a group (at its end) from its heading', () => {
    expect(view(planDrop(list, { kind: 'item', id: 'a' }, { kind: 'into', name: 'G' }))).toBe('b:G c:G a:G d e:H')
    expect(view(planDrop(list, { kind: 'item', id: 'd' }, { kind: 'into', name: 'H' }))).toBe('a b:G c:G e:H d:H')
  })
  it('joins the group of the entry it is dropped above', () => {
    expect(view(planDrop(list, { kind: 'item', id: 'd' }, { kind: 'before', id: 'c' }))).toBe('a b:G d:G c:G e:H')
    expect(view(planDrop(list, { kind: 'item', id: 'e' }, { kind: 'before', id: 'a' }))).toBe('e a b:G c:G d')
  })
  it('leaves a group without deleting anything: above a group heading, or at the end', () => {
    expect(view(planDrop(list, { kind: 'item', id: 'c' }, { kind: 'beforeGroup', name: 'G' }))).toBe('a c b:G d e:H')
    expect(view(planDrop(list, { kind: 'item', id: 'b' }, { kind: 'end' }))).toBe('a c:G d e:H b')
    expect(planDrop(list, { kind: 'item', id: 'b' }, { kind: 'end' })!.order).toHaveLength(5)
  })
  it('moves between groups', () => {
    expect(view(planDrop(list, { kind: 'item', id: 'b' }, { kind: 'into', name: 'H' }))).toBe('a c:G d e:H b:H')
  })
  it('does nothing for a drop onto itself', () => {
    expect(planDrop(list, { kind: 'item', id: 'b' }, { kind: 'before', id: 'b' })).toBeNull()
    expect(planDrop(list, { kind: 'item', id: 'c' }, { kind: 'into', name: 'G' })).toBeNull()
    expect(planDrop(list, { kind: 'item', id: 'zzz' }, { kind: 'end' })).toBeNull()
  })
})

describe('dragging whole groups', () => {
  it('moves a group as one block and never splits another group', () => {
    expect(view(planDrop(list, { kind: 'group', name: 'H' }, { kind: 'before', id: 'a' }))).toBe('e:H a b:G c:G d')
    expect(view(planDrop(list, { kind: 'group', name: 'H' }, { kind: 'before', id: 'c' }))).toBe('a e:H b:G c:G d') // lands above G, not inside it
    expect(view(planDrop(list, { kind: 'group', name: 'G' }, { kind: 'end' }))).toBe('a d e:H b:G c:G')
    expect(view(planDrop(list, { kind: 'group', name: 'G' }, { kind: 'into', name: 'H' }))).toBe('a d e:H b:G c:G')
    expect(view(planDrop(list, { kind: 'group', name: 'H' }, { kind: 'beforeGroup', name: 'G' }))).toBe('a e:H b:G c:G d')
  })
  it('ignores a group dropped inside itself', () => {
    expect(planDrop(list, { kind: 'group', name: 'G' }, { kind: 'before', id: 'c' })).toBeNull()
    expect(planDrop(list, { kind: 'group', name: 'G' }, { kind: 'into', name: 'G' })).toBeNull()
  })
  it('lists which entries changed group', () => {
    const r = planDrop(list, { kind: 'item', id: 'a' }, { kind: 'into', name: 'G' })!
    expect([...changedGroups(list, r)]).toEqual([['G', ['a']]])
  })
})

describe('saving an arrangement of a service', () => {
  it('saves order and groups together, and refuses a stale order', () => {
    const db = testDb()
    const p = createPlaylist(db, { name: 'S', eventName: '', serviceDate: null, isTemplate: false })
    for (const t of ['One', 'Two', 'Three']) addItem(db, p.id, { type: 'slide', title: t, text: t, background: '#112233' })
    const ids = getPlaylist(db, p.id)!.items.map((i) => i.id)
    const after = arrangeItems(db, p.id, [ids[2], ids[0], ids[1]], { [ids[2]]: 'Welcome', [ids[0]]: 'Welcome' })
    expect(after.items.map((i) => `${i.title}:${i.group}`)).toEqual(['Three:Welcome', 'One:Welcome', 'Two:'])
    expect(() => arrangeItems(db, p.id, [ids[0], ids[1]], {})).toThrow(/changed/)
    expect(() => arrangeItems(db, p.id, [ids[0], ids[0], ids[1]], {})).toThrow()
  })
})
