import { describe, expect, it, vi } from 'vitest'
vi.mock('electron', () => ({ net: {} }))
import { dueActions, isSchedule, isScheduledAction, nextRun, upcoming, type ScheduledAction } from '../src/shared/schedule'
import { around, isMarkers, parseMarkers } from '../src/shared/markers'
import { BIBLE_CATALOG, catalogByLanguage, catalogMeta, catalogUrl, BEBLIA_COMMIT } from '../src/shared/bibleCatalog'
import { validateMeta } from '../src/shared/bibleImport'
import { validateSetting } from '../src/shared/validate'
import { installCatalogBible } from '../src/main/bibleCatalog'
import { getAsset, insertAsset, setMarkers } from '../src/main/mediaRepo'
import { testDb } from './helpers'

const act = (p: Partial<ScheduledAction> = {}): ScheduledAction => ({ id: 'a1', name: 'Countdown', enabled: true, time: '09:55', days: [0], date: null, do: { type: 'countdown' }, ...p })
const sunday = (h: number, m: number) => new Date(2026, 10, 29, h, m) // 29 Nov 2026 is a Sunday

describe('scheduled actions', () => {
  it('checks what can be scheduled', () => {
    expect(isScheduledAction(act())).toBe(true)
    expect(isScheduledAction(act({ time: '25:00' }))).toBe(false)
    expect(isScheduledAction(act({ days: [], date: null }))).toBe(false)
    expect(isScheduledAction(act({ days: [], date: '2026-12-24', do: { type: 'goLiveItem', playlistId: 3, itemId: 9 } }))).toBe(true)
    expect(isScheduledAction(act({ do: { type: 'macro', macroId: '../x' } }))).toBe(false)
    expect(isSchedule([act(), act()])).toBe(false) // the same id twice
    expect(validateSetting('schedule', [act()]).ok).toBe(true)
  })
  it('runs at its minute, up to two minutes late, once a day, only on its days', () => {
    const list = [act()]
    expect(dueActions(list, sunday(9, 54), {})).toEqual([])
    expect(dueActions(list, sunday(9, 55), {}).map((a) => a.id)).toEqual(['a1'])
    expect(dueActions(list, sunday(9, 57), {})).toHaveLength(1)
    expect(dueActions(list, sunday(9, 58), {})).toEqual([]) // too late: the moment has passed
    expect(dueActions(list, sunday(9, 55), { a1: '2026-11-29' })).toEqual([]) // already done today
    expect(dueActions(list, new Date(2026, 10, 30, 9, 55), {})).toEqual([]) // Monday
    expect(dueActions([act({ enabled: false })], sunday(9, 55), {})).toEqual([])
    expect(dueActions([act({ days: [], date: '2026-11-29' })], sunday(9, 55), {})).toHaveLength(1)
  })
  it('knows when each runs next', () => {
    const sat = new Date(2026, 10, 28, 20, 0)
    expect(nextRun(act(), sat)?.toString()).toBe(sunday(9, 55).toString())
    expect(nextRun(act({ days: [], date: '2026-11-01' }), sat)).toBeNull()
    const u = upcoming([act(), act({ id: 'a2', time: '09:30' })], sat)
    expect([u?.action.id, u?.at.getHours(), u?.at.getMinutes()]).toEqual(['a2', 9, 30])
  })
})

describe('video markers', () => {
  it('keeps them tidy and in time order', () => {
    const m = parseMarkers([{ id: 'b', name: ' Chorus ', ms: 72_400.4 }, { id: 'a', name: 'Intro', ms: 0 }, { id: 'a', name: 'dup', ms: 5 }, { id: 'x', name: '', ms: 3 }])
    expect(m).toEqual([{ id: 'a', name: 'Intro', ms: 0 }, { id: 'b', name: 'Chorus', ms: 72_400 }])
    expect(isMarkers(m)).toBe(true)
    expect(isMarkers([{ id: 'b', name: 'B', ms: 9 }, { id: 'a', name: 'A', ms: 1 }])).toBe(false) // not in order
    expect(around(m, 30_000)).toEqual({ previous: m[0], next: m[1] })
    expect(around(m, 72_500).previous?.name).toBe('Chorus')
  })
  it('are saved with the file', () => {
    const db = testDb()
    const a = insertAsset(db, { category: 'video', name: 'Testimony', fileName: 'x.mp4', sha256: 'abc', sizeBytes: 1, mime: 'video/mp4' })
    expect(getAsset(db, a.id)!.markers).toBeUndefined()
    setMarkers(db, a.id, [{ id: 'm1', name: 'Story starts', ms: 95_000 }])
    expect(getAsset(db, a.id)!.markers).toEqual([{ id: 'm1', name: 'Story starts', ms: 95_000 }])
    setMarkers(db, a.id, [])
    expect(getAsset(db, a.id)!.markers).toBeUndefined()
  })
})

describe('Bible download catalogue', () => {
  it('lists public-domain translations with valid details, from one pinned source', () => {
    expect(new Set(BIBLE_CATALOG.map((b) => b.id)).size).toBe(BIBLE_CATALOG.length)
    expect(new Set(BIBLE_CATALOG.map((b) => b.abbreviation)).size).toBe(BIBLE_CATALOG.length)
    for (const b of BIBLE_CATALOG) {
      expect(validateMeta(catalogMeta(b))).toBeNull()
      expect(catalogUrl(b.file)).toBe(`https://raw.githubusercontent.com/Beblia/Holy-Bible-XML-Format/${BEBLIA_COMMIT}/${b.file}`)
    }
    expect(catalogByLanguage()[0].language).toBe('en')
    expect(catalogByLanguage().length).toBe(16)
  })
  const xml = (verses: number) => {
    let s = '<bible translation="Test"><testament name="Old">'
    let n = 0
    for (let book = 1; n < verses; book++) { s += `<book number="${book}">`; for (let c = 1; c <= 20 && n < verses; c++) { s += `<chapter number="${c}">`; for (let v = 1; v <= 30 && n < verses; v++, n++) s += `<verse number="${v}">Verse ${n}</verse>`; s += '</chapter>' } s += '</book>' }
    return s + '</testament></bible>'
  }
  const fake = (body: string, status = 200, length?: number) => async () => ({ ok: status === 200, status, headers: { get: () => String(length ?? body.length) }, body: new Response(body).body, text: async () => body })
  it('downloads, checks and adds a translation, once', async () => {
    const db = testDb()
    const steps: number[] = []
    const t = await installCatalogBible(db, 'kjv', (p) => steps.push(p), fake(xml(6000)) as never)
    expect([t.abbreviation, t.name, t.verseCount]).toEqual(['KJV', 'King James Version', 6000])
    expect(t.copyright).toBe('Public domain (1769)')
    expect(steps.at(-1)).toBe(1)
    const again = await installCatalogBible(db, 'kjv', undefined, (async () => { throw new Error('should not download again') }) as never)
    expect(again.id).toBe(t.id)
  })
  it('refuses unknown ids, failed downloads, huge files and incomplete text', async () => {
    const db = testDb()
    await expect(installCatalogBible(db, 'niv', undefined, fake('') as never)).rejects.toThrow(/not in the list/)
    await expect(installCatalogBible(db, 'asv', undefined, fake('', 404) as never)).rejects.toThrow(/404/)
    await expect(installCatalogBible(db, 'asv', undefined, fake('x', 200, 90_000_000) as never)).rejects.toThrow(/larger than expected/)
    await expect(installCatalogBible(db, 'asv', undefined, fake(xml(100)) as never)).rejects.toThrow(/incomplete/)
    await expect(installCatalogBible(db, 'asv', undefined, (async () => { throw new Error('offline') }) as never)).rejects.toThrow(/internet/)
  })
})
