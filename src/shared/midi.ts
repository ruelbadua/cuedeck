/**
 * MIDI control: a pad controller, a keyboard, a lighting desk or a DAW sends a note, a control change or a program change,
 * and CueDeck runs a macro or a live command. Pure functions only, so they can be unit tested.
 */

export type MidiKind = 'note' | 'cc' | 'program'

/** What a trigger does. Only a fixed list of safe commands; nothing that edits or deletes. */
export type MidiAction =
  | { type: 'macro'; macroId: string }
  | { type: 'next' } | { type: 'previous' } | { type: 'goLive' }
  | { type: 'nextItem' } | { type: 'prevItem' }
  | { type: 'black' } | { type: 'clearText' } | { type: 'clearAll' }

export const MIDI_COMMANDS: { type: Exclude<MidiAction['type'], 'macro'>; label: string }[] = [
  { type: 'next', label: 'Next slide' }, { type: 'previous', label: 'Previous slide' }, { type: 'goLive', label: 'Go Live with the selected slide' },
  { type: 'nextItem', label: 'Next service item' }, { type: 'prevItem', label: 'Previous service item' },
  { type: 'black', label: 'Black screen (toggle)' }, { type: 'clearText', label: 'Clear text' }, { type: 'clearAll', label: 'Clear everything' }
]

export interface MidiTrigger {
  id: string
  input: string // the device name; '' = any device
  kind: MidiKind
  channel: number // 1..16, or 0 = any channel
  number: number // note, controller or program number, 0..127
  action: MidiAction
}

export interface MidiSettings { enabled: boolean; triggers: MidiTrigger[] }
export const DEFAULT_MIDI: MidiSettings = { enabled: false, triggers: [] }

/** One message worth acting on: a key or pad pressed, a controller pushed past half way, or a program chosen. */
export interface MidiPress { kind: MidiKind; channel: number; number: number; value: number }

/**
 * Reads raw MIDI bytes. Note on (velocity > 0), control change and program change are returned; everything else
 * (note off, clock, sysex, aftertouch…) is null. A control change is returned with its value so the caller can find the rising edge.
 */
export function parseMidi(data: ArrayLike<number>): MidiPress | null {
  if (!data || data.length < 2) return null
  const status = data[0]
  if (status < 0x80 || status >= 0xf0) return null // running status or system messages
  const type = status & 0xf0
  const channel = (status & 0x0f) + 1
  const a = data[1] & 0x7f
  const b = data.length > 2 ? data[2] & 0x7f : 0
  if (type === 0x90 && b > 0) return { kind: 'note', channel, number: a, value: b }
  if (type === 0xb0 && data.length > 2) return { kind: 'cc', channel, number: a, value: b }
  if (type === 0xc0) return { kind: 'program', channel, number: a, value: 127 }
  return null
}

/**
 * Turns a stream of messages into presses. A controller "presses" when it crosses from below 64 to 64 or more,
 * so a fader moved slowly or a button that sends 127 then 0 fires once, not on every step.
 */
export class MidiEdge {
  private high = new Map<string, boolean>()
  press(input: string, m: MidiPress): boolean {
    if (m.kind !== 'cc') return true
    const key = `${input}|${m.channel}|${m.number}`
    const on = m.value >= 64
    const was = this.high.get(key) ?? false
    this.high.set(key, on)
    return on && !was
  }
}

export const matchesTrigger = (t: MidiTrigger, input: string, m: MidiPress): boolean =>
  t.kind === m.kind && t.number === m.number && (t.channel === 0 || t.channel === m.channel) && (t.input === '' || t.input === input)

/** Triggers that fire for this message, in list order. */
export const triggersFor = (list: MidiTrigger[], input: string, m: MidiPress): MidiTrigger[] => list.filter((t) => matchesTrigger(t, input, m))

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
/** "Note C3 (60) · ch 1", "CC 20 · any ch", "Program 5 · ch 10". Middle C is C3, as most DAWs and controllers show it. */
export function describeTrigger(t: Pick<MidiTrigger, 'kind' | 'number' | 'channel' | 'input'>): string {
  const what = t.kind === 'note' ? `Note ${NOTE_NAMES[t.number % 12]}${Math.floor(t.number / 12) - 2} (${t.number})` : t.kind === 'cc' ? `CC ${t.number}` : `Program ${t.number + 1}`
  return `${what} · ${t.channel === 0 ? 'any channel' : `ch ${t.channel}`}${t.input ? ` · ${t.input}` : ''}`
}

const int = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi
const COMMANDS = new Set(MIDI_COMMANDS.map((c) => c.type))
function isAction(x: unknown): x is MidiAction {
  if (typeof x !== 'object' || x === null) return false
  const a = x as Record<string, unknown>
  if (a.type === 'macro') return typeof a.macroId === 'string' && a.macroId.length > 0 && a.macroId.length <= 64
  return COMMANDS.has(a.type as never) && Object.keys(a).length === 1
}
export function isMidiTrigger(x: unknown): x is MidiTrigger {
  if (typeof x !== 'object' || x === null) return false
  const t = x as Record<string, unknown>
  return typeof t.id === 'string' && t.id.length > 0 && t.id.length <= 64 && typeof t.input === 'string' && t.input.length <= 120 &&
    (t.kind === 'note' || t.kind === 'cc' || t.kind === 'program') && int(t.channel, 0, 16) && int(t.number, 0, 127) && isAction(t.action)
}
export function isMidiSettings(x: unknown): x is MidiSettings {
  if (typeof x !== 'object' || x === null) return false
  const m = x as Record<string, unknown>
  return typeof m.enabled === 'boolean' && Array.isArray(m.triggers) && m.triggers.length <= 128 && m.triggers.every(isMidiTrigger) &&
    new Set((m.triggers as MidiTrigger[]).map((t) => t.id)).size === m.triggers.length
}
