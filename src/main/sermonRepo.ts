import type { SqlDb } from './migrate'
import type { SermonNotes } from '@shared/sermonNotes'

/** The sermon notes of a service ('' when it has none yet). */
export function getSermon(db: SqlDb, playlistId: number): SermonNotes {
  const r = db.prepare('SELECT title, body, updated_at FROM sermon_notes WHERE playlist_id = ?').get(playlistId) as { title: string; body: string; updated_at: string } | undefined
  return { playlistId, title: r?.title ?? '', body: r?.body ?? '', updatedAt: r?.updated_at ?? '' }
}

export function saveSermon(db: SqlDb, playlistId: number, title: string, body: string): string {
  if (!db.prepare('SELECT 1 AS x FROM playlists WHERE id = ?').get(playlistId)) throw new Error('That service no longer exists.')
  const t = new Date().toISOString()
  db.prepare('INSERT INTO sermon_notes(playlist_id, title, body, updated_at) VALUES (?,?,?,?) ON CONFLICT(playlist_id) DO UPDATE SET title = excluded.title, body = excluded.body, updated_at = excluded.updated_at')
    .run(playlistId, title, body, t)
  return t
}
