/**
 * Song credits (copyright / CCLI) on the audience screen, and the song usage report churches send to CCLI.
 * Pure functions only, so they can be unit tested.
 */

/** Which slides of a song carry the credit line. */
export type CreditMode = 'off' | 'first' | 'last' | 'firstLast' | 'all'
export const CREDIT_MODES: readonly CreditMode[] = ['off', 'first', 'last', 'firstLast', 'all']

export interface CcliSettings {
  licenseNumber: string // the church's CCLI license (CSL) number, shown after the song's own details
  creditMode: CreditMode
  creditScale: number // percent of the default credit size (50..200)
  recordUsage: boolean // count each song once per day when it goes live (never in rehearsal)
}

export const DEFAULT_CCLI: CcliSettings = { licenseNumber: '', creditMode: 'off', creditScale: 100, recordUsage: true }

const LICENSE = /^[0-9A-Za-z -]{0,20}$/
export function isCcliSettings(x: unknown): x is CcliSettings {
  if (typeof x !== 'object' || x === null) return false
  const c = x as Record<string, unknown>
  return typeof c.licenseNumber === 'string' && LICENSE.test(c.licenseNumber) &&
    CREDIT_MODES.includes(c.creditMode as CreditMode) &&
    typeof c.creditScale === 'number' && Number.isInteger(c.creditScale) && c.creditScale >= 50 && c.creditScale <= 200 &&
    typeof c.recordUsage === 'boolean'
}

/** Settings saved before these fields existed: fill in what is missing. */
export function withCcliDefaults(x: unknown): CcliSettings {
  const merged = { ...DEFAULT_CCLI, ...(typeof x === 'object' && x !== null ? x : {}) }
  return isCcliSettings(merged) ? merged : DEFAULT_CCLI
}

export interface SongCredit { title: string; author: string; copyright: string; ccliNumber: string }

const clean = (s: string): string => s.replace(/\s+/g, ' ').trim()

/**
 * The song's part of the credit: `"Title" Author · © 2001 Publisher · CCLI Song #1234`.
 * A song with no author, copyright or CCLI number has no credit (an empty string), so nothing is drawn.
 */
export function songCredit(s: SongCredit): string {
  const author = clean(s.author)
  const copyright = clean(s.copyright)
  const number = clean(s.ccliNumber)
  if (!author && !copyright && !number) return ''
  const parts: string[] = []
  parts.push(author ? `“${clean(s.title)}” ${author}` : `“${clean(s.title)}”`)
  if (copyright) parts.push(/^(©|\(c\)|copyright)/i.test(copyright) ? copyright : `© ${copyright}`)
  if (number) parts.push(`CCLI Song #${number}`)
  return parts.join(' · ')
}

/** The full line shown on the slide: the song's credit, then the church's license number. */
export function creditLine(credit: string, licenseNumber: string): string {
  if (!credit) return ''
  const lic = clean(licenseNumber)
  return lic ? `${credit} · CCLI License #${lic}` : credit
}

/** Whether slide `index` (0-based) of a song with `count` slides carries the credit. */
export function creditOnSlide(mode: CreditMode, index: number, count: number): boolean {
  if (count <= 0 || index < 0 || index >= count) return false
  switch (mode) {
    case 'off': return false
    case 'all': return true
    case 'first': return index === 0
    case 'last': return index === count - 1
    case 'firstLast': return index === 0 || index === count - 1
  }
}

// ---------- Usage report ----------

/** One song in a usage report: how many days it was projected in the period, and on which days. */
export interface UsageRow {
  songId: number
  title: string
  author: string
  copyright: string
  ccliNumber: string
  uses: number
  dates: string[] // YYYY-MM-DD, oldest first
}

export interface UsageReport { from: string; to: string; rows: UsageRow[]; totalUses: number }

const DAY = /^\d{4}-\d{2}-\d{2}$/
export const isDay = (v: unknown): v is string => typeof v === 'string' && DAY.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`))

/** The local calendar day (YYYY-MM-DD) of a moment: a Sunday evening service is that Sunday, not Monday in UTC. */
export function localDay(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** A report period: `months` whole months back from `today`, e.g. the last 6 months for a CCLI reporting period. */
export function periodBack(today: Date, months: number): { from: string; to: string } {
  const start = new Date(today.getFullYear(), today.getMonth() - months, today.getDate() + 1)
  return { from: localDay(start), to: localDay(today) }
}

const csvCell = (v: string | number): string => {
  const s = String(v)
  // Quote everything that could break a column, and defuse spreadsheet formulas (=, +, -, @ at the start).
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s
  return /[",\n\r]/.test(safe) || safe !== s ? `"${safe.replace(/"/g, '""')}"` : safe
}

/** The report as CSV for a spreadsheet or for typing into the CCLI reporting site. */
export function usageCsv(r: UsageReport, licenseNumber: string): string {
  const lines = [
    ['CCLI License', clean(licenseNumber)].map(csvCell).join(','),
    ['Period', `${r.from} to ${r.to}`].map(csvCell).join(','),
    '',
    ['Title', 'Author', 'Copyright', 'CCLI Song Number', 'Times used', 'Dates'].join(',')
  ]
  for (const row of r.rows) {
    lines.push([row.title, row.author, row.copyright, row.ccliNumber, row.uses, row.dates.join(' ')].map(csvCell).join(','))
  }
  return lines.join('\r\n') + '\r\n'
}
