import { tx, type SqlDb } from './migrate'
import { bookName } from '@shared/bibleBooks'
import { END, formatReference } from '@shared/bibleRef'
import type { BibleHit, BibleImportMeta, BiblePassage, BibleRef, BibleTranslation, BibleVerse } from '@shared/types'

interface TRow { id: number; abbreviation: string; name: string; language: string; copyright: string; license: string; imported_at: string; n: number }

const toTranslation = (r: TRow): BibleTranslation => ({
  id: Number(r.id), abbreviation: r.abbreviation, name: r.name, language: r.language, copyright: r.copyright, license: r.license,
  verseCount: Number(r.n), importedAt: r.imported_at
})
const SELECT = `SELECT t.*, (SELECT COUNT(*) FROM bible_verses v WHERE v.translation_id = t.id) AS n FROM bible_translations t`

export function listTranslations(db: SqlDb): BibleTranslation[] {
  return (db.prepare(`${SELECT} WHERE t.complete = 1 ORDER BY t.abbreviation COLLATE NOCASE`).all() as TRow[]).map(toTranslation)
}
export function getTranslation(db: SqlDb, abbreviation: string): BibleTranslation | null {
  const r = db.prepare(`${SELECT} WHERE t.complete = 1 AND t.abbreviation = ? COLLATE NOCASE`).get(abbreviation) as TRow | undefined
  return r ? toTranslation(r) : null
}

/** Start an import. The translation stays hidden (complete = 0) until every verse is in, so a crash never leaves half a Bible visible. */
export function beginImport(db: SqlDb, m: BibleImportMeta): number {
  if (getTranslation(db, m.abbreviation)) throw new Error(`A translation named “${m.abbreviation}” is already installed. Delete it first, or choose a different short name.`)
  db.prepare('DELETE FROM bible_translations WHERE abbreviation = ? COLLATE NOCASE AND complete = 0').run(m.abbreviation)
  const r = db.prepare('INSERT INTO bible_translations(abbreviation, name, language, copyright, license, complete, imported_at) VALUES (?,?,?,?,?,0,?)')
    .run(m.abbreviation, m.name, m.language, m.copyright, m.license, new Date().toISOString())
  return Number(r.lastInsertRowid)
}
export function insertChunk(db: SqlDb, id: number, verses: BibleVerse[]): void {
  tx(db, () => {
    const ins = db.prepare('INSERT INTO bible_verses(translation_id, book, chapter, verse, text) VALUES (?,?,?,?,?)')
    for (const v of verses) ins.run(id, v.book, v.chapter, v.verse, v.text)
  })
}
export const finishImport = (db: SqlDb, id: number): void => { db.prepare('UPDATE bible_translations SET complete = 1 WHERE id = ?').run(id) }
export const deleteTranslation = (db: SqlDb, id: number): void => { db.prepare('DELETE FROM bible_translations WHERE id = ?').run(id) }
/** Removes imports that never finished (for example after a crash). Runs at start. */
export const cleanIncomplete = (db: SqlDb): number => Number(db.prepare('DELETE FROM bible_translations WHERE complete = 0').run().changes)

/** Imports in chunks and lets the event loop run in between, so live commands are never held up. */
export async function importBible(db: SqlDb, meta: BibleImportMeta, verses: BibleVerse[], chunk = 2000): Promise<BibleTranslation> {
  const id = beginImport(db, meta)
  try {
    for (let i = 0; i < verses.length; i += chunk) {
      insertChunk(db, id, verses.slice(i, i + chunk))
      await new Promise<void>((resolve) => setImmediate(resolve))
    }
    finishImport(db, id)
  } catch (e) {
    deleteTranslation(db, id)
    throw e
  }
  return getTranslation(db, meta.abbreviation) as BibleTranslation
}

export function getPassage(db: SqlDb, abbreviation: string, ref: BibleRef): BiblePassage {
  const translation = getTranslation(db, abbreviation)
  if (!translation) throw new Error(`The translation “${abbreviation}” is not installed.`)
  const found = new Map<string, BibleVerse>()
  const missing: string[] = []
  const q = db.prepare(`SELECT book, chapter, verse, text FROM bible_verses WHERE translation_id = ? AND book = ?
    AND (chapter > ? OR (chapter = ? AND verse >= ?)) AND (chapter < ? OR (chapter = ? AND verse <= ?)) ORDER BY chapter, verse`)
  for (const g of ref.ranges) {
    const rows = q.all(translation.id, ref.book, g.c1, g.c1, g.v1, g.c2, g.c2, g.v2) as BibleVerse[]
    const have = new Set(rows.map((r) => `${r.chapter}:${r.verse}`))
    if (rows.length === 0) missing.push(formatReference({ book: ref.book, ranges: [g] }))
    else if (g.c1 === g.c2 && g.v2 !== END) {
      const gone: number[] = []
      for (let v = g.v1; v <= g.v2; v++) if (!have.has(`${g.c1}:${v}`)) gone.push(v)
      if (gone.length) missing.push(`${bookName(ref.book)} ${g.c1}:${gone.join(', ')}`)
    }
    for (const r of rows) found.set(`${r.chapter}:${r.verse}`, { book: Number(r.book), chapter: Number(r.chapter), verse: Number(r.verse), text: r.text })
  }
  const verses = [...found.values()].sort((a, b) => a.chapter - b.chapter || a.verse - b.verse)
  return { translation, reference: formatReference(ref), verses, missing }
}

export function chapterCounts(db: SqlDb, abbreviation: string, book: number): { chapter: number; verses: number }[] {
  const t = getTranslation(db, abbreviation)
  if (!t) return []
  return (db.prepare('SELECT chapter, MAX(verse) AS verses FROM bible_verses WHERE translation_id = ? AND book = ? GROUP BY chapter ORDER BY chapter').all(t.id, book) as { chapter: number; verses: number }[])
    .map((r) => ({ chapter: Number(r.chapter), verses: Number(r.verses) }))
}
export function booksIn(db: SqlDb, abbreviation: string): number[] {
  const t = getTranslation(db, abbreviation)
  return t ? (db.prepare('SELECT DISTINCT book FROM bible_verses WHERE translation_id = ? ORDER BY book').all(t.id) as { book: number }[]).map((r) => Number(r.book)) : []
}

/** Every word must appear (in any order). */
export function searchVerses(db: SqlDb, abbreviation: string, query: string, limit = 100): BibleHit[] {
  const t = getTranslation(db, abbreviation)
  const words = query.toLowerCase().split(/\s+/).filter((w) => w.length > 0).slice(0, 6)
  if (!t || words.length === 0) return []
  const esc = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`)
  const where = words.map(() => "text LIKE ? ESCAPE '\\'").join(' AND ')
  const rows = db.prepare(`SELECT book, chapter, verse, text FROM bible_verses WHERE translation_id = ? AND ${where} ORDER BY book, chapter, verse LIMIT ?`)
    .all(t.id, ...words.map((w) => `%${esc(w)}%`), limit) as BibleVerse[]
  return rows.map((r) => ({ book: Number(r.book), chapter: Number(r.chapter), verse: Number(r.verse), text: r.text, reference: formatReference({ book: Number(r.book), ranges: [{ c1: Number(r.chapter), v1: Number(r.verse), c2: Number(r.chapter), v2: Number(r.verse) }] }) }))
}
