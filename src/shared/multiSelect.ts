/**
 * Picking several things in a list, the way file windows do it. A plain click picks just that one; Ctrl (⌘ on a Mac) + click adds or
 * takes away one; Shift + click picks everything from the last one clicked to this one; a tick box adds or takes away one.
 * `order` is the list as it is shown, so a Shift range follows what is on screen (after sorting and filtering).
 */
export interface Picks { ids: number[]; anchor: number | null }
export const NO_PICKS: Picks = { ids: [], anchor: null }

export function pickClick(p: Picks, id: number, order: number[], mods: { ctrl?: boolean; shift?: boolean; toggle?: boolean }): Picks {
  if (mods.shift && p.anchor !== null && order.includes(p.anchor) && order.includes(id)) {
    const a = order.indexOf(p.anchor), b = order.indexOf(id)
    const range = order.slice(Math.min(a, b), Math.max(a, b) + 1)
    const base = mods.ctrl ? p.ids : []
    return { ids: [...new Set([...base, ...range])], anchor: p.anchor }
  }
  if (mods.ctrl || mods.toggle) return { ids: p.ids.includes(id) ? p.ids.filter((x) => x !== id) : [...p.ids, id], anchor: id }
  return { ids: [id], anchor: id }
}

/** Keeps only what is still in the list (after a filter, a search or a delete). */
export const keepShown = (p: Picks, order: number[]): Picks => {
  const ids = p.ids.filter((x) => order.includes(x))
  return ids.length === p.ids.length && (p.anchor === null || order.includes(p.anchor)) ? p : { ids, anchor: p.anchor !== null && order.includes(p.anchor) ? p.anchor : null }
}

/** Select all: everything shown, or nothing when everything shown is already picked. */
export const pickAll = (p: Picks, order: number[]): Picks => (order.length > 0 && order.every((x) => p.ids.includes(x)) ? NO_PICKS : { ids: [...order], anchor: p.anchor })
