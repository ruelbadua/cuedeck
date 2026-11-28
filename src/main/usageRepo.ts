import type { SqlDb } from './migrate'
import { isDay, type UsageReport, type UsageRow } from '@shared/ccli'

interface SongRow { title: string; author: string | null; copyright: string | null; ccli_number: string | null }

/**
 * Counts a song as used on `day`. A song is counted once per day however many times its slides go live,
 * which is how CCLI counts it. Returns true when this was the first use that day.
 */
export function recordSongUse(db: SqlDb, songId: number, day: string, at = new Date().toISOString()): boolean {
  if (!Number.isInteger(songId) || songId < 1 || !isDay(day)) throw new Error('Invalid song use')
  const s = db.prepare('SELECT title, author, copyright, ccli_number FROM songs WHERE id = ?').get(songId) as SongRow | undefined
  if (!s) return false
  const r = db.prepare(`INSERT OR IGNORE INTO song_usage(song_id, used_on, first_at, title, author, copyright, ccli_number)
    VALUES (?, ?, ?, ?, ?, ?, ?)`).run(songId, day, at, s.title, s.author ?? '', s.copyright ?? '', s.ccli_number ?? '') as { changes: number | bigint }
  return Number(r.changes) > 0
}

/** Songs used between two days (inclusive), most used first. The details shown are the most recent ones recorded. */
export function usageReport(db: SqlDb, from: string, to: string): UsageReport {
  if (!isDay(from) || !isDay(to)) throw new Error('Choose a start and an end date.')
  if (from > to) throw new Error('The start date is after the end date.')
  const rows = db.prepare(`SELECT song_id, used_on, title, author, copyright, ccli_number FROM song_usage
    WHERE used_on BETWEEN ? AND ? ORDER BY used_on, id`).all(from, to) as
    { song_id: number; used_on: string; title: string; author: string; copyright: string; ccli_number: string }[]
  const bySong = new Map<number, UsageRow>()
  for (const r of rows) {
    const id = Number(r.song_id)
    const row = bySong.get(id) ?? { songId: id, title: r.title, author: r.author, copyright: r.copyright, ccliNumber: r.ccli_number, uses: 0, dates: [] }
    // Later rows win, so a corrected CCLI number shows in the report.
    Object.assign(row, { title: r.title, author: r.author, copyright: r.copyright, ccliNumber: r.ccli_number || row.ccliNumber })
    row.uses += 1
    row.dates.push(r.used_on)
    bySong.set(id, row)
  }
  const list = [...bySong.values()].sort((a, b) => b.uses - a.uses || a.title.localeCompare(b.title))
  return { from, to, rows: list, totalUses: list.reduce((n, r) => n + r.uses, 0) }
}

/** Removes one recorded use (a song that went live by mistake). */
export function removeSongUse(db: SqlDb, songId: number, day: string): void {
  if (!Number.isInteger(songId) || !isDay(day)) throw new Error('Invalid song use')
  db.prepare('DELETE FROM song_usage WHERE song_id = ? AND used_on = ?').run(songId, day)
}

export interface UsageEntry { songId: number; day: string; at: string; title: string; author: string; copyright: string; ccliNumber: string }

/** Every recorded use, oldest first (for backups). */
export function allUses(db: SqlDb): UsageEntry[] {
  return (db.prepare('SELECT song_id, used_on, first_at, title, author, copyright, ccli_number FROM song_usage ORDER BY used_on, id').all() as
    { song_id: number; used_on: string; first_at: string; title: string; author: string; copyright: string; ccli_number: string }[])
    .map((r) => ({ songId: Number(r.song_id), day: r.used_on, at: r.first_at, title: r.title, author: r.author, copyright: r.copyright, ccliNumber: r.ccli_number }))
}

/** Adds a use exactly as recorded elsewhere (restoring a backup). Returns false when that song already has a use that day. */
export function importUse(db: SqlDb, u: UsageEntry): boolean {
  if (!Number.isInteger(u.songId) || u.songId < 1 || !isDay(u.day)) throw new Error('Invalid song use')
  const r = db.prepare(`INSERT OR IGNORE INTO song_usage(song_id, used_on, first_at, title, author, copyright, ccli_number)
    VALUES (?, ?, ?, ?, ?, ?, ?)`).run(u.songId, u.day, u.at, u.title, u.author, u.copyright, u.ccliNumber) as { changes: number | bigint }
  return Number(r.changes) > 0
}
