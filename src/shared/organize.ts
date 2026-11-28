/** Pure helpers for groups and manual order, shared by the database code and the sidebars. */

export const MAX_GROUP_NAME = 60

/** A group name as it is stored: trimmed, single-spaced, no control characters, at most 60 characters. '' means no group. */
export function cleanGroup(v: unknown): string {
  if (typeof v !== 'string') return ''
  // eslint-disable-next-line no-control-regex
  return v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_GROUP_NAME)
}

/** Moves one id to a new position in a list. Unknown ids and out-of-range targets are handled (clamped); the input is not changed. */
export function moveId<T>(ids: readonly T[], id: T, to: number): T[] {
  const from = ids.indexOf(id)
  if (from < 0) return [...ids]
  const out = ids.filter((x) => x !== id)
  out.splice(Math.max(0, Math.min(out.length, to)), 0, id)
  return out
}

export interface Section<T> { name: string; items: T[] }

/**
 * Splits an ordered list into sections for display: ungrouped entries first (in order), then each group in the order it first appears.
 * `order` is how the group headings are placed: 'first-seen' keeps the order of the list.
 */
export function sectionsOf<T>(items: readonly T[], groupOf: (t: T) => string): Section<T>[] {
  const loose: T[] = []
  const named = new Map<string, T[]>()
  for (const it of items) {
    const g = cleanGroup(groupOf(it))
    if (!g) loose.push(it)
    else (named.get(g) ?? named.set(g, []).get(g)!).push(it)
  }
  return [{ name: '', items: loose }, ...[...named].map(([name, list]) => ({ name, items: list }))]
}

/** The distinct group names, in first-seen order. */
export const groupNames = <T,>(items: readonly T[], groupOf: (t: T) => string): string[] =>
  sectionsOf(items, groupOf).filter((s) => s.name).map((s) => s.name)

// ---------- Drag and drop into, out of and between groups ----------

/** What is being dragged: one entry, or a whole group (which moves as one block). */
export type Dragged<T> = { kind: 'item'; id: T } | { kind: 'group'; name: string }

/**
 * Where it is dropped.
 * - before: just above an entry (an entry joins that entry's group).
 * - beforeGroup: just above a group heading (an entry goes there with no group).
 * - into: onto a group heading (an entry joins the group, at its end).
 * - end: below everything (an entry leaves its group).
 */
export type DropTarget<T> = { kind: 'before'; id: T } | { kind: 'beforeGroup'; name: string } | { kind: 'into'; name: string } | { kind: 'end' }

export interface Arranged<T> { order: T[]; groups: Map<T, string> }

/**
 * The new order and groups after a drop. Pure, so every case is tested. `entries` is the list as shown (groups as unbroken runs).
 * Returns null when the drop changes nothing (dropping a group inside itself, or an entry onto its own place). Groups are never
 * split by a group drop, and nothing is deleted: leaving a group only clears the entry's group name.
 */
export function planDrop<T>(entries: readonly { id: T; group: string }[], dragged: Dragged<T>, target: DropTarget<T>): Arranged<T> | null {
  const groups = new Map(entries.map((e) => [e.id, cleanGroup(e.group)]))
  const ids = entries.map((e) => e.id)
  const firstOf = (name: string, list: T[]) => list.findIndex((id) => groups.get(id) === name)
  const lastOf = (name: string, list: T[]) => { let at = -1; list.forEach((id, i) => { if (groups.get(id) === name) at = i }); return at }

  if (dragged.kind === 'item') {
    const id = dragged.id
    if (!groups.has(id)) return null
    if (target.kind === 'before' && target.id === id) return null
    const rest = ids.filter((x) => x !== id)
    let at: number
    let group: string
    switch (target.kind) {
      case 'before': at = rest.indexOf(target.id); group = groups.get(target.id) ?? ''; if (at < 0) return null; break
      case 'beforeGroup': at = firstOf(target.name, rest); group = ''; if (at < 0) return null; break
      case 'into': { const last = lastOf(target.name, rest); group = target.name; at = last < 0 ? rest.length : last + 1; break }
      case 'end': at = rest.length; group = ''; break
    }
    rest.splice(at, 0, id)
    const next = new Map(groups).set(id, cleanGroup(group))
    if (rest.every((x, i) => x === ids[i]) && next.get(id) === groups.get(id)) return null
    return { order: rest, groups: next }
  }

  const name = cleanGroup(dragged.name)
  const block = ids.filter((id) => groups.get(id) === name)
  if (!name || block.length === 0) return null
  const rest = ids.filter((id) => groups.get(id) !== name)
  let at: number
  switch (target.kind) {
    case 'before': {
      if (groups.get(target.id) === name) return null // inside itself
      const g = groups.get(target.id) ?? ''
      at = g ? firstOf(g, rest) : rest.indexOf(target.id) // never split another group: go above it
      break
    }
    case 'beforeGroup': if (target.name === name) return null; at = firstOf(target.name, rest); break
    case 'into': if (target.name === name) return null; at = lastOf(target.name, rest) + 1; break // a group dropped on a group goes after it
    case 'end': at = rest.length; break
  }
  if (at < 0) return null
  rest.splice(at, 0, ...block)
  if (rest.every((x, i) => x === ids[i])) return null
  return { order: rest, groups }
}

/** Ids whose group changed between two arrangements (what has to be saved besides the order). */
export function changedGroups<T>(before: readonly { id: T; group: string }[], after: Arranged<T>): Map<string, T[]> {
  const out = new Map<string, T[]>()
  for (const e of before) {
    const g = after.groups.get(e.id) ?? ''
    if (g !== cleanGroup(e.group)) (out.get(g) ?? out.set(g, []).get(g)!).push(e.id)
  }
  return out
}

// ---------- A per-service order of an item's slides ----------

/** A valid order: each position 0..count-1 exactly once. */
export const isSlideOrder = (order: unknown, count: number): order is number[] =>
  Array.isArray(order) && order.length === count && count > 0 && order.every((n) => Number.isInteger(n) && n >= 0 && n < count) && new Set(order).size === count

/**
 * Slides in the service's own order. The order is kept by position, because a song's or presentation's slides get new ids whenever
 * it is saved; if the number of slides has changed since (slides added or removed), the order no longer fits and is ignored.
 */
export function applySlideOrder<T>(slides: T[], order: unknown): T[] {
  return isSlideOrder(order, slides.length) ? order.map((i) => slides[i]) : slides
}

/** The warning for a service item whose song, presentation or file is in Deleted: it names what it is and where to restore it. */
export function trashNote(type: 'song' | 'presentation' | 'media' | 'slide' | 'bible'): string {
  const where = type === 'song' ? 'This song is in Deleted songs (Songs → Deleted)'
    : type === 'presentation' ? 'This presentation is in Deleted presentations (Presentations → Deleted)'
    : type === 'media' ? 'This file is in the media library’s Deleted list (Media library → Deleted)'
    : 'This item has been deleted'
  return `${where}. It still plays, but restore it to keep it.`
}
