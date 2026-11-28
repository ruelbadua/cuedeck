import { describeCue, isCountdownCue, type CountdownCue } from '@shared/countdownItem'
import { arrangeSections, arrangementShort } from '@shared/arrangements'
import { applySlideOrder, cleanGroup, isSlideOrder } from '@shared/organize'
import { tx, type SqlDb } from './migrate'
import { playedChords, stripChords, transposeKeyFlats } from '@shared/chords'
import { getSong } from './songRepo'
import { flatten } from '@shared/songOps'
import { DEFAULT_FORMAT, resolveFormat } from '@shared/format'
import { resolveMedia, formatDuration } from '@shared/media'
import { getAsset } from './mediaRepo'
import { getPresentation, isDeleted } from './presentationRepo'
import { getPassage } from './bibleRepo'
import { parseReference } from '@shared/bibleRef'
import { buildScriptureSlides, attachParallel } from '@shared/scripture'
import { liveSlideOf } from '@shared/slideElements'
import { songCredit } from '@shared/ccli'
import { autoSlideColor, isSlideColor, sectionColor } from '@shared/slideColors'
import { parseBackgroundMedia } from '@shared/media'
import { parseBibleOptions } from '@shared/validate'
import type { BackgroundMedia, ItemPatch, NewItem, PlaylistFull, PlaylistItem, PlaylistMeta, PlaylistSummary } from '@shared/types'
import { isBgColor } from '@shared/format'

const now = () => new Date().toISOString()

interface PlaylistRow {
  id: number; name: string; event_name: string | null; service_date: string | null
  is_template: number; active_item_id: number | null; updated_at: string; group_name?: string | null
}
interface ItemRow { id: number; item_type: string; ref_id: number | null; ref_text: string | null; operator_notes: string | null; group_name?: string | null; planned_sec?: number | null; hotkey?: string | null }

export function listPlaylists(db: SqlDb, trashed: boolean): PlaylistSummary[] {
  const rows = db.prepare(`
    SELECT p.id, p.name, p.event_name, p.service_date, p.is_template, p.updated_at, p.group_name,
           (SELECT COUNT(*) FROM playlist_items i WHERE i.playlist_id = p.id) AS n
    FROM playlists p WHERE (p.deleted_at IS NOT NULL) = ?
    ORDER BY p.is_template, (p.sort_order = 0), p.sort_order, p.service_date DESC, p.name COLLATE NOCASE`).all(trashed ? 1 : 0) as
    (PlaylistRow & { n: number })[]
  return rows.map((r) => ({
    id: Number(r.id), name: r.name, eventName: r.event_name ?? '', serviceDate: r.service_date,
    isTemplate: Number(r.is_template) === 1, itemCount: Number(r.n), updatedAt: r.updated_at, group: cleanGroup(r.group_name)
  }))
}

function parseCustom(json: string | null): { title: string; text: string; background: string; media: import('@shared/types').BackgroundMedia | null; color?: string; countdown?: CountdownCue } {
  try {
    const o = JSON.parse(json ?? '{}') as Record<string, unknown>
    return {
      title: typeof o.title === 'string' ? o.title : 'Slide',
      text: typeof o.text === 'string' ? o.text : '',
      background: isBgColor(o.background) ? o.background : '#14233f',
      media: parseBackgroundMedia(o.media),
      ...(isSlideColor(o.color) ? { color: o.color } : {}),
      ...(isCountdownCue(o.countdown) ? { countdown: o.countdown } : {})
    }
  } catch { return { title: 'Slide', text: '', background: '#14233f', media: null } }
}

/** The item's own settings (song transpose, Scripture spec, slide order…), as an object. */
const refJson = (json: string | null): Record<string, unknown> => { try { const o = JSON.parse(json ?? '{}'); return typeof o === 'object' && o !== null && !Array.isArray(o) ? o : {} } catch { return {} } }
/** Slides in the service's own order, and that order when it applies. */
function ordered<T>(slides: T[], json: string | null): { slides: T[]; slideOrder?: number[] } {
  const order = refJson(json).order
  return isSlideOrder(order, slides.length) ? { slides: applySlideOrder(slides, order), slideOrder: order } : { slides }
}

/** The half steps a song item is moved for one service. It lives in the item's own settings, never in the song. */
function songTranspose(json: string | null): number {
  try {
    const n = (JSON.parse(json ?? '{}') as { transpose?: unknown }).transpose
    return typeof n === 'number' && Number.isInteger(n) && n >= -11 && n <= 11 ? n : 0
  } catch { return 0 }
}

/** A song slide's chords for the stage: moved to the key the band plays in, then moved for this service. The song itself is never changed. */
function chordsOf(body: string, settings: { key?: string; stageKey?: string; chordMode?: 'letters' | 'numbers' }, transpose: number): { chords?: string; chordKey?: string; chordMode?: 'numbers' } {
  const p = playedChords(body, settings, transpose)
  if (!p) return {}
  return { chords: p.chords, ...(p.chordKey ? { chordKey: p.chordKey } : {}), ...(settings.chordMode === 'numbers' ? { chordMode: 'numbers' as const } : {}) }
}

/** An item as the service shows it: songs, presentations and Scripture in the service's own slide order when one is set. */
function buildItem(db: SqlDb, r: ItemRow): PlaylistItem {
  const item = { ...withServiceBackground(buildItemRaw(db, r), r.ref_text), plannedSec: r.planned_sec == null ? null : Number(r.planned_sec), hotkey: r.hotkey ?? null }
  if (item.missing || !['song', 'presentation', 'bible'].includes(item.type)) return item
  return { ...item, ...ordered(item.slides, r.ref_text) }
}

/** The background set for a song or presentation in this service only (Background… on picked items): every slide shows it; the song or presentation itself is not changed. */
export function serviceBackground(json: string | null): BackgroundMedia | null {
  return parseBackgroundMedia(refJson(json).bg)
}
function withServiceBackground(item: PlaylistItem, json: string | null): PlaylistItem {
  if (item.missing || (item.type !== 'song' && item.type !== 'presentation')) return item
  const bg = serviceBackground(json)
  return bg ? { ...item, serviceBackground: bg, slides: item.slides.map((s) => ({ ...s, media: bg })) } : item
}

function buildItemRaw(db: SqlDb, r: ItemRow): PlaylistItem {
  const id = Number(r.id)
  const base = { id, notes: r.operator_notes ?? '', refId: r.ref_id === null ? null : Number(r.ref_id), transpose: 0, baseKey: '', group: cleanGroup(r.group_name) }
  if (r.item_type === 'song' && base.refId !== null) {
    const meta = db.prepare('SELECT deleted_at FROM songs WHERE id = ?').get(base.refId) as { deleted_at: string | null } | undefined
    const song = meta ? getSong(db, base.refId) : null
    if (!song) {
      return { ...base, type: 'song', title: 'Missing song', subtitle: 'This song was removed from the library', missing: true, inTrash: false, slides: [], custom: null }
    }
    // Moved for this service only: the chords and key the band sees change, the saved song does not.
    const transpose = songTranspose(r.ref_text)
    const moved = transposeKeyFlats(song.key ?? '', transpose)
    const playedKey = song.key ? moved.key : ''
    const settings = { key: song.key, stageKey: song.stageKey, chordMode: song.chordMode }
    // The arrangement chosen for this service (Short, Christmas…), or the song as written.
    const arrId = refJson(r.ref_text).arr
    const arr = song.arrangements?.find((a) => a.id === arrId) ?? null
    const sections = arr ? arrangeSections(song.sections, arr.order) : song.sections
    return {
      ...base, type: 'song', title: song.title, transpose, baseKey: song.key ?? '',
      arrangement: arr ? { id: arr.id, name: arr.name, short: arrangementShort(arr.order) } : null,
      arrangements: (song.arrangements ?? []).map((a) => ({ id: a.id, name: a.name })),
      subtitle: [arr ? arr.name : '', song.author, transpose !== 0 ? `${playedKey ? `key ${playedKey} · ` : ''}${transpose > 0 ? '+' : ''}${transpose} for this service` : ''].filter(Boolean).join(' · '),
      missing: false, inTrash: meta?.deleted_at != null,
      slides: flatten(sections).map((f) => ({
        ...(isSlideColor(f.slide.color) ? { color: f.slide.color } : {}),
        ...(() => { const sec = sections.find((x) => x.id === f.sectionId); const c = sec ? sectionColor(sec.kind, sec.label) : null; return c ? { colorAuto: c } : {} })(),
        id: `${id}:${f.slide.id}`, ...(f.slide.motion ? { motion: f.slide.motion } : {}), ...(f.slide.notes?.trim() ? { notes: f.slide.notes } : {}), text: stripChords(f.slide.body), ...(f.slide.alt?.trim() ? { alt: stripChords(f.slide.alt) } : {}), ...chordsOf(f.slide.body, settings, transpose), background: f.slide.background ?? song.background, label: f.sectionLabel,
        format: resolveFormat(song.format, f.slide.format), media: resolveMedia(f.slide.media, song.backgroundMedia)
      })),
      custom: null,
      credit: songCredit({ title: song.title, author: song.author, copyright: song.copyright, ccliNumber: song.ccliNumber })
    }
  }
  if (r.item_type === 'media' && base.refId !== null) {
    const a = getAsset(db, base.refId)
    if (!a) return { ...base, type: 'media', title: 'Missing media file', subtitle: 'This file was removed from the media library', missing: true, inTrash: false, slides: [], custom: null }
    const label = a.type === 'image' ? 'Image' : a.type === 'video' ? 'Video' : 'Audio'
    const sub = a.durationMs ? `${label} · ${formatDuration(a.durationMs)}` : label
    const slide = a.type === 'image'
      ? { id: `${id}:m`, text: '', background: '#000000', label: a.name, format: DEFAULT_FORMAT, media: { assetId: a.id, kind: 'image' as const, dim: 0, fit: 'contain' as const } }
      : { id: `${id}:m`, text: '', background: '#000000', label: a.name, format: DEFAULT_FORMAT, media: null,
          action: { type: 'playMedia' as const, asset: { id: a.id, kind: a.type as 'video' | 'audio', title: a.name } } }
    return { ...base, type: 'media', title: a.name, subtitle: sub, missing: false, inTrash: a.deleted, slides: [slide], custom: null }
  }
  if (r.item_type === 'presentation' && base.refId !== null) {
    const pres = getPresentation(db, base.refId)
    if (!pres) return { ...base, type: 'presentation', title: 'Missing presentation', subtitle: 'This presentation was removed', missing: true, inTrash: false, slides: [], custom: null }
    // An item can hold only some of the presentation's slides (sent one by one from Presentations). If those positions no longer
    // exist (slides deleted since), the item shows the whole presentation rather than nothing.
    const pick = refJson(r.ref_text).pick
    const chosen = Array.isArray(pick) && pick.length > 0 && pick.every((n) => Number.isInteger(n) && n >= 0 && n < pres.slides.length) ? (pick as number[]) : null
    const shown = chosen ? chosen.map((n) => ({ s: pres.slides[n], i: n })) : pres.slides.map((s, i) => ({ s, i }))
    return {
      ...base, type: 'presentation', title: chosen && chosen.length === 1 ? `${pres.title}: ${pres.slides[chosen[0]].name}` : pres.title,
      subtitle: chosen ? `${chosen.length} of ${pres.slides.length} slides from the presentation` : `${pres.category === 'powerpoint' ? 'PowerPoint' : 'Presentation'} · ${pres.slides.length} slide${pres.slides.length === 1 ? '' : 's'}`, missing: false, inTrash: isDeleted(db, base.refId),
      ...(pres.category === 'powerpoint' ? { source: 'powerpoint' as const } : pres.slides.length > 0 && pres.slides.every((s) => s.elements.length === 1 && s.elements[0].kind === 'camera') ? { source: 'camera' as const } : {}),
      slides: shown.map(({ s, i }) => ({ ...liveSlideOf(pres, s, `${id}:${s.id}`), colorAuto: autoSlideColor({ group: s.group, index: i }) })), custom: null
    }
  }
  if (r.item_type === 'bible') {
    let spec: { translation?: unknown; reference?: unknown; options?: unknown } = {}
    try { spec = JSON.parse(r.ref_text ?? '{}') } catch { /* shown as missing below */ }
    const opts = parseBibleOptions(spec.options)
    const ref = typeof spec.reference === 'string' ? parseReference(spec.reference) : null
    const abbr = typeof spec.translation === 'string' ? spec.translation : ''
    const gone = (why: string): PlaylistItem => ({ ...base, type: 'bible', title: typeof spec.reference === 'string' ? spec.reference : 'Bible passage', subtitle: why, missing: true, inTrash: false, slides: [], custom: null })
    if (!opts || !ref || !ref.ok) return gone('This passage could not be read')
    try {
      const passage = getPassage(db, abbr, ref.ref)
      if (passage.verses.length === 0) return gone(`Not found in ${abbr}`)
      // A second translation shown with the first; if it is not installed any more, the slides show just the first.
      const withSecond = (vs: typeof passage.verses) => {
        if (!opts.parallel || opts.parallel === abbr) return vs
        try { return attachParallel(vs, getPassage(db, opts.parallel, ref.ref).verses) } catch { return vs }
      }
      return {
        ...base, type: 'bible', title: passage.reference, missing: false, inTrash: false, custom: null,
        subtitle: `${passage.translation.abbreviation}${passage.missing.length ? ` · missing: ${passage.missing.join('; ')}` : ''}`,
        slides: buildScriptureSlides(withSecond(passage.verses), passage.translation.abbreviation, opts, `${id}`)
      }
    } catch { return gone(`Translation “${abbr}” is not installed`) }
  }
  const c = parseCustom(r.ref_text)
  return {
    ...base, type: 'slide', title: c.title, subtitle: c.countdown ? describeCue(c.countdown) : 'Text slide', missing: false, inTrash: false,
    slides: [{ id: `${id}:s`, text: c.text, background: c.background, label: c.title, format: DEFAULT_FORMAT, media: c.media, ...(c.color ? { color: c.color } : {}), ...(c.countdown ? { countdown: c.countdown } : {}) }], custom: c
  }
}

export function getPlaylist(db: SqlDb, id: number): PlaylistFull | null {
  const p = db.prepare('SELECT * FROM playlists WHERE id = ?').get(id) as PlaylistRow | undefined
  if (!p) return null
  const rows = db.prepare('SELECT id, item_type, ref_id, ref_text, operator_notes, group_name, planned_sec, hotkey FROM playlist_items WHERE playlist_id = ? ORDER BY position').all(id) as ItemRow[]
  return {
    id: Number(p.id), name: p.name, eventName: p.event_name ?? '', serviceDate: p.service_date,
    isTemplate: Number(p.is_template) === 1, activeItemId: p.active_item_id === null ? null : Number(p.active_item_id),
    updatedAt: p.updated_at, items: rows.map((r) => buildItem(db, r))
  }
}

const must = (db: SqlDb, id: number): PlaylistFull => {
  const p = getPlaylist(db, id)
  if (!p) throw new Error('That playlist no longer exists.')
  return p
}
const touch = (db: SqlDb, id: number) => db.prepare('UPDATE playlists SET updated_at = ? WHERE id = ?').run(now(), id)

function renumber(db: SqlDb, playlistId: number, orderedIds: number[]): void {
  const up = db.prepare('UPDATE playlist_items SET position = ? WHERE id = ? AND playlist_id = ?')
  orderedIds.forEach((itemId, i) => up.run(i, itemId, playlistId))
}
const itemIds = (db: SqlDb, playlistId: number): number[] =>
  (db.prepare('SELECT id FROM playlist_items WHERE playlist_id = ? ORDER BY position').all(playlistId) as { id: number }[]).map((r) => Number(r.id))

export function createPlaylist(db: SqlDb, m: PlaylistMeta): PlaylistFull {
  const t = now()
  const r = db.prepare('INSERT INTO playlists(name, event_name, service_date, is_template, created_at, updated_at) VALUES (?,?,?,?,?,?)')
    .run(m.name, m.eventName, m.serviceDate, m.isTemplate ? 1 : 0, t, t)
  return must(db, Number(r.lastInsertRowid))
}

export function updatePlaylist(db: SqlDb, id: number, m: PlaylistMeta): PlaylistFull {
  const r = db.prepare('UPDATE playlists SET name=?, event_name=?, service_date=?, is_template=?, updated_at=? WHERE id=?')
    .run(m.name, m.eventName, m.serviceDate, m.isTemplate ? 1 : 0, now(), id)
  if (Number(r.changes) !== 1) throw new Error('That playlist no longer exists.')
  return must(db, id)
}

/** Copies a playlist with all items and operator notes. Used for "copy last Sunday", templates, and services from templates. */
export function duplicatePlaylist(db: SqlDb, id: number, opts: { name?: string; asTemplate?: boolean } = {}): PlaylistFull {
  const src = db.prepare('SELECT * FROM playlists WHERE id = ?').get(id) as PlaylistRow | undefined
  if (!src) throw new Error('That playlist no longer exists.')
  const newId = tx(db, () => {
    const t = now()
    const isTemplate = opts.asTemplate ?? Number(src.is_template) === 1
    const r = db.prepare('INSERT INTO playlists(name, event_name, service_date, is_template, created_at, updated_at, group_name) VALUES (?,?,?,?,?,?,?)')
      .run(opts.name ?? `${src.name} (copy)`, src.event_name, opts.asTemplate === true ? null : src.service_date, isTemplate ? 1 : 0, t, t, cleanGroup(src.group_name))
    const nid = Number(r.lastInsertRowid)
    db.prepare(`INSERT INTO playlist_items(playlist_id, position, item_type, ref_id, ref_text, operator_notes, group_name, planned_sec, hotkey)
                SELECT ?, position, item_type, ref_id, ref_text, operator_notes, group_name, planned_sec, hotkey FROM playlist_items WHERE playlist_id = ? ORDER BY position`)
      .run(nid, id)
    // The sermon notes come along (a service made from a template starts with the template's outline).
    db.prepare('INSERT INTO sermon_notes(playlist_id, title, body, updated_at) SELECT ?, title, body, ? FROM sermon_notes WHERE playlist_id = ?').run(nid, t, id)
    return nid
  })
  return must(db, newId)
}

/** Soft delete: the playlist moves to Deleted and can be restored. */
export function deletePlaylist(db: SqlDb, id: number): void {
  db.prepare('UPDATE playlists SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL').run(now(), id)
}
export function restorePlaylist(db: SqlDb, id: number): void {
  db.prepare('UPDATE playlists SET deleted_at = NULL WHERE id = ?').run(id)
}

export function addItem(db: SqlDb, playlistId: number, item: NewItem, atIndex?: number): PlaylistFull {
  tx(db, () => {
    if (!db.prepare('SELECT 1 AS x FROM playlists WHERE id = ?').get(playlistId)) throw new Error('That playlist no longer exists.')
    if (item.type === 'song' && !db.prepare('SELECT 1 AS x FROM songs WHERE id = ?').get(item.songId)) throw new Error('That song no longer exists.')
    const ids = itemIds(db, playlistId)
    if (item.type === 'media' && !getAsset(db, item.assetId)) throw new Error('That media file no longer exists.')
    if (item.type === 'presentation' && !getPresentation(db, item.presentationId)) throw new Error('That presentation no longer exists.')
    const r = item.type === 'song'
      ? db.prepare("INSERT INTO playlist_items(playlist_id, position, item_type, ref_id) VALUES (?, ?, 'song', ?)").run(playlistId, ids.length, item.songId)
      : item.type === 'presentation'
      ? db.prepare("INSERT INTO playlist_items(playlist_id, position, item_type, ref_id, ref_text) VALUES (?, ?, 'presentation', ?, ?)").run(playlistId, ids.length, item.presentationId, item.slides ? JSON.stringify({ pick: item.slides }) : null)
      : item.type === 'bible'
      ? db.prepare("INSERT INTO playlist_items(playlist_id, position, item_type, ref_text) VALUES (?, ?, 'bible', ?)")
          .run(playlistId, ids.length, JSON.stringify({ translation: item.translation, reference: item.reference, options: item.options }))
      : item.type === 'media'
      ? db.prepare("INSERT INTO playlist_items(playlist_id, position, item_type, ref_id) VALUES (?, ?, 'media', ?)").run(playlistId, ids.length, item.assetId)
      : db.prepare("INSERT INTO playlist_items(playlist_id, position, item_type, ref_text) VALUES (?, ?, 'slide', ?)")
          .run(playlistId, ids.length, JSON.stringify({ title: item.title, text: item.text, background: item.background, media: item.media ?? null, ...(item.countdown ? { countdown: item.countdown } : {}) }))
    const newId = Number(r.lastInsertRowid)
    const i = atIndex === undefined ? ids.length : Math.min(Math.max(0, atIndex), ids.length)
    ids.splice(i, 0, newId)
    renumber(db, playlistId, ids)
    touch(db, playlistId)
  })
  return must(db, playlistId)
}

/** Removes the item from the service only. Songs stay in the library. */
export function removeItem(db: SqlDb, playlistId: number, itemId: number): PlaylistFull {
  tx(db, () => {
    db.prepare('DELETE FROM playlist_items WHERE id = ? AND playlist_id = ?').run(itemId, playlistId)
    db.prepare('UPDATE playlists SET active_item_id = NULL WHERE id = ? AND active_item_id = ?').run(playlistId, itemId)
    renumber(db, playlistId, itemIds(db, playlistId))
    touch(db, playlistId)
  })
  return must(db, playlistId)
}

export function moveItem(db: SqlDb, playlistId: number, itemId: number, toIndex: number): PlaylistFull {
  tx(db, () => {
    const ids = itemIds(db, playlistId)
    const from = ids.indexOf(itemId)
    if (from < 0) throw new Error('That item is no longer in the playlist.')
    ids.splice(from, 1)
    ids.splice(Math.min(Math.max(0, toIndex), ids.length), 0, itemId)
    renumber(db, playlistId, ids)
    touch(db, playlistId)
  })
  return must(db, playlistId)
}

export function updateItem(db: SqlDb, playlistId: number, itemId: number, patch: ItemPatch): PlaylistFull {
  tx(db, () => {
    const row = db.prepare('SELECT item_type FROM playlist_items WHERE id = ? AND playlist_id = ?').get(itemId, playlistId) as { item_type: string } | undefined
    if (!row) throw new Error('That item is no longer in the playlist.')
    if (patch.notes !== undefined) db.prepare('UPDATE playlist_items SET operator_notes = ? WHERE id = ?').run(patch.notes, itemId)
    if (patch.plannedSec !== undefined) db.prepare('UPDATE playlist_items SET planned_sec = ? WHERE id = ?').run(patch.plannedSec, itemId)
    if (patch.hotkey !== undefined) {
      // One key, one item: giving it to this item takes it from any other item of the service.
      if (patch.hotkey) db.prepare('UPDATE playlist_items SET hotkey = NULL WHERE playlist_id = ? AND hotkey = ? AND id <> ?').run(playlistId, patch.hotkey, itemId)
      db.prepare('UPDATE playlist_items SET hotkey = ? WHERE id = ?').run(patch.hotkey, itemId)
    }
    // Song, presentation and Scripture items keep their per-service settings together in one JSON object; each change keeps the others.
    const merge = (changes: Record<string, unknown>) => {
      const cur = db.prepare('SELECT ref_text FROM playlist_items WHERE id = ?').get(itemId) as { ref_text: string | null }
      const next = { ...refJson(cur.ref_text), ...changes }
      for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k]
      db.prepare('UPDATE playlist_items SET ref_text = ? WHERE id = ?').run(Object.keys(next).length ? JSON.stringify(next) : null, itemId)
    }
    if (patch.transpose !== undefined && row.item_type === 'song') merge({ transpose: patch.transpose === 0 ? undefined : patch.transpose })
    // Another arrangement changes which slides there are, so this service's own slide order starts again.
    if (patch.arrangement !== undefined && row.item_type === 'song') merge({ arr: patch.arrangement ?? undefined, order: undefined })
    if (patch.slideOrder !== undefined && ['song', 'presentation', 'bible'].includes(row.item_type)) {
      const isIdentity = !patch.slideOrder || patch.slideOrder.every((n, i) => n === i)
      merge({ order: isIdentity ? undefined : patch.slideOrder })
    }
    if (patch.slide && row.item_type === 'slide') {
      // A countdown item edited as a slide (title, colour…) stays a countdown.
      const was = parseCustom((db.prepare('SELECT ref_text FROM playlist_items WHERE id = ?').get(itemId) as { ref_text: string | null }).ref_text)
      const next = patch.slide.countdown === undefined && was.countdown ? { ...patch.slide, countdown: was.countdown } : patch.slide
      db.prepare('UPDATE playlist_items SET ref_text = ? WHERE id = ?').run(JSON.stringify(next), itemId)
    }
    // A Bible item can show another passage or translation; its look (verses per slide, background…) stays.
    if (patch.bible && row.item_type === 'bible') {
      const cur = db.prepare('SELECT ref_text FROM playlist_items WHERE id = ?').get(itemId) as { ref_text: string | null }
      let spec: Record<string, unknown> = {}
      try { spec = JSON.parse(cur.ref_text ?? '{}') } catch { /* rebuilt below */ }
      db.prepare('UPDATE playlist_items SET ref_text = ? WHERE id = ?').run(JSON.stringify({ ...spec, translation: patch.bible.translation, reference: patch.bible.reference, order: undefined }), itemId) // a new passage starts in its own order
    }
    // One background for the whole item in this service. Songs and presentations keep it beside their other per-service settings;
    // a Scripture item keeps it in its look; a text slide is its own content.
    if (patch.background !== undefined) {
      if (row.item_type === 'song' || row.item_type === 'presentation') merge({ bg: patch.background ?? undefined })
      else if (row.item_type === 'bible') {
        const cur = refJson((db.prepare('SELECT ref_text FROM playlist_items WHERE id = ?').get(itemId) as { ref_text: string | null }).ref_text)
        const opts = (cur.options && typeof cur.options === 'object' ? cur.options : {}) as Record<string, unknown>
        merge({ options: { ...opts, media: patch.background } })
      } else if (row.item_type === 'slide') {
        const cur = db.prepare('SELECT ref_text FROM playlist_items WHERE id = ?').get(itemId) as { ref_text: string | null }
        db.prepare('UPDATE playlist_items SET ref_text = ? WHERE id = ?').run(JSON.stringify({ ...parseCustom(cur.ref_text), media: patch.background }), itemId)
      }
    }
    // A media item can point at another file from the library.
    if (patch.assetId !== undefined && row.item_type === 'media') {
      if (!getAsset(db, patch.assetId)) throw new Error('That media file no longer exists.')
      db.prepare('UPDATE playlist_items SET ref_id = ? WHERE id = ?').run(patch.assetId, itemId)
    }
    touch(db, playlistId)
  })
  return must(db, playlistId)
}

/** Progress marker only. It never puts anything on the audience screen. */
export function setActive(db: SqlDb, playlistId: number, itemId: number | null): void {
  const ok = itemId !== null && db.prepare('SELECT 1 AS x FROM playlist_items WHERE id = ? AND playlist_id = ?').get(itemId, playlistId)
  db.prepare('UPDATE playlists SET active_item_id = ? WHERE id = ?').run(ok ? itemId : null, playlistId)
}

/** Puts a playlist (service or template) in a sidebar group, or takes it out with ''. */
export function setPlaylistGroup(db: SqlDb, id: number, group: unknown): void {
  const r = db.prepare('UPDATE playlists SET group_name = ? WHERE id = ?').run(cleanGroup(group), id)
  if (Number(r.changes) !== 1) throw new Error('That playlist no longer exists.')
}

/** Saves the order of the sidebar: the ids given become 1, 2, 3... Ids that are not listed keep their place after them. */
export function reorderPlaylists(db: SqlDb, orderedIds: number[]): void {
  tx(db, () => {
    const up = db.prepare('UPDATE playlists SET sort_order = ? WHERE id = ?')
    orderedIds.forEach((pid, i) => up.run(i + 1, pid))
    db.prepare('UPDATE playlists SET sort_order = ? WHERE sort_order = 0 AND id NOT IN (' + (orderedIds.length ? orderedIds.map(() => '?').join(',') : 'NULL') + ')').run(orderedIds.length + 1, ...orderedIds)
  })
}

/** Groups or ungroups service items ('' removes them from their group). Items of other playlists are never touched. */
export function setItemGroup(db: SqlDb, playlistId: number, itemIds: number[], group: unknown): PlaylistFull {
  const g = cleanGroup(group)
  tx(db, () => {
    const up = db.prepare('UPDATE playlist_items SET group_name = ? WHERE id = ? AND playlist_id = ?')
    for (const i of itemIds) up.run(g, i, playlistId)
    touch(db, playlistId)
  })
  return must(db, playlistId)
}

/**
 * Saves a new running order and groups in one step (a drag in the service order). `order` must list exactly this playlist's items;
 * `groups` gives each item's group ('' = none). Nothing is added or removed.
 */
export function arrangeItems(db: SqlDb, playlistId: number, order: number[], groups: Record<string, unknown>): PlaylistFull {
  tx(db, () => {
    const ids = itemIds(db, playlistId)
    if (order.length !== ids.length || new Set(order).size !== order.length || !order.every((id) => ids.includes(id))) throw new Error('The service order changed while you were dragging. Try again.')
    renumber(db, playlistId, order)
    const up = db.prepare('UPDATE playlist_items SET group_name = ? WHERE id = ? AND playlist_id = ?')
    for (const id of order) if (Object.prototype.hasOwnProperty.call(groups, String(id))) up.run(cleanGroup(groups[String(id)]), id, playlistId)
    touch(db, playlistId)
  })
  return must(db, playlistId)
}
