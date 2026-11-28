import { isSlide } from './validate'
import type { Slide } from './types'

/** What the app saves while running, so it can offer to bring the screen back after a crash or power cut. */
export interface SavedSession { slide: Slide | null; savedAt: string }

/** Offered to the operator after an unexpected shutdown. Nothing is ever put on screen without them choosing it. */
export interface RecoveryOffer { slide: Slide; savedAt: string; title: string }

/** How old a saved slide may be and still be offered (a crash during a service, not last week's service). */
export const RECOVERY_WINDOW_MS = 6 * 60 * 60 * 1000

/**
 * Whether to offer the last live slide back. Only after an unclean exit (the app did not close normally),
 * only when something was live, and only when it was live recently.
 */
export function recoveryOffer(saved: unknown, cleanExit: unknown, now: number): RecoveryOffer | null {
  if (cleanExit === true) return null
  if (typeof saved !== 'object' || saved === null) return null
  const s = saved as Record<string, unknown>
  if (!isSlide(s.slide) || typeof s.savedAt !== 'string') return null
  const at = Date.parse(s.savedAt)
  if (Number.isNaN(at) || at > now + 60_000 || now - at > RECOVERY_WINDOW_MS) return null
  const slide = s.slide
  const firstLine = slide.text.split('\n').find((l) => l.trim())?.trim() ?? ''
  const title = [slide.group, slide.label].filter(Boolean).join(' · ') || firstLine.slice(0, 60) || 'A slide'
  return { slide, savedAt: s.savedAt, title }
}

/** Plain facts for a support request: versions, screens, folders. No library content and no secrets. */
export interface DiagnosticsInfo {
  appVersion: string
  electron: string
  chrome: string
  node: string
  os: string
  locale: string
  dbVersion: number
  displays: { label: string; width: number; height: number; primary: boolean }[]
  userData: string
  logFile: string
  counts: Record<string, number>
  recentErrors: string[]
}

export function formatDiagnostics(d: DiagnosticsInfo, now = new Date()): string {
  const lines = [
    `CueDeck diagnostics · ${now.toISOString()}`,
    `App ${d.appVersion} · Electron ${d.electron} · Chrome ${d.chrome} · Node ${d.node}`,
    `OS ${d.os} · locale ${d.locale}`,
    `Database schema version ${d.dbVersion}`,
    `Library: ${Object.entries(d.counts).map(([k, v]) => `${v} ${k}`).join(', ') || 'empty'}`,
    `Displays (${d.displays.length}):`,
    ...d.displays.map((x, i) => `  ${i + 1}. ${x.label} ${x.width}×${x.height}${x.primary ? ' (main)' : ''}`),
    `Data folder: ${d.userData}`,
    `Log file: ${d.logFile}`,
    `Recent errors (${d.recentErrors.length}):`,
    ...(d.recentErrors.length ? d.recentErrors.map((e) => `  ${e}`) : ['  none'])
  ]
  return lines.join('\n')
}

/** The last `max` warning/error lines of the log, newest last. */
export function recentLogProblems(logText: string, max = 15): string[] {
  return logText.split(/\r?\n/).filter((l) => /\[(error|warn)\]/.test(l)).slice(-max).map((l) => (l.length > 300 ? `${l.slice(0, 300)}…` : l))
}
