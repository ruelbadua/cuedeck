import type { SqlDb as Db } from './migrate'
import type { Settings } from '@shared/types'
import { DEFAULT_SETTINGS, validateSetting } from '@shared/validate'
import { transitionFollowUps } from '@shared/animation'

type Listener = (key: keyof Settings, all: Settings) => void

export class SettingsStore {
  private cache: Settings
  private listeners = new Set<Listener>()

  constructor(private db: Db) {
    this.cache = { ...DEFAULT_SETTINGS }
    const rows = db.prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[]
    for (const r of rows) {
      try {
        const v = JSON.parse(r.value)
        // Ignore stored values that no longer validate; fall back to safe defaults.
        if (r.key in DEFAULT_SETTINGS && validateSetting(r.key, v).ok) {
          ;(this.cache as unknown as Record<string, unknown>)[r.key] = v
        }
      } catch {
        /* corrupt row: keep default */
      }
    }
    // Settings saved before window styles and accent themes were separate: keep the look the person had.
    const has = (k: string) => rows.some((r) => r.key === k)
    const raw = (k: string): unknown => { try { return JSON.parse(rows.find((r) => r.key === k)?.value ?? 'null') } catch { return null } }
    if (!has('appearance') && raw('theme') === 'light') this.cache.appearance = 'daylight'
    if (!has('accentTheme') && has('accentColor')) this.cache.accentTheme = 'custom'
    // Saved before each transition had its own length: the one length the operator chose belongs to the transition they chose.
    if (!has('transitionDurations') && has('transitionMs')) this.cache.transitionDurations = { [this.cache.transitionType]: this.cache.transitionMs }
  }

  all(): Settings { return this.cache }
  get<K extends keyof Settings>(key: K): Settings[K] { return this.cache[key] }
  onChange(fn: Listener): void { this.listeners.add(fn) }

  set(key: string, value: unknown): Settings {
    const v = validateSetting(key, value)
    if (!v.ok) throw new Error(v.error)
    // Linked settings change together (a transition and its own length), in one step, before anyone is told.
    const follow = Object.entries(transitionFollowUps(key, value, this.cache)).filter(([k, v]) => validateSetting(k, v).ok)
    this.write(key, value)
    for (const [k, v] of follow) this.write(k, v)
    this.cache = { ...this.cache, [key]: value, ...Object.fromEntries(follow) }
    for (const k of [key, ...follow.map(([k]) => k)]) this.listeners.forEach((l) => l(k as keyof Settings, this.cache))
    return this.cache
  }

  /** Internal keys (not part of Settings), e.g. last live session for recovery. */
  setInternal(key: string, value: unknown): void { this.write(key, value) }
  getInternal(key: string): unknown {
    const row = this.db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined
    if (!row) return undefined
    try { return JSON.parse(row.value) } catch { return undefined }
  }

  private write(key: string, value: unknown): void {
    this.db
      .prepare(`INSERT INTO settings(key, value, updated_at) VALUES (?, ?, ?)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`)
      .run(key, JSON.stringify(value), new Date().toISOString())
  }
}
