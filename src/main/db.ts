import Database from 'better-sqlite3'
import { bundledMigrations, migrate, type SqlDb } from './migrate'

export type Db = SqlDb

export function openDb(path: string): Db {
  const db = new Database(path)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  migrate(db, bundledMigrations())
  return db
}
