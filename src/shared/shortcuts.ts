export type ActionId =
  | 'next' | 'previous' | 'returnToFlow' | 'goLive' | 'goLiveCut' | 'nextItem' | 'prevItem' | 'first' | 'last'
  | 'hideOverlays' | 'black' | 'clearText' | 'clearBackground' | 'clearAll' | 'freeze' | 'testPattern'
  | 'search' | 'save' | 'undo' | 'redo'

export interface ActionDef {
  id: ActionId
  label: string
  group: 'Live' | 'Navigation' | 'App'
  defaults: string[]
  dangerous?: boolean // needs Ctrl or Alt so it cannot be hit by accident
  whileTyping?: boolean // may fire while a text box has focus (Ctrl combos only)
}

export const ACTIONS: ActionDef[] = [
  { id: 'next', label: 'Next slide', group: 'Navigation', defaults: ['Space', 'ArrowRight'] },
  { id: 'previous', label: 'Previous slide', group: 'Navigation', defaults: ['ArrowLeft'] },
  { id: 'nextItem', label: 'Next service item', group: 'Navigation', defaults: ['PageDown'] },
  { id: 'prevItem', label: 'Previous service item', group: 'Navigation', defaults: ['PageUp'] },
  { id: 'returnToFlow', label: 'Back to the service (after a Bible verse or other detour)', group: 'Navigation', defaults: ['R'] },
  { id: 'first', label: 'First slide', group: 'Navigation', defaults: ['Home'] },
  { id: 'last', label: 'Last slide', group: 'Navigation', defaults: ['End'] },
  { id: 'goLive', label: 'Go Live with the selected slide', group: 'Live', defaults: ['Enter'] },
  { id: 'goLiveCut', label: 'Go Live instantly (no transition)', group: 'Live', defaults: ['Shift+Enter'] },
  { id: 'black', label: 'Black screen on / off', group: 'Live', defaults: ['B'] },
  { id: 'clearText', label: 'Clear text', group: 'Live', defaults: ['C'] },
  { id: 'clearBackground', label: 'Clear background', group: 'Live', defaults: [] },
  { id: 'clearAll', label: 'Clear everything', group: 'Live', defaults: [], dangerous: true },
  { id: 'hideOverlays', label: 'Hide all messages and props', group: 'Live', defaults: [] },
  { id: 'freeze', label: 'Freeze / unfreeze output', group: 'Live', defaults: ['F'] },
  { id: 'testPattern', label: 'Test pattern on / off', group: 'Live', defaults: [], dangerous: true },
  { id: 'search', label: 'Search songs', group: 'App', defaults: ['Ctrl+F'], whileTyping: true },
  { id: 'save', label: 'Save now', group: 'App', defaults: ['Ctrl+S'], whileTyping: true },
  { id: 'undo', label: 'Undo song edit', group: 'App', defaults: ['Ctrl+Z'] },
  { id: 'redo', label: 'Redo song edit', group: 'App', defaults: ['Ctrl+Shift+Z', 'Ctrl+Y'] }
]

export const ACTION_BY_ID = Object.fromEntries(ACTIONS.map((a) => [a.id, a])) as Record<ActionId, ActionDef>

/** Keys the app keeps for itself (dialogs and full-screen exit, focus movement, developer tools, reload). */
export const RESERVED_KEYS = new Set(['Escape', 'Tab', 'F5', 'F11', 'F12'])

const NAMED = new Set(['Space', 'Enter', 'Backspace', 'Delete', 'Insert', 'Home', 'End', 'PageUp', 'PageDown', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Escape', 'Tab'])
const isFn = (k: string) => /^F([1-9]|1[0-2])$/.test(k)
const isBaseKey = (k: string) => NAMED.has(k) || isFn(k) || /^[A-Z0-9]$/.test(k)

export interface Combo { ctrl: boolean; alt: boolean; shift: boolean; key: string }

export function parseCombo(s: string): Combo | null {
  const parts = s.split('+')
  const key = parts.pop() as string
  if (!isBaseKey(key)) return null
  const mods = new Set(parts)
  if (mods.size !== parts.length) return null
  for (const m of mods) if (m !== 'Ctrl' && m !== 'Alt' && m !== 'Shift') return null
  return { ctrl: mods.has('Ctrl'), alt: mods.has('Alt'), shift: mods.has('Shift'), key }
}

export const comboToString = (c: Combo): string =>
  [c.ctrl ? 'Ctrl' : '', c.alt ? 'Alt' : '', c.shift ? 'Shift' : '', c.key].filter(Boolean).join('+')

/** Canonical form ("Ctrl+Shift+Z"), or null if the text is not a valid combination. */
export function normalizeCombo(s: string): string | null {
  const c = parseCombo(s)
  return c ? comboToString(c) : null
}

export interface KeyEventLike { key: string; ctrlKey: boolean; metaKey?: boolean; altKey: boolean; shiftKey: boolean }

/** Turns a keyboard event into a canonical combination, or null for modifier-only and unsupported keys. */
export function eventToCombo(e: KeyEventLike): string | null {
  if (['Control', 'Shift', 'Alt', 'Meta', 'AltGraph', 'CapsLock'].includes(e.key)) return null
  const key = e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key
  if (!isBaseKey(key)) return null
  return comboToString({ ctrl: e.ctrlKey || !!e.metaKey, alt: e.altKey, shift: e.shiftKey, key })
}

export type Bindings = Record<ActionId, string[]>

export function resolveBindings(overrides: Record<string, string[]>): Bindings {
  const out = {} as Bindings
  for (const a of ACTIONS) out[a.id] = overrides[a.id] ? [...overrides[a.id]] : [...a.defaults]
  return out
}

export function buildLookup(b: Bindings): Map<string, ActionId> {
  const m = new Map<string, ActionId>()
  for (const a of ACTIONS) for (const k of b[a.id]) if (!m.has(k)) m.set(k, a.id)
  return m
}

export function findConflicts(b: Bindings): { combo: string; actions: ActionId[] }[] {
  const seen = new Map<string, ActionId[]>()
  for (const a of ACTIONS) for (const k of b[a.id]) seen.set(k, [...(seen.get(k) ?? []), a.id])
  return [...seen.entries()].filter(([, v]) => v.length > 1).map(([combo, actions]) => ({ combo, actions }))
}

export type ShortcutCheck = { ok: true; value: Record<string, string[]> } | { ok: false; error: string }

/** Validates user key bindings: known actions, valid keys, no reserved keys, no conflicts, safe keys for dangerous actions. */
export function validateShortcutOverrides(x: unknown): ShortcutCheck {
  const bad = (error: string): ShortcutCheck => ({ ok: false, error })
  if (typeof x !== 'object' || x === null || Array.isArray(x)) return bad('Invalid shortcut settings.')
  const out: Record<string, string[]> = {}
  for (const [id, v] of Object.entries(x as Record<string, unknown>)) {
    const def = ACTIONS.find((a) => a.id === id)
    if (!def) return bad(`Unknown action: ${id}`)
    if (!Array.isArray(v) || v.length > 4 || !v.every((k) => typeof k === 'string')) return bad(`Invalid keys for “${def.label}”.`)
    const keys: string[] = []
    for (const raw of v as string[]) {
      const c = parseCombo(raw)
      if (!c || comboToString(c) !== raw) return bad(`“${raw}” is not a valid key combination.`)
      if (RESERVED_KEYS.has(c.key)) return bad(`${c.key} is reserved by the app and cannot be assigned.`)
      if (def.dangerous && !c.ctrl && !c.alt) return bad(`“${def.label}” can disrupt the service, so its key must include Ctrl or Alt.`)
      if (keys.includes(raw)) return bad(`“${raw}” is listed twice for “${def.label}”.`)
      keys.push(raw)
    }
    out[id] = keys
  }
  const conflicts = findConflicts(resolveBindings(out))
  if (conflicts.length) {
    const c = conflicts[0]
    return bad(`${c.combo} is already used by “${ACTION_BY_ID[c.actions[0]].label}” and “${ACTION_BY_ID[c.actions[1]].label}”.`)
  }
  return { ok: true, value: out }
}
