import { normalizeCombo } from '@shared/shortcuts'
import { hasMotion, isTextMotion } from '@shared/textMotion'
import { isSlideColor } from '@shared/slideColors'
import { tx, type SqlDb } from './migrate'
import { parseFormat, sanitizeFormat } from '@shared/format'
import { parseBackgroundMedia } from '@shared/media'
import { builtInTemplates } from '@shared/presentationTemplates'
import { elementsText } from '@shared/slideElements'
import { isSlideTransition } from '@shared/animation'
import { isAdvance, isElement } from '@shared/validate'
import { cleanGroup } from '@shared/organize'
import type { PresCategory, PresentationFull, PresentationInput, PresentationListQuery, PresentationSummary, PresSlide } from '@shared/types'
import { isBgColor } from '@shared/format'

const CATS = ['sermon', 'announcements', 'scripture', 'welcome', 'worship', 'powerpoint', 'other']
const now = () => new Date().toISOString()
const esc = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`)

interface Row { id: number; title: string; category: string; is_template: number; builtin: number; settings_json: string; created_at: string; updated_at: string; deleted_at: string | null; group_name?: string | null }

const json = (s: string): Record<string, unknown> => {
  try { const o = JSON.parse(s); return typeof o === 'object' && o !== null ? (o as Record<string, unknown>) : {} } catch { return {} }
}

function slideOf(id: number, body: string, formatJson: string): PresSlide {
  const o = json(formatJson)
  const pb = o.playback as Record<string, unknown> | null | undefined
  return {
    id: `s${id}`, name: typeof o.name === 'string' ? o.name : 'Slide',
    background: isBgColor(o.background) ? o.background : null,
    media: o.media === 'none' ? 'none' : parseBackgroundMedia(o.media),
    elements: Array.isArray(o.elements) ? o.elements.filter(isElement) : [],
    playback: pb && typeof pb.id === 'number' && (pb.kind === 'video' || pb.kind === 'audio') && typeof pb.title === 'string' ? { id: pb.id, kind: pb.kind, title: pb.title } : null,
    notes: typeof o.notes === 'string' ? o.notes : (void body, ''),
    ...(cleanGroup(o.group) ? { group: cleanGroup(o.group) } : {}),
    advanceSec: isAdvance(o.advanceSec) ? o.advanceSec : null,
    transition: isSlideTransition(o.transition) ? o.transition : null,
    ...(isSlideColor(o.color) ? { color: o.color } : {}),
    ...(isTextMotion(o.motion) && hasMotion(o.motion) ? { motion: o.motion } : {}),
    ...(typeof o.hotkey === 'string' && normalizeCombo(o.hotkey) === o.hotkey ? { hotkey: o.hotkey } : {})
  }
}

export function listPresentations(db: SqlDb, q: PresentationListQuery): PresentationSummary[] {
  const like = `%${esc(q.query.trim())}%`
  const rows = db.prepare(`SELECT p.*, (SELECT COUNT(*) FROM slides s WHERE s.presentation_id = p.id) AS n FROM presentations p
    WHERE (p.deleted_at IS NOT NULL) = ? AND p.is_template = ?
      AND (? = '' OR p.title LIKE ? ESCAPE '\\' OR EXISTS (SELECT 1 FROM slides s WHERE s.presentation_id = p.id AND s.body LIKE ? ESCAPE '\\'))
    ORDER BY p.builtin DESC, (p.sort_order = 0), p.sort_order, p.title COLLATE NOCASE LIMIT 500`).all(q.trashed ? 1 : 0, q.templates ? 1 : 0, q.query.trim(), like, like) as (Row & { n: number })[]
  return rows.map((r) => ({
    id: Number(r.id), title: r.title, category: (CATS.includes(r.category) ? r.category : 'other') as PresCategory,
    isTemplate: Number(r.is_template) === 1, builtin: Number(r.builtin) === 1, slideCount: Number(r.n), updatedAt: r.updated_at, group: cleanGroup(r.group_name)
  }))
}

export function getPresentation(db: SqlDb, id: number): PresentationFull | null {
  const p = db.prepare('SELECT * FROM presentations WHERE id = ?').get(id) as Row | undefined
  if (!p) return null
  const s = json(p.settings_json)
  const slides = (db.prepare('SELECT id, body, format_json FROM slides WHERE presentation_id = ? ORDER BY position').all(id) as { id: number; body: string; format_json: string }[])
    .map((r) => slideOf(Number(r.id), r.body, r.format_json))
  return {
    id: Number(p.id), title: p.title, category: (CATS.includes(p.category) ? p.category : 'other') as PresCategory,
    isTemplate: Number(p.is_template) === 1, builtin: Number(p.builtin) === 1, createdAt: p.created_at, updatedAt: p.updated_at,
    background: isBgColor(s.background) ? s.background : '#0b1f3a',
    backgroundMedia: parseBackgroundMedia(s.media), format: parseFormat(s.format) ?? sanitizeFormat(s.format), slides
  }
}

export const isDeleted = (db: SqlDb, id: number): boolean =>
  !!(db.prepare('SELECT deleted_at FROM presentations WHERE id = ?').get(id) as { deleted_at: string | null } | undefined)?.deleted_at

const settingsJson = (p: PresentationInput) => JSON.stringify({ background: p.background, media: p.backgroundMedia, format: p.format })

function writeSlides(db: SqlDb, id: number, slides: PresSlide[]): void {
  const ins = db.prepare('INSERT INTO slides(presentation_id, position, body, format_json) VALUES (?, ?, ?, ?)')
  slides.forEach((s, i) => ins.run(id, i, elementsText(s.elements), JSON.stringify({
    name: s.name, background: s.background, media: s.media, elements: s.elements, playback: s.playback, notes: s.notes, group: cleanGroup(s.group), advanceSec: s.advanceSec ?? null, transition: s.transition ?? null, ...(isSlideColor(s.color) ? { color: s.color } : {}),
    ...(isTextMotion(s.motion) && hasMotion(s.motion) ? { motion: s.motion } : {}), ...(s.hotkey ? { hotkey: s.hotkey } : {})
  })))
}

export function createPresentation(db: SqlDb, p: PresentationInput, builtin = false): PresentationFull {
  const id = tx(db, () => {
    const t = now()
    const r = db.prepare('INSERT INTO presentations(title, category, is_template, builtin, settings_json, created_at, updated_at) VALUES (?,?,?,?,?,?,?)')
      .run(p.title.trim(), p.category, p.isTemplate ? 1 : 0, builtin ? 1 : 0, settingsJson(p), t, t)
    const pid = Number(r.lastInsertRowid)
    writeSlides(db, pid, p.slides)
    return pid
  })
  return getPresentation(db, id) as PresentationFull
}

/** Replaces the presentation's details and slides atomically. Built-in templates are read only. */
export function savePresentation(db: SqlDb, id: number, p: PresentationInput): string {
  return tx(db, () => {
    const cur = db.prepare('SELECT builtin FROM presentations WHERE id = ?').get(id) as { builtin: number } | undefined
    if (!cur) throw new Error('That presentation no longer exists.')
    if (Number(cur.builtin) === 1) throw new Error('Built-in templates cannot be changed. Duplicate it to make your own version.')
    const t = now()
    db.prepare('UPDATE presentations SET title = ?, category = ?, is_template = ?, settings_json = ?, updated_at = ? WHERE id = ?')
      .run(p.title.trim(), p.category, p.isTemplate ? 1 : 0, settingsJson(p), t, id)
    db.prepare('DELETE FROM slides WHERE presentation_id = ?').run(id)
    writeSlides(db, id, p.slides)
    return t
  })
}

/** Copy a presentation (to edit a copy, save a design as a template, or start a presentation from a template). */
export function duplicatePresentation(db: SqlDb, id: number, opts: { title?: string; asTemplate?: boolean } = {}): PresentationFull {
  const src = getPresentation(db, id)
  if (!src) throw new Error('That presentation no longer exists.')
  const { id: _i, builtin: _b, createdAt: _c, updatedAt: _u, ...input } = src
  let n = 0
  const fresh = input.slides.map((s) => ({ ...s, id: `copy-${++n}` }))
  const copy = createPresentation(db, { ...input, slides: fresh, title: opts.title ?? `${src.title} (copy)`, isTemplate: opts.asTemplate ?? input.isTemplate })
  const g = (db.prepare('SELECT group_name FROM presentations WHERE id = ?').get(id) as { group_name: string } | undefined)?.group_name
  if (g) setPresentationGroup(db, copy.id, g)
  return copy
}

export function deletePresentation(db: SqlDb, id: number): void {
  const r = db.prepare('SELECT builtin FROM presentations WHERE id = ?').get(id) as { builtin: number } | undefined
  if (r && Number(r.builtin) === 1) throw new Error('Built-in templates cannot be deleted.')
  db.prepare('UPDATE presentations SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL').run(now(), id)
}
export const restorePresentation = (db: SqlDb, id: number): void => { db.prepare('UPDATE presentations SET deleted_at = NULL WHERE id = ?').run(id) }

/** Adds any missing built-in templates. Safe to run on every start. */
export function ensureBuiltInTemplates(db: SqlDb): number {
  let counter = 0
  let added = 0
  for (const t of builtInTemplates(() => `t${++counter}`)) {
    if (db.prepare('SELECT 1 AS x FROM presentations WHERE builtin = 1 AND title = ?').get(t.title)) continue
    createPresentation(db, t, true)
    added++
  }
  return added
}

/** Puts a presentation in a sidebar group, or takes it out with ''. Built-in templates can be grouped too (nothing about their content changes). */
export function setPresentationGroup(db: SqlDb, id: number, group: unknown): void {
  const r = db.prepare('UPDATE presentations SET group_name = ? WHERE id = ?').run(cleanGroup(group), id)
  if (Number(r.changes) !== 1) throw new Error('That presentation no longer exists.')
}

/** Saves the sidebar order: the ids given become 1, 2, 3...; presentations not listed keep their place after them. */
export function reorderPresentations(db: SqlDb, orderedIds: number[]): void {
  tx(db, () => {
    const up = db.prepare('UPDATE presentations SET sort_order = ? WHERE id = ?')
    orderedIds.forEach((pid, i) => up.run(i + 1, pid))
    db.prepare('UPDATE presentations SET sort_order = ? WHERE sort_order = 0 AND id NOT IN (' + (orderedIds.length ? orderedIds.map(() => '?').join(',') : 'NULL') + ')').run(orderedIds.length + 1, ...orderedIds)
  })
}
