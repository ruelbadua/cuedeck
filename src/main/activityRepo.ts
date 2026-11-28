import type { SqlDb } from './migrate'
import type { RecentItem } from '@shared/types'

export function recordActivity(db: SqlDb, type: 'song' | 'playlist', id: number): void {
  db.prepare("INSERT INTO recent_activity(entity_type, entity_id, action, at) VALUES (?, ?, 'open', ?)").run(type, id, new Date().toISOString())
  // Keep the log small: only the newest 500 entries matter.
  db.prepare('DELETE FROM recent_activity WHERE id NOT IN (SELECT id FROM recent_activity ORDER BY id DESC LIMIT 500)').run()
}

export function listRecent(db: SqlDb, limit = 20): RecentItem[] {
  const rows = db.prepare(`SELECT entity_type, entity_id, MAX(at) AS at FROM recent_activity
    GROUP BY entity_type, entity_id ORDER BY MAX(id) DESC LIMIT 100`).all() as { entity_type: string; entity_id: number; at: string }[]
  const out: RecentItem[] = []
  for (const r of rows) {
    const id = Number(r.entity_id)
    if (r.entity_type === 'song') {
      const s = db.prepare('SELECT title, author FROM songs WHERE id = ? AND deleted_at IS NULL').get(id) as { title: string; author: string | null } | undefined
      if (s) out.push({ type: 'song', id, title: s.title, subtitle: s.author || 'Song', at: r.at })
    } else if (r.entity_type === 'playlist') {
      const p = db.prepare('SELECT name, service_date, is_template FROM playlists WHERE id = ? AND deleted_at IS NULL').get(id) as
        { name: string; service_date: string | null; is_template: number } | undefined
      if (p) out.push({ type: 'playlist', id, title: p.name, subtitle: Number(p.is_template) === 1 ? 'Template' : p.service_date ?? 'Playlist', at: r.at })
    }
    if (out.length >= limit) break
  }
  return out
}
