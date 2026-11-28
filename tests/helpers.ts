import { createRequire } from 'module'
import { readdirSync, readFileSync } from 'fs'
import { join } from 'path'
import { migrate, type SqlDb } from '../src/main/migrate'
import { DEFAULT_FORMAT } from '../src/shared/format'
import type { SongInput } from '../src/shared/types'

/** In-memory SQLite via Node's built-in node:sqlite (the app's better-sqlite3 is built for Electron, not Node). */
export function testDb(): SqlDb {
  const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite')
  const db = new DatabaseSync(':memory:') as SqlDb
  db.exec('PRAGMA foreign_keys = ON')
  const dir = join(__dirname, '..', 'migrations')
  const migrations = readdirSync(dir).filter((f) => f.endsWith('.sql')).map((f) => ({
    version: parseInt(f.split('_')[0], 10), name: f, sql: readFileSync(join(dir, f), 'utf8')
  }))
  migrate(db, migrations)
  return db
}

export const song = (over: Partial<SongInput> = {}): SongInput => ({
  title: 'Amazing Grace', author: 'John Newton', copyright: '', licenseInfo: '', ccliNumber: '', language: 'en',
  tags: 'hymn', background: '#14233f', backgroundMedia: null, format: { ...DEFAULT_FORMAT }, originalImport: null,
  sections: [
    { id: 'a', kind: 'verse', label: 'Verse 1', slides: [{ id: 'a1', body: 'Amazing grace how sweet the sound\nThat saved a wretch like me', background: null, media: null, format: null }] },
    { id: 'b', kind: 'chorus', label: 'Chorus', slides: [{ id: 'b1', body: 'My chains are gone', background: '#223344', media: null, format: null }, { id: 'b2', body: 'I\u2019ve been set free', background: null, media: null, format: null }] }
  ],
  ...over
})
