import { app } from 'electron'
import { appendFileSync, mkdirSync, renameSync, statSync } from 'fs'
import { join } from 'path'

let file: string | null = null
let writes = 0
const MAX_LOG_BYTES = 5 * 1024 * 1024

/** The log file's path (created on first use). */
export function logFile(): string {
  if (!file) {
    const dir = join(app.getPath('userData'), 'logs')
    mkdirSync(dir, { recursive: true })
    file = join(dir, 'app.log')
  }
  return file
}

/** Keeps the log from growing forever: past 5 MB it becomes app.old.log (replacing the older one) and a new log starts. */
function rotate(path: string): void {
  try { if (statSync(path).size > MAX_LOG_BYTES) renameSync(path, path.replace(/\.log$/, '.old.log')) } catch { /* no file yet */ }
}

export function log(level: 'info' | 'warn' | 'error', msg: string, err?: unknown): void {
  try {
    const path = logFile()
    if (writes++ % 200 === 0) rotate(path)
    const detail = err instanceof Error ? ` | ${err.stack ?? err.message}` : err ? ` | ${String(err)}` : ''
    appendFileSync(path, `${new Date().toISOString()} [${level}] ${msg}${detail}\n`)
  } catch {
    /* logging must never crash the app */
  }
}
