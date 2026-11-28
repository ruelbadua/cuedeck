import { mkdtemp, readdir, rm, writeFile, access } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import { MediaController } from '../src/main/mediaController'
import { assetPath, ensureDirs, findMissing, importFile, importFiles, previewUnused, purgeAssets, replaceFile, saveMeta } from '../src/main/mediaFiles'
import { getAsset, listAssets, renameAsset, restoreAsset, setCategory, trashAsset, usage } from '../src/main/mediaRepo'
import { addItem, createPlaylist, getPlaylist } from '../src/main/playlistRepo'
import { createSong, getSong } from '../src/main/songRepo'
import { createTheme, deleteTheme, duplicateTheme, ensurePresets, getTheme, listThemes, updateTheme } from '../src/main/themeRepo'
import { DEFAULT_FORMAT } from '../src/shared/format'
import { computeView, initialLive, reduceLive } from '../src/shared/liveReducer'
import { formatBytes, formatDuration, parseBackgroundMedia, parseRange, resolveMedia, sniff } from '../src/shared/media'
import { applyReport, initialMedia, parseMediaCommand, parseMediaReport, pauseForReload, reduceMedia } from '../src/shared/mediaReducer'
import { applyTheme, contrastRatio, parseThemeData, THEME_PRESETS } from '../src/shared/themes'
import { parseSongInput, parseNewItem, parseCommand, validateSetting } from '../src/shared/validate'
import { song, testDb } from './helpers'

const pad = (head: number[], tail = 40, salt = 0) => Uint8Array.from([...head, ...Array(tail).fill(salt)])
const ascii = (s: string) => s.split('').map((c) => c.charCodeAt(0))
const PNG = (salt = 1) => pad([0x89, ...ascii('PNG'), 0x0d, 0x0a, 0x1a, 0x0a], 40, salt)
const MP4 = (salt = 1) => pad([0, 0, 0, 0x18, ...ascii('ftyp')], 40, salt)
const MP3 = (salt = 1) => pad([...ascii('ID3'), 3, 0, 0, 0, 0, 0, 0, 0], 40, salt)

describe('file sniffing', () => {
  it('accepts matching headers and rejects mismatches', () => {
    expect(sniff(PNG(), 'png')).toEqual({ type: 'image', mime: 'image/png' })
    expect(sniff(MP4(), 'mp4')?.type).toBe('video')
    expect(sniff(MP4(), 'm4a')?.type).toBe('audio')
    expect(sniff(MP3(), 'mp3')?.type).toBe('audio')
    expect(sniff(pad([0xff, 0xd8, 0xff]), 'jpg')?.mime).toBe('image/jpeg')
    expect(sniff(pad([...ascii('RIFF'), 0, 0, 0, 0, ...ascii('WEBP')]), 'webp')?.type).toBe('image')
    expect(sniff(pad([...ascii('RIFF'), 0, 0, 0, 0, ...ascii('WAVE')]), 'wav')?.type).toBe('audio')
    expect(sniff(pad([0x1a, 0x45, 0xdf, 0xa3]), 'webm')?.type).toBe('video')
    expect(sniff(pad(ascii('OggS')), 'ogg')?.type).toBe('audio')
    expect(sniff(PNG(), 'mp4')).toBeNull() // a PNG renamed to .mp4
    expect(sniff(MP4(), 'exe')).toBeNull()
    expect(sniff(Uint8Array.from([1, 2, 3]), 'png')).toBeNull() // too short
  })
})

describe('range requests', () => {
  it('parses single ranges', () => {
    expect(parseRange('bytes=0-99', 1000)).toEqual({ start: 0, end: 99 })
    expect(parseRange('bytes=500-', 1000)).toEqual({ start: 500, end: 999 })
    expect(parseRange('bytes=-100', 1000)).toEqual({ start: 900, end: 999 })
    expect(parseRange('bytes=900-5000', 1000)).toEqual({ start: 900, end: 999 })
    expect(parseRange('bytes=1000-', 1000)).toBe('invalid')
    expect(parseRange('bytes=5-2', 1000)).toBe('invalid')
    expect(parseRange(null, 1000)).toBeNull()
    expect(parseRange('bytes=0-1,5-9', 1000)).toBeNull()
  })
  it('formats sizes and times', () => {
    expect(formatBytes(1536)).toBe('2 KB')
    expect(formatDuration(65000)).toBe('1:05')
  })
})

describe('background media', () => {
  it('validates and resolves per-slide choices', () => {
    const m = { assetId: 3, kind: 'video' as const, dim: 30, fit: 'cover' as const }
    expect(parseBackgroundMedia(m)).toEqual(m)
    expect(parseBackgroundMedia({ ...m, dim: 95 })).toBeNull()
    expect(parseBackgroundMedia({ ...m, kind: 'audio' })).toBeNull()
    expect(parseBackgroundMedia(null)).toBeNull()
    expect(resolveMedia(null, m)).toEqual(m)
    expect(resolveMedia('none', m)).toBeNull()
    const own = { ...m, assetId: 9 }
    expect(resolveMedia(own, m)).toEqual(own)
  })
  it('flows through the live output, and clearing the background removes it', () => {
    const m = { assetId: 1, kind: 'image' as const, dim: 0, fit: 'cover' as const }
    let s = reduceLive(initialLive, { type: 'goLive', slide: { id: 'a', text: 'Hi', background: '#112233', media: m } })
    expect(computeView(s).media).toEqual(m)
    expect(computeView(reduceLive(s, { type: 'clearBackground' })).media).toBeNull()
    s = reduceLive(s, { type: 'freeze' })
    expect(computeView(reduceLive(s, { type: 'goLive', slide: { id: 'b', text: 'x', background: '#000000' } })).media).toEqual(m)
  })
  it('validates media in songs, slides, items and settings', () => {
    const m = { assetId: 3, kind: 'image', dim: 10, fit: 'cover' }
    expect(parseSongInput(song({ backgroundMedia: m as never })).ok).toBe(true)
    expect(parseSongInput(song({ backgroundMedia: { ...m, dim: 500 } as never })).ok).toBe(false)
    const s = song()
    s.sections[0].slides[0].media = 'none'
    expect(parseSongInput(s).ok).toBe(true)
    s.sections[0].slides[0].media = { assetId: -1 } as never
    expect(parseSongInput(s).ok).toBe(false)
    expect(parseNewItem({ type: 'media', assetId: 5 }).ok).toBe(true)
    expect(parseNewItem({ type: 'media', assetId: 0 }).ok).toBe(false)
    expect(validateSetting('videoAutoplay', 'yes').ok).toBe(false)
    expect(validateSetting('defaultThemeId', null).ok).toBe(true)
    const action = { type: 'playMedia', asset: { id: 2, kind: 'video', title: 'Intro' } }
    expect(parseCommand({ type: 'goLive', slide: { id: 'a', text: '', background: '#000000', action } })).not.toBeNull()
    expect(parseCommand({ type: 'goLive', slide: { id: 'a', text: '', background: '#000000', action: { type: 'run' } } })).toBeNull()
  })
})

describe('playback state', () => {
  const ref = { id: 1, kind: 'video' as const, title: 'Intro' }
  it('loads, plays, pauses, seeks and stops', () => {
    let s = reduceMedia(initialMedia, { type: 'load', asset: ref, autoplay: true })
    expect([s.playing, s.status]).toEqual([true, 'loading'])
    s = reduceMedia(s, { type: 'pause' })
    expect(s.playing).toBe(false)
    s = applyReport(reduceMedia(s, { type: 'play' }), { positionMs: 1000, durationMs: 60000, status: 'playing', error: null })
    expect([s.positionMs, s.durationMs]).toEqual([1000, 60000])
    s = reduceMedia(s, { type: 'seek', ms: 999999 })
    expect(s.seek).toEqual({ ms: 60000, token: 2 })
    s = reduceMedia(s, { type: 'seek', ms: 5 })
    expect(s.seek?.token).toBe(3)
    s = reduceMedia(reduceMedia(s, { type: 'volume', value: 0.4 }), { type: 'mute', muted: true })
    const stopped = reduceMedia(s, { type: 'stop' })
    expect([stopped.asset, stopped.volume, stopped.muted]).toEqual([null, 0.4, true]) // volume survives between files
  })
  it('loading the same file again restarts it from the beginning', () => {
    let s = reduceMedia(initialMedia, { type: 'load', asset: ref, autoplay: true })
    s = applyReport(s, { positionMs: 30000, durationMs: 60000, status: 'playing', error: null })
    const again = reduceMedia(s, { type: 'load', asset: ref, autoplay: true })
    expect([again.positionMs, again.seek?.ms]).toEqual([0, 0])
    expect(again.seek!.token).toBeGreaterThan(s.seek!.token)
  })
  it('commands do nothing without a loaded file', () => {
    expect(reduceMedia(initialMedia, { type: 'play' })).toEqual(initialMedia)
    expect(reduceMedia(initialMedia, { type: 'seek', ms: 5 })).toEqual(initialMedia)
    expect(applyReport(initialMedia, { positionMs: 5, durationMs: 5, status: 'playing', error: null })).toEqual(initialMedia)
  })
  it('play after the end restarts from the beginning', () => {
    let s = reduceMedia(initialMedia, { type: 'load', asset: ref, autoplay: true })
    s = applyReport(s, { positionMs: 60000, durationMs: 60000, status: 'ended', error: null })
    expect(s.playing).toBe(false)
    s = reduceMedia(s, { type: 'play' })
    expect([s.playing, s.positionMs, s.seek?.ms]).toEqual([true, 0, 0])
  })
  it('keeps a helpful error and stops playing', () => {
    let s = reduceMedia(initialMedia, { type: 'load', asset: ref, autoplay: true })
    s = applyReport(s, { positionMs: 0, durationMs: 0, status: 'error', error: 'This file uses a codec the player cannot open.' })
    expect([s.playing, s.status, s.error]).toEqual([false, 'error', 'This file uses a codec the player cannot open.'])
  })
  it('never restarts on its own when the audience screen reloads', () => {
    let s = reduceMedia(initialMedia, { type: 'load', asset: ref, autoplay: true })
    s = applyReport(s, { positionMs: 4000, durationMs: 9000, status: 'playing', error: null })
    const r = pauseForReload(s)
    expect([r.playing, r.status, r.positionMs]).toEqual([false, 'paused', 4000])
    expect(pauseForReload(initialMedia)).toEqual(initialMedia)
  })
  it('validates commands and reports', () => {
    expect(parseMediaCommand({ type: 'seek', ms: 1000 })).toEqual({ type: 'seek', ms: 1000 })
    expect(parseMediaCommand({ type: 'seek', ms: -1 })).toBeNull()
    expect(parseMediaCommand({ type: 'volume', value: 2 })).toBeNull()
    expect(parseMediaCommand({ type: 'load', asset: ref, autoplay: true })).not.toBeNull()
    expect(parseMediaCommand({ type: 'load', asset: { ...ref, kind: 'image' }, autoplay: true })).toBeNull()
    expect(parseMediaCommand({ type: 'format' })).toBeNull()
    expect(parseMediaReport({ positionMs: 1, durationMs: 2, status: 'playing', error: null })).not.toBeNull()
    expect(parseMediaReport({ positionMs: 1, durationMs: 2, status: 'weird', error: null })).toBeNull()
  })
  it('the controller keeps state for the audience screen and notifies listeners', () => {
    const seen: string[] = []
    const c = new MediaController((s) => seen.push(s.status))
    c.dispatch({ type: 'load', asset: ref, autoplay: true })
    c.report({ positionMs: 10, durationMs: 100, status: 'playing', error: null })
    expect(c.onAudienceReload().playing).toBe(false)
    expect(seen).toEqual(['loading', 'playing', 'paused'])
  })
})

describe('themes', () => {
  it('every preset is readable (WCAG contrast at least 4.5)', () => {
    expect(THEME_PRESETS).toHaveLength(9)
    for (const p of THEME_PRESETS) expect(contrastRatio(p.data.format.color, p.data.background)).toBeGreaterThan(4.5)
    expect(new Set(THEME_PRESETS.map((p) => p.name)).size).toBe(9)
    expect(contrastRatio('#000000', '#ffffff')).toBeGreaterThan(20.9)
  })
  it('applies a theme to a whole song and clears slide overrides', () => {
    const s = song()
    s.sections[1].slides[0].background = '#ff0000'
    s.sections[0].slides[0].format = { align: 'left' }
    const t = THEME_PRESETS[2].data
    const out = applyTheme(s, t)
    expect(out.background).toBe(t.background)
    expect(out.format).toEqual(t.format)
    expect(out.sections.flatMap((x) => x.slides).every((x) => x.background === null && x.format === null && x.media === null)).toBe(true)
    expect(out.sections[0].slides[0].body).toBe(s.sections[0].slides[0].body) // lyrics untouched
  })
  it('validates theme data', () => {
    expect(parseThemeData({ background: '#000000', media: null, format: DEFAULT_FORMAT })).not.toBeNull()
    expect(parseThemeData({ background: 'x', media: null, format: DEFAULT_FORMAT })).toBeNull()
    expect(parseThemeData({ background: '#000000', media: { assetId: 0 }, format: DEFAULT_FORMAT })).toBeNull()
  })
  it('presets are added once, built-ins are protected, custom themes can be managed', () => {
    const db = testDb()
    expect(ensurePresets(db)).toBe(9)
    expect(ensurePresets(db)).toBe(0)
    const all = listThemes(db)
    expect(all.every((t) => t.builtin)).toBe(true)
    expect(() => updateTheme(db, all[0].id, 'x', 'y', all[0].data)).toThrow()
    expect(() => deleteTheme(db, all[0].id)).toThrow()
    const copy = duplicateTheme(db, all[0].id)
    expect(copy.builtin).toBe(false)
    expect(copy.name).toBe(`${all[0].name} copy`)
    expect(duplicateTheme(db, all[0].id).name).toBe(`${all[0].name} copy (2)`)
    const edited = updateTheme(db, copy.id, 'My look', 'Custom', { ...copy.data, background: '#123456' })
    expect(edited.data.background).toBe('#123456')
    expect(() => createTheme(db, 'My look', 'x', copy.data)).toThrow()
    expect(() => updateTheme(db, copy.id, all[1].name, 'x', copy.data)).toThrow()
    deleteTheme(db, copy.id)
    expect(listThemes(db).find((t) => t.id === copy.id)).toBeUndefined()
    expect(getTheme(db, copy.id)).not.toBeNull()
  })
  it('a damaged theme row falls back to a safe look instead of breaking the list', () => {
    const db = testDb()
    db.prepare("INSERT INTO themes(name, category, format_json) VALUES ('Broken', 'x', '{not json')").run()
    const t = listThemes(db).find((x) => x.name === 'Broken')!
    expect(t.data.background).toMatch(/^#/)
  })
})

describe('media library', () => {
  const setup = async () => {
    const root = await mkdtemp(join(tmpdir(), 'wp-media-'))
    const src = await mkdtemp(join(tmpdir(), 'wp-src-'))
    const dirs = await ensureDirs(join(root, 'media'))
    const put = async (name: string, bytes: Uint8Array) => { const p = join(src, name); await writeFile(p, bytes); return p }
    const cleanup = async () => { await rm(root, { recursive: true, force: true }); await rm(src, { recursive: true, force: true }) }
    return { db: testDb(), dirs, put, cleanup, root }
  }

  it('imports images, video and audio, detecting the type from the contents', async () => {
    const { db, dirs, put, cleanup } = await setup()
    const a = await importFile(db, dirs, await put('Sunrise.PNG', PNG(1)))
    const v = await importFile(db, dirs, await put('Loop.mp4', MP4(2)))
    const m = await importFile(db, dirs, await put('Theme song.mp3', MP3(3)))
    expect([a.asset.type, v.asset.type, m.asset.type]).toEqual(['image', 'video', 'audio'])
    expect(a.asset.name).toBe('Sunrise')
    expect(a.asset.mime).toBe('image/png')
    expect(a.asset.sha256).toHaveLength(64)
    await access(assetPath(dirs, a.asset.fileName))
    expect((await readdir(dirs.root)).filter((f) => f.endsWith('.partial'))).toEqual([])
    expect(listAssets(db, { query: '', type: null, category: null, trashed: false })).toHaveLength(3)
    expect(listAssets(db, { query: '', type: 'video', category: null, trashed: false }).map((x) => x.name)).toEqual(['Loop'])
    expect(listAssets(db, { query: 'sun', type: null, category: null, trashed: false }).map((x) => x.name)).toEqual(['Sunrise'])
    await cleanup()
  })

  it('rejects unsupported, renamed, empty and missing files without leaving partial files', async () => {
    const { db, dirs, put, cleanup } = await setup()
    const res = await importFiles(db, dirs, [
      await put('notes.txt', PNG()), await put('fake.mp4', PNG()), await put('empty.png', new Uint8Array(0)), join(dirs.root, 'nope.png'), await put('ok.png', PNG(9))
    ])
    expect(res.added.map((a) => a.name)).toEqual(['ok'])
    expect(res.errors).toHaveLength(4)
    expect(res.errors[1]).toContain('did not match')
    expect((await readdir(dirs.root)).filter((f) => f.endsWith('.partial'))).toEqual([])
    await cleanup()
  })

  it('detects duplicates by content, and restores a deleted copy', async () => {
    const { db, dirs, put, cleanup } = await setup()
    const first = await importFile(db, dirs, await put('a.png', PNG(5)))
    const again = await importFile(db, dirs, await put('copy of a.png', PNG(5)))
    expect(again.duplicateOf?.id).toBe(first.asset.id)
    expect(listAssets(db, { query: '', type: null, category: null, trashed: false })).toHaveLength(1)
    trashAsset(db, first.asset.id)
    expect(listAssets(db, { query: '', type: null, category: null, trashed: true })).toHaveLength(1)
    const back = await importFile(db, dirs, await put('a again.png', PNG(5)))
    expect(back.asset.deleted).toBe(false)
    await cleanup()
  })

  it('renames, categorizes, trashes and restores', async () => {
    const { db, dirs, put, cleanup } = await setup()
    const { asset } = await importFile(db, dirs, await put('logo.png', PNG(6)))
    renameAsset(db, asset.id, 'Church logo')
    setCategory(db, asset.id, 'logo')
    expect(listAssets(db, { query: '', type: null, category: 'logo', trashed: false }).map((x) => x.name)).toEqual(['Church logo'])
    trashAsset(db, asset.id)
    expect(getAsset(db, asset.id)?.deleted).toBe(true)
    restoreAsset(db, asset.id)
    expect(getAsset(db, asset.id)?.deleted).toBe(false)
    expect(() => renameAsset(db, 9999, 'x')).toThrow()
    await cleanup()
  })

  it('stores thumbnails and probe results, and records files the player cannot open', async () => {
    const { db, dirs, put, cleanup } = await setup()
    const { asset } = await importFile(db, dirs, await put('v.mp4', MP4(7)))
    const jpeg = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 1, 2, 3]).toString('base64')}`
    const ok = await saveMeta(db, dirs, asset.id, { width: 1920, height: 1080, durationMs: 61234.4, thumbnail: jpeg, probeError: null })
    expect([ok.width, ok.height, ok.durationMs, ok.hasThumbnail]).toEqual([1920, 1080, 61234, true])
    await access(join(dirs.thumbs, `${asset.id}.jpg`))
    const bad = await saveMeta(db, dirs, asset.id, { width: null, height: null, durationMs: null, thumbnail: null, probeError: 'Unsupported codec' })
    expect([bad.probeError, bad.hasThumbnail]).toEqual(['Unsupported codec', false])
    await expect_rejects(() => saveMeta(db, dirs, asset.id, { width: 1, height: 1, durationMs: 1, thumbnail: 'data:text/html;base64,AAAA', probeError: null }))
    await cleanup()
  })

  it('finds where media is used, and which files are unused', async () => {
    const { db, dirs, put, cleanup } = await setup()
    const used = (await importFile(db, dirs, await put('bg.png', PNG(10)))).asset
    const themeUse = (await importFile(db, dirs, await put('bg2.png', PNG(11)))).asset
    const listUse = (await importFile(db, dirs, await put('clip.mp4', MP4(12)))).asset
    const lonely = (await importFile(db, dirs, await put('old.png', PNG(13)))).asset
    const m = (id: number) => ({ assetId: id, kind: 'image' as const, dim: 20, fit: 'cover' as const })
    const s = song({ title: 'With bg', backgroundMedia: m(used.id) })
    s.sections[0].slides[0].media = m(used.id)
    createSong(db, s)
    createTheme(db, 'Themed', 'x', { background: '#000000', media: m(themeUse.id), format: DEFAULT_FORMAT })
    const p = createPlaylist(db, { name: 'Svc', eventName: '', serviceDate: null, isTemplate: false })
    addItem(db, p.id, { type: 'media', assetId: listUse.id })
    expect(usage(db, used.id)).toEqual({ songs: ['With bg'], themes: [], playlists: [], total: 1 })
    expect(usage(db, themeUse.id).themes).toEqual(['Themed'])
    expect(usage(db, listUse.id).playlists).toEqual(['Svc'])
    expect(previewUnused(db).map((a) => a.id)).toEqual([lonely.id])
    expect(await purgeAssets(db, dirs, [lonely.id])).toBe(1)
    expect(getAsset(db, lonely.id)).toBeNull()
    await expect_rejects(() => access(assetPath(dirs, lonely.fileName)))
    expect(getAsset(db, used.id)).not.toBeNull()
    await cleanup()
  })

  it('detects missing files and lets you replace one without breaking references', async () => {
    const { db, dirs, put, cleanup } = await setup()
    const a = (await importFile(db, dirs, await put('a.png', PNG(20)))).asset
    const b = (await importFile(db, dirs, await put('b.png', PNG(21)))).asset
    await rm(assetPath(dirs, a.fileName))
    expect(await findMissing(dirs, listAssets(db, { query: '', type: null, category: null, trashed: false }))).toEqual([a.id])
    const fixed = await replaceFile(db, dirs, a.id, await put('a-new.png', PNG(22)))
    expect(fixed.id).toBe(a.id)
    expect(fixed.fileName).not.toBe(a.fileName)
    expect(await findMissing(dirs, [fixed, b])).toEqual([])
    await expect_rejects(async () => replaceFile(db, dirs, a.id, await put('v.mp4', MP4(23)))) // wrong type
    await expect_rejects(() => replaceFile(db, dirs, a.id, join(dirs.root, '..', 'missing.png')))
    await expect_rejects(async () => replaceFile(db, dirs, fixed.id, await put('same-as-b.png', PNG(21)))) // already in the library
    await cleanup()
  })

  it('never builds a path outside the media folder', async () => {
    const { dirs, cleanup } = await setup()
    for (const bad of ['../x.png', 'a/b.png', 'a\\b.png', '', '.hidden']) expect(() => assetPath(dirs, bad)).toThrow()
    await cleanup()
  })

  it('persists song and slide backgrounds, including "no media on this slide"', () => {
    const db = testDb()
    const s = song({ backgroundMedia: { assetId: 4, kind: 'video', dim: 35, fit: 'cover' } })
    s.sections[0].slides[0].media = 'none'
    s.sections[1].slides[0].media = { assetId: 8, kind: 'image', dim: 0, fit: 'contain' }
    const back = getSong(db, createSong(db, s).id)!
    expect(back.backgroundMedia).toEqual(s.backgroundMedia)
    expect(back.sections[0].slides[0].media).toBe('none')
    expect(back.sections[1].slides[0].media).toEqual({ assetId: 8, kind: 'image', dim: 0, fit: 'contain' })
    expect(back.sections[1].slides[1].media).toBeNull()
  })

  it('playlists can hold images, video and audio, and flag missing files', async () => {
    const { db, dirs, put, cleanup } = await setup()
    const img = (await importFile(db, dirs, await put('banner.png', PNG(30)))).asset
    const vid = (await importFile(db, dirs, await put('clip.mp4', MP4(31)))).asset
    const aud = (await importFile(db, dirs, await put('song.mp3', MP3(32)))).asset
    await saveMeta(db, dirs, vid.id, { width: 1280, height: 720, durationMs: 90000, thumbnail: null, probeError: null })
    const p = createPlaylist(db, { name: 'Svc', eventName: '', serviceDate: null, isTemplate: false })
    for (const a of [img, vid, aud]) addItem(db, p.id, { type: 'media', assetId: a.id })
    const items = getPlaylist(db, p.id)!.items
    expect(items.map((i) => i.type)).toEqual(['media', 'media', 'media'])
    expect(items[0].slides[0].media).toEqual({ assetId: img.id, kind: 'image', dim: 0, fit: 'contain' })
    expect(items[1].subtitle).toBe('Video · 1:30')
    expect(items[1].slides[0].action).toEqual({ type: 'playMedia', asset: { id: vid.id, kind: 'video', title: 'clip' } })
    expect(items[1].slides[0].media).toBeNull()
    expect(items[2].slides[0].action?.asset.kind).toBe('audio')
    expect(() => addItem(db, p.id, { type: 'media', assetId: 9999 })).toThrow()
    db.prepare('DELETE FROM media_assets WHERE id = ?').run(img.id)
    const again = getPlaylist(db, p.id)!.items[0]
    expect([again.missing, again.slides]).toEqual([true, []])
    await cleanup()
  })
})

async function expect_rejects(fn: () => Promise<unknown>): Promise<void> {
  let threw = false
  try { await fn() } catch { threw = true }
  expect(threw).toBe(true)
}

describe('media error messages', () => {
  it('explains each failure in plain language', async () => {
    const { describeMediaError } = await import('../src/shared/media')
    expect(describeMediaError(4)).toContain('MP4')
    expect(describeMediaError(3)).toContain('damaged')
    expect(describeMediaError(undefined)).toContain('could not be played')
  })
})
