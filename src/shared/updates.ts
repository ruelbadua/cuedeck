/**
 * Automatic updates from GitHub Releases. The app checks the repository's releases, downloads a newer installer in the background
 * and installs it when the app is closed, so it never restarts in the middle of a service; "Restart now" installs it at once.
 * Pure rules only (settings, the repository name, what the operator is told), so they can be tested.
 */
export interface UpdateSettings {
  auto: boolean // check by itself (at start and every few hours) and download in the background
  repo: string // "owner/name" on GitHub; '' = the repository the installer was built from
  prerelease: boolean // also take test (pre-release) versions
}
export const DEFAULT_UPDATES: UpdateSettings = { auto: true, repo: '', prerelease: false }

const REPO = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/

/** "owner/name" from what the person typed: "owner/name", or a github.com address of the repository or its releases. */
export function parseRepo(input: string): string | null {
  let s = input.trim()
  if (s === '') return ''
  const m = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/\s]+)\/([^/\s#?]+)/i.exec(s)
  if (m) s = `${m[1]}/${m[2]}`
  s = s.replace(/\.git$/i, '')
  return REPO.test(s) && !s.split('/')[1].startsWith('.') ? s : null
}

export function isUpdateSettings(x: unknown): x is UpdateSettings {
  if (typeof x !== 'object' || x === null) return false
  const u = x as Record<string, unknown>
  return typeof u.auto === 'boolean' && typeof u.prerelease === 'boolean' && typeof u.repo === 'string' && parseRepo(u.repo) === u.repo
}

export type UpdateStatus = 'unsupported' | 'unconfigured' | 'idle' | 'checking' | 'none' | 'available' | 'downloading' | 'ready' | 'error'
export interface UpdateState {
  status: UpdateStatus
  current: string // this app's version
  version: string | null // the newer version, when there is one
  notes: string | null // its release notes (plain text)
  percent: number // download progress 0..100
  checkedAt: number | null // ms
  error: string | null
  source: string | null // "owner/name" it checks
}
export const initialUpdateState = (current: string): UpdateState => ({ status: 'idle', current, version: null, notes: null, percent: 0, checkedAt: null, error: null, source: null })

/** How often an automatic check runs while the app is open, and how long after starting the first one waits. */
export const CHECK_EVERY_MS = 6 * 60 * 60 * 1000
export const FIRST_CHECK_MS = 45 * 1000

/** Release notes come as HTML (or a list of them): plain text, short enough for a card. */
export function plainNotes(notes: unknown, max = 1200): string | null {
  const raw = Array.isArray(notes) ? notes.map((n) => (typeof n === 'object' && n && 'note' in n ? String((n as { note: unknown }).note ?? '') : '')).join('\n') : typeof notes === 'string' ? notes : ''
  const text = raw.replace(/<\s*(br|\/p|\/li|\/h\d)\s*\/?>/gi, '\n').replace(/<li[^>]*>/gi, '• ').replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\n{3,}/g, '\n\n').trim()
  if (!text) return null
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text
}

/** One line for the operator. */
export function describeUpdate(s: UpdateState): string {
  switch (s.status) {
    case 'unsupported': return 'Updates work in the installed app (not while developing).'
    case 'unconfigured': return 'Set the GitHub repository the updates come from.'
    case 'idle': return 'Not checked yet.'
    case 'checking': return 'Checking for updates…'
    case 'none': return `You have the newest version (${s.current}).`
    case 'available': return `Version ${s.version} is available.`
    case 'downloading': return `Downloading version ${s.version}… ${Math.round(s.percent)}%`
    case 'ready': return `Version ${s.version} is ready. It installs when you close CueDeck, or restart now.`
    case 'error': return `Could not check for updates: ${s.error ?? 'unknown error'}`
  }
}

/** Short, readable error text from the updater (it can be long and technical). */
export function friendlyUpdateError(e: unknown): string {
  const m = String((e as Error)?.message ?? e ?? '')
  if (/404|not found|Cannot find latest/i.test(m)) return 'no release was found in that repository (it needs a published release with the installer and latest.yml).'
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|net::ERR|network/i.test(m)) return 'no internet connection.'
  if (/rate limit|403/i.test(m)) return 'GitHub is busy (rate limit). Try again in an hour.'
  if (/sha512|checksum/i.test(m)) return 'the download was damaged, so it was not installed. Try again.'
  if (/signature|publisher/i.test(m)) return 'the installer is not signed by the same publisher, so it was not installed.'
  return m.split('\n')[0].slice(0, 200) || 'unknown error'
}
