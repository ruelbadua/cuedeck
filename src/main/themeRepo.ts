import type { SqlDb } from './migrate'
import { parseFormat } from '@shared/format'
import { parseBackgroundMedia } from '@shared/media'
import { parseThemeData, THEME_PRESETS } from '@shared/themes'
import type { Theme, ThemeData } from '@shared/types'

interface Row { id: number; name: string; category: string; format_json: string; builtin: number; updated_at: string }

const toTheme = (r: Row): Theme => {
  let data: ThemeData | null = null
  try { data = parseThemeData(JSON.parse(r.format_json)) } catch { /* damaged row: fall back below */ }
  if (!data) {
    // A damaged theme must never break the library: show it with a safe default look.
    const o = (() => { try { return JSON.parse(r.format_json) as Record<string, unknown> } catch { return {} } })()
    data = {
      background: typeof o.background === 'string' && /^#[0-9a-fA-F]{6}$/.test(o.background) ? o.background : '#0b1f3a',
      media: parseBackgroundMedia(o.media), format: parseFormat(o.format) ?? THEME_PRESETS[0].data.format
    }
  }
  return { id: Number(r.id), name: r.name, category: r.category, builtin: Number(r.builtin) === 1, data, updatedAt: r.updated_at }
}

export function listThemes(db: SqlDb): Theme[] {
  return (db.prepare('SELECT * FROM themes WHERE deleted_at IS NULL ORDER BY builtin DESC, name COLLATE NOCASE').all() as Row[]).map(toTheme)
}
export function getTheme(db: SqlDb, id: number): Theme | null {
  const r = db.prepare('SELECT * FROM themes WHERE id = ?').get(id) as Row | undefined
  return r ? toTheme(r) : null
}

function uniqueName(db: SqlDb, base: string): string {
  for (let i = 1; ; i++) {
    const name = i === 1 ? base : `${base} (${i})`
    if (!db.prepare('SELECT 1 AS x FROM themes WHERE name = ?').get(name)) return name
  }
}

export function createTheme(db: SqlDb, name: string, category: string, data: ThemeData): Theme {
  const n = name.trim()
  if (!n) throw new Error('A theme needs a name.')
  if (db.prepare('SELECT 1 AS x FROM themes WHERE name = ?').get(n)) throw new Error('A theme with that name already exists.')
  const r = db.prepare('INSERT INTO themes(name, category, format_json, builtin) VALUES (?,?,?,0)').run(n, category.trim() || 'Custom', JSON.stringify(data))
  return getTheme(db, Number(r.lastInsertRowid)) as Theme
}

/** Built-in presets are read-only; duplicate one to change it. */
export function updateTheme(db: SqlDb, id: number, name: string, category: string, data: ThemeData): Theme {
  const cur = getTheme(db, id)
  if (!cur) throw new Error('That theme no longer exists.')
  if (cur.builtin) throw new Error('Built-in themes cannot be changed. Duplicate it to make your own version.')
  const n = name.trim()
  if (!n) throw new Error('A theme needs a name.')
  if (db.prepare('SELECT 1 AS x FROM themes WHERE name = ? AND id <> ?').get(n, id)) throw new Error('A theme with that name already exists.')
  db.prepare("UPDATE themes SET name = ?, category = ?, format_json = ?, updated_at = datetime('now') WHERE id = ?").run(n, category.trim() || 'Custom', JSON.stringify(data), id)
  return getTheme(db, id) as Theme
}

export function duplicateTheme(db: SqlDb, id: number): Theme {
  const cur = getTheme(db, id)
  if (!cur) throw new Error('That theme no longer exists.')
  return createTheme(db, uniqueName(db, `${cur.name} copy`), cur.builtin ? 'Custom' : cur.category, cur.data)
}

export function deleteTheme(db: SqlDb, id: number): void {
  const cur = getTheme(db, id)
  if (!cur) return
  if (cur.builtin) throw new Error('Built-in themes cannot be deleted.')
  db.prepare("UPDATE themes SET deleted_at = datetime('now') WHERE id = ?").run(id)
}

/** Adds any missing built-in presets. Safe to run on every start. */
export function ensurePresets(db: SqlDb): number {
  let added = 0
  for (const p of THEME_PRESETS) {
    if (db.prepare('SELECT 1 AS x FROM themes WHERE name = ?').get(p.name)) continue
    db.prepare("INSERT INTO themes(name, category, format_json, builtin) VALUES (?,?,?,1)").run(p.name, p.category, JSON.stringify(p.data))
    added++
  }
  return added
}
