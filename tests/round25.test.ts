import { afterEach, describe, expect, it } from 'vitest'
import { execFileSync } from 'child_process'
import { existsSync, mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { arrangeSections, arrangementShort, baseSlideId, parseArrangements } from '../src/shared/arrangements'
import { driftSec, driftText, EMPTY_CLOCK, expectedEnd, fmtClockDuration, fmtMinutes, itemLive, spentOn, totalPlannedSec } from '../src/shared/serviceTiming'
import { DEFAULT_DUCKING, musicVolume, soundOnAir } from '../src/shared/ducking'
import { convertArgs, ffmpegProgress, needsConversion } from '../src/shared/media'
import { localKind } from '../src/shared/localFiles'
import { parseItemPatch, parseSongInput, isPropDef } from '../src/shared/validate'
import { addItem, createPlaylist, duplicatePlaylist, getPlaylist, updateItem } from '../src/main/playlistRepo'
import { createSong, getSong, saveSong } from '../src/main/songRepo'
import { ensureDirs, importFiles } from '../src/main/mediaFiles'
import { convertForLibrary } from '../src/main/mediaConvert'
import { song, testDb } from './helpers'

const cleanup: string[] = []
afterEach(() => { for (const d of cleanup.splice(0)) rmSync(d, { recursive: true, force: true }) })

describe('song arrangements', () => {
  const secs = song().sections
  it('puts sections in order, repeats them with their own ids, and skips names that are gone', () => {
    const a = arrangeSections(secs, ['Chorus', 'Verse 1', 'chorus', 'Bridge'])
    expect(a.map((s) => s.id)).toEqual(['b', 'a', 'b~2'])
    expect(a[2].slides.map((s) => s.id)).toEqual(['b1~2', 'b2~2'])
    expect(baseSlideId('b2~2')).toBe('b2')
    expect(arrangementShort(['Verse 1', 'Chorus', 'Pre-chorus', 'Bridge 2'])).toBe('V1 C PC B2')
    expect(parseArrangements([{ id: 'x', name: ' Short ', order: ['Chorus'] }, { id: 'x', name: 'dup', order: [] }, { id: '../', name: 'bad', order: [] }])).toEqual([{ id: 'x', name: 'Short', order: ['Chorus'] }])
  })
  it('is saved with the song, survives an edit, and plays in a service when chosen', () => {
    const db = testDb()
    const s = createSong(db, { ...song(), arrangements: [{ id: 'short', name: 'Short', order: ['Chorus', 'Verse 1', 'Chorus'] }] })
    expect(getSong(db, s.id)!.arrangements).toEqual([{ id: 'short', name: 'Short', order: ['Chorus', 'Verse 1', 'Chorus'] }])
    // Saving the song again (its sections get new ids) keeps the arrangement working, because it uses the names.
    saveSong(db, s.id, getSong(db, s.id)!)
    const p = createPlaylist(db, { name: 'Sunday', eventName: '', serviceDate: null, isTemplate: false })
    const item = addItem(db, p.id, { type: 'song', songId: s.id }).items[0]
    expect(item.arrangements).toEqual([{ id: 'short', name: 'Short' }])
    expect(item.slides).toHaveLength(3)
    const after = updateItem(db, p.id, item.id, { arrangement: 'short' }).items[0]
    expect(after.arrangement).toEqual({ id: 'short', name: 'Short', short: 'C V1 C' })
    expect(after.slides.map((x) => x.label)).toEqual(['Chorus', 'Chorus', 'Verse 1', 'Chorus', 'Chorus'])
    expect(new Set(after.slides.map((x) => x.id)).size).toBe(5)
    expect(after.subtitle).toMatch(/^Short/)
    expect(updateItem(db, p.id, item.id, { arrangement: null }).items[0].slides).toHaveLength(3)
    expect(parseSongInput({ ...song(), arrangements: [{ id: 'a', name: '', order: [] }] }).ok).toBe(false)
  })
})

describe('service timing', () => {
  const items = [{ id: 1, plannedSec: 300 }, { id: 2, plannedSec: 600 }, { id: 3, plannedSec: null }, { id: 4, plannedSec: 120 }]
  it('starts with the first item live and adds up each item’s time', () => {
    let c = itemLive(EMPTY_CLOCK, 1, 0)
    expect(c.startedAt).toBe(0)
    c = itemLive(c, 2, 400_000) // item 1 ran 400 s (planned 300): 100 s behind when item 2 starts
    expect(spentOn(c, 1, 400_000)).toBe(400_000)
    expect(driftSec(items, c, 400_000)).toBe(100)
    expect(driftSec(items, c, 1_100_000)).toBe(200) // item 2 has run 700 s of its 600
    c = itemLive(c, 1, 1_100_000); c = itemLive(c, 2, 1_160_000) // back to item 1 for a minute, then on
    expect(spentOn(c, 1, 1_200_000)).toBe(460_000)
    expect(totalPlannedSec(items)).toBe(1020)
    expect(expectedEnd(items, { ...EMPTY_CLOCK }, 0)).toBe(1_020_000)
    expect(driftText(100)).toBe('2 min behind'); expect(driftText(-61)).toBe('1 min ahead'); expect(driftText(20)).toBe('on time')
    expect(fmtClockDuration(3_725_000)).toBe('1:02:05'); expect(fmtMinutes(4500)).toBe('1 h 15 min')
  })
  it('checks planned time and hotkeys, and keeps them with the item (and its copies)', () => {
    expect(parseItemPatch({ plannedSec: 480 })).toEqual({ ok: true, value: { plannedSec: 480 } })
    expect(parseItemPatch({ plannedSec: 0 })).toEqual({ ok: true, value: { plannedSec: null } })
    expect(parseItemPatch({ plannedSec: -1 }).ok).toBe(false)
    expect(parseItemPatch({ hotkey: 'shift+g' })).toEqual({ ok: true, value: { hotkey: 'Shift+G' } })
    expect(parseItemPatch({ hotkey: 'Escape' }).ok).toBe(false)
    const db = testDb()
    const p = createPlaylist(db, { name: 'Sunday', eventName: '', serviceDate: null, isTemplate: false })
    addItem(db, p.id, { type: 'slide', title: 'Welcome', text: 'Hi', background: '#112233' })
    const two = addItem(db, p.id, { type: 'slide', title: 'Offering', text: 'Give', background: '#112233' }).items
    updateItem(db, p.id, two[0].id, { plannedSec: 300, hotkey: 'G' })
    const moved = updateItem(db, p.id, two[1].id, { hotkey: 'G' }) // one key, one item
    expect(moved.items.map((i) => [i.plannedSec, i.hotkey])).toEqual([[300, null], [null, 'G']])
    const copy = duplicatePlaylist(db, p.id)
    expect(getPlaylist(db, copy.id)!.items.map((i) => i.hotkey)).toEqual([null, 'G'])
  })
})

describe('announcement loop and ducking', () => {
  it('accepts a slideshow prop', () => {
    const base = { id: 'p1', name: 'Announcements', kind: 'slideshow', assetId: null, text: '', timerId: null, x: 0, y: 0, w: 100, h: 100, opacity: 100, color: '#ffffff', fontScale: 100 }
    expect(isPropDef({ ...base, presentationId: 3, interval: 8 })).toBe(true)
    expect(isPropDef({ ...base, presentationId: 3, interval: 1 })).toBe(false)
  })
  it('lowers the music only while something with sound is on air', () => {
    expect(soundOnAir({ videoPlaying: true, videoMuted: false, videoVolume: 1, cameraSound: false })).toBe(true)
    expect(soundOnAir({ videoPlaying: true, videoMuted: true, videoVolume: 1, cameraSound: false })).toBe(false)
    expect(soundOnAir({ videoPlaying: false, videoMuted: false, videoVolume: 1, cameraSound: true })).toBe(true)
    expect(musicVolume(0.8, false, DEFAULT_DUCKING, true)).toBeCloseTo(0.2)
    expect(musicVolume(0.8, false, { ...DEFAULT_DUCKING, on: false }, true)).toBe(0.8)
    expect(musicVolume(0.8, true, DEFAULT_DUCKING, false)).toBe(0)
  })
})

describe('converting videos on import', () => {
  it('knows what to convert and how', () => {
    expect([needsConversion('a.MOV'), needsConversion('b.mkv'), needsConversion('c.wma'), needsConversion('d.mp4')]).toEqual(['video', 'video', 'audio', null])
    expect(localKind('clip.mov')).toBe('video')
    expect(convertArgs('in.mov', 'out.mp4', 'video')).toEqual(expect.arrayContaining(['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart']))
    expect(convertArgs('in.wma', 'out.m4a', 'audio')).toEqual(expect.arrayContaining(['-vn', '-c:a', 'aac']))
    const st = { duration: null as number | null }
    expect(ffmpegProgress('  Duration: 00:00:10.00, start: 0', st)).toBeNull()
    expect(ffmpegProgress('frame=  50 fps=0 time=00:00:05.00 bitrate=', st)).toBeCloseTo(0.5)
  })
  const ff = ['/usr/bin/ffmpeg', '/usr/local/bin/ffmpeg'].find((p) => existsSync(p))
  it.skipIf(!ff)('turns a real MOV into an MP4 in the library (when ffmpeg is installed)', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'conv-')); cleanup.push(tmp)
    const mov = join(tmp, 'Welcome loop.mov')
    execFileSync(ff!, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=25:duration=2', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-c:v', 'mpeg4', '-c:a', 'pcm_s16le', '-shortest', mov])
    const db = testDb(); const dirs = await ensureDirs(join(tmp, 'media'))
    const steps: number[] = []
    const r = await importFiles(db, dirs, [mov], (src) => convertForLibrary(ff!, src, join(tmp, 'work'), (p) => steps.push(p)))
    expect(r.errors).toEqual([])
    expect(r.added.map((a) => [a.name, a.type, a.mime])).toEqual([['Welcome loop', 'video', 'video/mp4']])
    expect(steps.at(-1)).toBe(1)
    const without = await importFiles(db, dirs, [mov])
    expect(without.errors[0]).toMatch(/needs ffmpeg/)
  }, 60_000)
})
