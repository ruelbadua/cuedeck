import { describe, expect, it } from 'vitest'
import { migrate } from '../src/main/migrate'
import { testDb } from './helpers'

const tables = (db: ReturnType<typeof testDb>) =>
  (db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[]).map((r) => r.name)

describe('database migrations', () => {
  it('creates the core schema', () => {
    const t = tables(testDb())
    for (const n of ['songs', 'song_sections', 'slides', 'playlists', 'playlist_items', 'media_assets', 'settings', 'schema_migrations'])
      expect(t).toContain(n)
  })
  it('is idempotent', () => {
    const db = testDb()
    expect(migrate(db, [])).toEqual([])
  })
  it('rolls back a failing migration completely', () => {
    const db = testDb()
    expect(() => migrate(db, [{ version: 99, name: 'bad', sql: 'CREATE TABLE half_done(a); SELECT * FROM does_not_exist;' }])).toThrow()
    expect(tables(db)).not.toContain('half_done')
    expect((db.prepare('SELECT COUNT(*) AS n FROM schema_migrations WHERE version = 99').get() as { n: number }).n).toBe(0)
  })
  it('enforces that a slide has exactly one owner', () => {
    const db = testDb()
    expect(() => db.prepare("INSERT INTO slides(position, body) VALUES (0, 'orphan')").run()).toThrow()
  })
})
