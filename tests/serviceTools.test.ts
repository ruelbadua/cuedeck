import { describe, expect, it } from 'vitest'
import { creditLine, creditOnSlide, DEFAULT_CCLI, isCcliSettings, localDay, periodBack, songCredit, usageCsv, withCcliDefaults } from '../src/shared/ccli'
import { computeView, initialLive, reduceLive } from '../src/shared/liveReducer'
import { DEFAULT_SETTINGS, isSlide, validateSetting } from '../src/shared/validate'
import { playedKey, parseRunSheetOptions, runSheetHtml } from '../src/shared/runSheet'
import { formatDiagnostics, recentLogProblems, recoveryOffer, RECOVERY_WINDOW_MS } from '../src/shared/session'
import { recordSongUse, removeSongUse, usageReport } from '../src/main/usageRepo'
import { addItem, createPlaylist, getPlaylist, updateItem } from '../src/main/playlistRepo'
import { createSong, deleteSong, saveSong } from '../src/main/songRepo'
import { buildBrowserOutput } from '../src/shared/browserOutput'
import type { PlaylistFull, Slide } from '../src/shared/types'
import { song, testDb } from './helpers'

const credited = { title: 'Amazing Grace', author: 'John Newton', copyright: 'Public Domain', ccliNumber: '22025' }

describe('song credits', () => {
  it('builds the credit line from what the song has, and nothing for a song with no details', () => {
    expect(songCredit(credited)).toBe('“Amazing Grace” John Newton · © Public Domain · CCLI Song #22025')
    expect(songCredit({ ...credited, copyright: '© 2004 sixsteps Music' })).toContain('· © 2004 sixsteps Music ·')
    expect(songCredit({ ...credited, copyright: 'Copyright 1999 X' })).toContain('· Copyright 1999 X ·')
    expect(songCredit({ title: 'Untitled', author: '  ', copyright: '', ccliNumber: '' })).toBe('')
    expect(songCredit({ title: 'Song', author: '', copyright: '', ccliNumber: '7' })).toBe('“Song” · CCLI Song #7')
  })
  it('adds the church license only when there is a credit', () => {
    expect(creditLine('“A” B', ' 123 ')).toBe('“A” B · CCLI License #123')
    expect(creditLine('“A” B', '')).toBe('“A” B')
    expect(creditLine('', '123')).toBe('')
  })
  it('puts the credit on the right slides for each mode', () => {
    const on = (mode: Parameters<typeof creditOnSlide>[0], n: number) => Array.from({ length: n }, (_, i) => creditOnSlide(mode, i, n))
    expect(on('off', 3)).toEqual([false, false, false])
    expect(on('first', 3)).toEqual([true, false, false])
    expect(on('last', 3)).toEqual([false, false, true])
    expect(on('firstLast', 3)).toEqual([true, false, true])
    expect(on('firstLast', 1)).toEqual([true])
    expect(on('all', 2)).toEqual([true, true])
    expect(creditOnSlide('all', 5, 3)).toBe(false)
  })
  it('validates the settings and fills in defaults', () => {
    expect(DEFAULT_SETTINGS.ccli).toEqual(DEFAULT_CCLI)
    expect(validateSetting('ccli', { ...DEFAULT_CCLI, licenseNumber: '1234567', creditMode: 'last' }).ok).toBe(true)
    expect(validateSetting('ccli', { ...DEFAULT_CCLI, licenseNumber: '<script>' }).ok).toBe(false)
    expect(validateSetting('ccli', { ...DEFAULT_CCLI, creditMode: 'sometimes' }).ok).toBe(false)
    expect(validateSetting('ccli', { ...DEFAULT_CCLI, creditScale: 500 }).ok).toBe(false)
    expect(isCcliSettings(withCcliDefaults({ licenseNumber: '99' }))).toBe(true)
    expect(withCcliDefaults({ licenseNumber: 99 })).toEqual(DEFAULT_CCLI)
  })
})

describe('credit on the live slide', () => {
  const slide: Slide = { id: 's1', text: 'Words', background: '#000000', footer: '“A” B', songId: 4, notes: 'private' }
  it('shows the footer with the words, hides it with Clear text, and keeps it through Freeze', () => {
    let s = reduceLive(initialLive, { type: 'goLive', slide })
    expect(computeView(s).footer).toBe('“A” B')
    expect(s.current?.songId).toBeUndefined() // operator-only data never reaches the audience side
    expect(s.current?.notes).toBeUndefined()
    s = reduceLive(s, { type: 'freeze' })
    s = reduceLive(s, { type: 'goLive', slide: { id: 's2', text: 'Other', background: '#000000' } })
    expect(computeView(s).footer).toBe('“A” B')
    s = reduceLive(reduceLive(s, { type: 'freeze' }), { type: 'clearText' })
    expect(computeView(s).footer).toBeUndefined()
  })
  it('accepts a footer and song id on a live slide, within limits', () => {
    expect(isSlide(slide)).toBe(true)
    expect(isSlide({ ...slide, footer: 'x'.repeat(401) })).toBe(false)
    expect(isSlide({ ...slide, songId: -1 })).toBe(false)
  })
  it('sends the footer and its size to browser sources', () => {
    const live = reduceLive(initialLive, { type: 'goLive', slide })
    const o = buildBrowserOutput(live, { timers: {}, messages: [], props: [], revision: 0 }, { transitionType: 'cut', transitionMs: 0, width: 1920, height: 1080, creditScale: 140 })
    expect(o.frame.footer).toBe('“A” B')
    expect(o.creditScale).toBe(140)
  })
})

describe('CCLI usage', () => {
  it('counts a song once per day, snapshots its details, and ignores unknown songs', () => {
    const db = testDb()
    const a = createSong(db, song({ ...credited }))
    const b = createSong(db, song({ title: 'Second', ccliNumber: '' }))
    expect(recordSongUse(db, a.id, '2026-11-01')).toBe(true)
    expect(recordSongUse(db, a.id, '2026-11-01')).toBe(false) // the chorus again, same service
    recordSongUse(db, a.id, '2026-11-08')
    recordSongUse(db, b.id, '2026-11-08')
    recordSongUse(db, a.id, '2026-12-01') // outside the period
    expect(recordSongUse(db, 9999, '2026-11-08')).toBe(false)
    const r = usageReport(db, '2026-11-01', '2026-11-30')
    expect(r.rows.map((x) => [x.title, x.uses])).toEqual([['Amazing Grace', 2], ['Second', 1]])
    expect(r.rows[0]).toMatchObject({ ccliNumber: '22025', dates: ['2026-11-01', '2026-11-08'] })
    expect(r.totalUses).toBe(3)
  })
  it('keeps reporting a song after it is deleted, and picks up a corrected CCLI number', () => {
    const db = testDb()
    const a = createSong(db, song({ title: 'Gone', ccliNumber: '' }))
    recordSongUse(db, a.id, '2026-10-04')
    saveSong(db, a.id, song({ title: 'Gone', ccliNumber: '555' }))
    recordSongUse(db, a.id, '2026-10-11')
    deleteSong(db, a.id)
    const r = usageReport(db, '2026-10-01', '2026-10-31')
    expect(r.rows).toHaveLength(1)
    expect(r.rows[0]).toMatchObject({ title: 'Gone', ccliNumber: '555', uses: 2 })
  })
  it('removes a mistaken use and rejects bad periods', () => {
    const db = testDb()
    const a = createSong(db, song())
    recordSongUse(db, a.id, '2026-10-04')
    removeSongUse(db, a.id, '2026-10-04')
    expect(usageReport(db, '2026-10-01', '2026-10-31').rows).toEqual([])
    expect(() => usageReport(db, '2026-10-31', '2026-10-01')).toThrow(/after the end/)
    expect(() => usageReport(db, 'yesterday', '2026-10-01')).toThrow()
    expect(() => recordSongUse(db, a.id, '2026-13-45')).toThrow()
  })
  it('writes a CSV that survives commas, quotes and spreadsheet formulas', () => {
    const csv = usageCsv({ from: '2026-01-01', to: '2026-06-30', totalUses: 2, rows: [
      { songId: 1, title: 'Holy, Holy, Holy', author: 'Reginald "Reg" Heber', copyright: '=HYPERLINK("x")', ccliNumber: '1156', uses: 2, dates: ['2026-01-04', '2026-02-01'] }
    ] }, '12345')
    const lines = csv.split('\r\n')
    expect(lines[0]).toBe('CCLI License,12345')
    expect(lines[3]).toBe('Title,Author,Copyright,CCLI Song Number,Times used,Dates')
    expect(lines[4]).toBe('"Holy, Holy, Holy","Reginald ""Reg"" Heber","\'=HYPERLINK(""x"")",1156,2,2026-01-04 2026-02-01')
  })
  it('works out local days and reporting periods', () => {
    expect(localDay(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05')
    expect(periodBack(new Date(2026, 6, 15), 6)).toEqual({ from: '2026-01-16', to: '2026-07-15' })
  })
})

describe('service items carry the song credit', () => {
  it('gives song items their credit, and other items none', () => {
    const db = testDb()
    const s = createSong(db, song({ ...credited }))
    const p = createPlaylist(db, { name: 'Sunday', eventName: '', serviceDate: '2026-11-01', isTemplate: false })
    addItem(db, p.id, { type: 'song', songId: s.id })
    const got = addItem(db, p.id, { type: 'slide', title: 'Welcome', text: 'Hi', background: '#112233' })
    expect(got.items[0].credit).toBe(songCredit(credited))
    expect(got.items[1].credit).toBeUndefined()
  })
})

describe('run sheet', () => {
  const build = (): PlaylistFull => {
    const db = testDb()
    const s = createSong(db, song({ key: 'G' }))
    const p = createPlaylist(db, { name: 'Sunday <Morning>', eventName: 'Worship', serviceDate: '2026-11-01', isTemplate: false })
    addItem(db, p.id, { type: 'slide', title: 'Welcome', text: 'Welcome & good morning', background: '#112233' })
    const withSong = addItem(db, p.id, { type: 'song', songId: s.id })
    const songItem = withSong.items[1]
    updateItem(db, p.id, songItem.id, { notes: 'Start a cappella', transpose: 2 })
    return getPlaylist(db, p.id)!
  }
  it('lists the items in order with keys and notes, escaping everything', () => {
    const p = build()
    const html = runSheetHtml(p, 'Grace & Peace Church', { lyrics: false, notes: true, keys: true }, new Date(2026, 10, 1, 8, 0))
    expect(html).toContain('Sunday &lt;Morning&gt;')
    expect(html).toContain('Grace &amp; Peace Church')
    expect(html.indexOf('Welcome')).toBeLessThan(html.indexOf('Amazing Grace'))
    expect(html).toContain('Start a cappella')
    expect(html).toContain('>A <small>(written G)</small>')
    expect(html).not.toContain('<script')
    expect(html).not.toContain('Amazing grace how sweet') // words only when asked for
  })
  it('includes the words when asked, and leaves out notes and keys when not', () => {
    const p = build()
    const html = runSheetHtml(p, 'Church', { lyrics: true, notes: false, keys: false })
    expect(html).toContain('Amazing grace how sweet the sound<br>That saved a wretch like me')
    expect(html).toContain('Chorus')
    expect(html).not.toContain('Start a cappella')
    expect(html).not.toContain('class="key"')
  })
  it('works out the played key and validates options', () => {
    expect(playedKey({ type: 'song', baseKey: 'G', transpose: 2 })).toBe('A')
    expect(playedKey({ type: 'song', baseKey: 'Eb', transpose: -1 })).toBe('D')
    expect(playedKey({ type: 'slide', baseKey: 'G', transpose: 0 })).toBe('')
    expect(parseRunSheetOptions({ lyrics: true, notes: false, keys: true })).toEqual({ lyrics: true, notes: false, keys: true })
    expect(parseRunSheetOptions({ lyrics: 'yes' })).toBeNull()
  })
})

describe('restore after a crash', () => {
  const now = Date.parse('2026-11-01T10:30:00Z')
  const saved = { slide: { id: 'x', text: 'Verse one\nline two', background: '#000000', group: 'Amazing Grace', label: 'Verse 1' }, savedAt: '2026-11-01T10:20:00Z' }
  it('offers the last slide only after an unclean exit, recently, with something live', () => {
    expect(recoveryOffer(saved, false, now)).toMatchObject({ title: 'Amazing Grace · Verse 1' })
    expect(recoveryOffer(saved, undefined, now)).not.toBeNull() // first run of this version: no flag saved yet
    expect(recoveryOffer(saved, true, now)).toBeNull()
    expect(recoveryOffer({ ...saved, slide: null }, false, now)).toBeNull()
    expect(recoveryOffer(saved, false, Date.parse(saved.savedAt) + RECOVERY_WINDOW_MS + 1)).toBeNull()
    expect(recoveryOffer({ ...saved, slide: { id: '', text: 1 } }, false, now)).toBeNull()
    expect(recoveryOffer('junk', false, now)).toBeNull()
  })
  it('names an untitled slide by its first line', () => {
    expect(recoveryOffer({ ...saved, slide: { id: 'y', text: '\n  Welcome everyone  \n', background: '#000000' } }, false, now)?.title).toBe('Welcome everyone')
  })
})

describe('diagnostics', () => {
  it('keeps only recent warnings and errors from the log', () => {
    const log = ['a [info] started', 'b [warn] slow', 'c [error] boom', 'd [info] ok'].join('\n')
    expect(recentLogProblems(log)).toEqual(['b [warn] slow', 'c [error] boom'])
    expect(recentLogProblems(Array.from({ length: 30 }, (_, i) => `${i} [error] e`).join('\n'), 5)).toHaveLength(5)
  })
  it('formats a readable report', () => {
    const text = formatDiagnostics({
      appVersion: '0.1.0', electron: '33.2.0', chrome: '130', node: '20', os: 'win32 10.0 x64', locale: 'en-US', dbVersion: 7,
      displays: [{ label: 'Built-in', width: 1920, height: 1080, primary: true }], userData: 'C:/data', logFile: 'C:/data/logs/app.log',
      counts: { songs: 12 }, recentErrors: []
    }, new Date('2026-11-01T00:00:00Z'))
    expect(text).toContain('Database schema version 7')
    expect(text).toContain('1. Built-in 1920×1080 (main)')
    expect(text).toContain('Library: 12 songs')
    expect(text).toContain('  none')
  })
})
