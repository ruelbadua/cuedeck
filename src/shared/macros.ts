import { isTransitionType } from './animation'
import { isCameraLayout, isCameraSourceId, isCameraTarget, layoutLabel, type CameraLayout, type CameraTarget } from './camera'
import type { MessageDef, OverlayCommand, PropDef, TransitionType } from './types'

export type Toggle = 'on' | 'off' | 'toggle'
export type AudioOp = 'resume' | 'pause' | 'stop' | 'fadeOut' | 'next' | 'previous' | 'playPlaylist'

export type MacroAction =
  | { type: 'black' | 'freeze'; state: Toggle }
  | { type: 'clear'; what: 'text' | 'background' | 'all' }
  | { type: 'timer'; op: 'start' | 'pause' | 'reset'; timerId: string }
  | { type: 'message'; op: 'show' | 'hide'; messageId: string }
  | { type: 'prop'; op: 'show' | 'hide' | 'toggle'; propId: string }
  | { type: 'hideOverlays' }
  | { type: 'look'; lookId: string }
  | { type: 'audio'; op: AudioOp; playlistId?: string }
  | { type: 'stream'; op: 'start' | 'stop' }
  | { type: 'record'; op: 'start' | 'stop' }
  | { type: 'camera'; target: CameraTarget; layout: CameraLayout }
  | { type: 'cameraSource'; sourceId: string }
  | { type: 'cameraPosition'; slot: number }
  | { type: 'stage'; layoutId: string }
  | { type: 'transition'; transition: TransitionType; ms: number | null }
  | { type: 'delay'; ms: number }

export interface Macro { id: string; name: string; color: string; actions: MacroAction[] }

/** A saved arrangement of the screen: which props show, the stage layout and the transition. */
export interface Look {
  id: string
  name: string
  props: string[] // ids of the props that should be showing (all other props are hidden)
  hideMessages: boolean
  stageLayoutId: string | null // null = leave the stage layout alone
  transition: TransitionType | null // null = leave the transition alone
  transitionMs: number | null
}

/** slide key -> macro id. The macro runs whenever that slide goes live. */
export type SlideCues = Record<string, string>

export const MAX_MACROS = 60
export const MAX_ACTIONS = 30
export const MAX_LOOKS = 40
export const MAX_CUES = 500
export const MAX_DELAY_MS = 60_000
export const MAX_TOTAL_DELAY_MS = 120_000

const HEX = /^#[0-9a-fA-F]{6}$/
const str = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max
const oneOf = <T extends string>(v: unknown, list: readonly T[]): v is T => typeof v === 'string' && (list as readonly string[]).includes(v)

export function isMacroAction(x: unknown): x is MacroAction {
  if (typeof x !== 'object' || x === null) return false
  const a = x as Record<string, unknown>
  switch (a.type) {
    case 'black': case 'freeze': return oneOf(a.state, ['on', 'off', 'toggle'] as const)
    case 'clear': return oneOf(a.what, ['text', 'background', 'all'] as const)
    case 'timer': return oneOf(a.op, ['start', 'pause', 'reset'] as const) && str(a.timerId, 64)
    case 'message': return oneOf(a.op, ['show', 'hide'] as const) && str(a.messageId, 64)
    case 'prop': return oneOf(a.op, ['show', 'hide', 'toggle'] as const) && str(a.propId, 64)
    case 'hideOverlays': return true
    case 'look': return str(a.lookId, 64)
    case 'audio':
      return oneOf(a.op, ['resume', 'pause', 'stop', 'fadeOut', 'next', 'previous', 'playPlaylist'] as const) &&
        (a.op === 'playPlaylist' ? str(a.playlistId, 64) : a.playlistId === undefined)
    case 'stream': case 'record': return oneOf(a.op, ['start', 'stop'] as const)
    case 'camera': return isCameraTarget(a.target) && isCameraLayout(a.layout)
    case 'cameraSource': return isCameraSourceId(a.sourceId)
    case 'cameraPosition': return typeof a.slot === 'number' && Number.isInteger(a.slot) && a.slot >= 0 && a.slot <= 127
    case 'stage': return str(a.layoutId, 80)
    case 'transition': return isTransitionType(a.transition) && (a.ms === null || (typeof a.ms === 'number' && Number.isInteger(a.ms) && a.ms >= 0 && a.ms <= 5000))
    case 'delay': return typeof a.ms === 'number' && Number.isInteger(a.ms) && a.ms >= 0 && a.ms <= MAX_DELAY_MS
    default: return false
  }
}

export function isMacro(x: unknown): x is Macro {
  if (typeof x !== 'object' || x === null) return false
  const m = x as Record<string, unknown>
  return str(m.id, 64) && str(m.name, 60) && (m.name as string).trim() !== '' && typeof m.color === 'string' && HEX.test(m.color) &&
    Array.isArray(m.actions) && m.actions.length <= MAX_ACTIONS && m.actions.every(isMacroAction) &&
    (m.actions as MacroAction[]).reduce((t, a) => t + (a.type === 'delay' ? a.ms : 0), 0) <= MAX_TOTAL_DELAY_MS
}

export function isLook(x: unknown): x is Look {
  if (typeof x !== 'object' || x === null) return false
  const l = x as Record<string, unknown>
  return str(l.id, 64) && str(l.name, 60) && (l.name as string).trim() !== '' &&
    Array.isArray(l.props) && l.props.length <= 60 && l.props.every((p) => str(p, 64)) && typeof l.hideMessages === 'boolean' &&
    (l.stageLayoutId === null || str(l.stageLayoutId, 80)) &&
    (l.transition === null || isTransitionType(l.transition)) &&
    (l.transitionMs === null || (typeof l.transitionMs === 'number' && Number.isInteger(l.transitionMs) && l.transitionMs >= 0 && l.transitionMs <= 5000))
}

const uniqueIds = (list: { id: string }[]): boolean => new Set(list.map((x) => x.id)).size === list.length
export const validMacros = (v: unknown): v is Macro[] => Array.isArray(v) && v.length <= MAX_MACROS && v.every(isMacro) && uniqueIds(v as Macro[])
export const validLooks = (v: unknown): v is Look[] => Array.isArray(v) && v.length <= MAX_LOOKS && v.every(isLook) && uniqueIds(v as Look[])
export function validCues(v: unknown): v is SlideCues {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const e = Object.entries(v)
  return e.length <= MAX_CUES && e.every(([k, id]) => str(k, 140) && str(id, 64))
}

/**
 * The key a cue is stored under. Playlist slides are `${itemId}:${slideId}`; the same song slide cues the same way
 * whether it is played from the song list or from a service, so the numeric item prefix is dropped.
 */
export function cueKey(slideId: string): string {
  const m = /^\d+:(.+)$/.exec(slideId)
  return m ? m[1] : slideId
}

// ---------- Planning ----------

/** One thing to do to the running app. Every effect is safe to repeat. */
export type Effect =
  | { kind: 'black' | 'freeze'; state: Toggle }
  | { kind: 'clear'; what: 'text' | 'background' | 'all' }
  | { kind: 'overlay'; command: OverlayCommand }
  | { kind: 'setting'; key: 'stageLayoutId' | 'transitionType' | 'transitionMs'; value: string | number }
  | { kind: 'audio'; op: AudioOp; playlistId?: string }
  | { kind: 'stream' | 'record'; op: 'start' | 'stop' }
  | { kind: 'camera'; target: CameraTarget; layout: CameraLayout }
  | { kind: 'cameraSource'; sourceId: string }
  | { kind: 'cameraPosition'; slot: number }
export interface PlannedStep { atMs: number; effect: Effect }

export interface PlanContext {
  looks: readonly Look[]
  messages: readonly MessageDef[]
  props: readonly PropDef[]
  timerIds: ReadonlySet<string>
  stageLayoutIds: ReadonlySet<string>
  audioPlaylistIds: ReadonlySet<string>
  cameraSourceIds?: ReadonlySet<string> // the named cameras; a step for one that was removed is skipped with a warning
  cameraPositions?: ReadonlySet<number> // saved PTZ positions (preset slots)
}
export interface RunResult { warnings: string[]; steps: number; totalMs: number }
export interface Plan { steps: PlannedStep[]; warnings: string[]; totalMs: number }

/** The effects that put the screen into a Look. Props are set explicitly so the result never depends on what was showing. */
export function lookEffects(look: Look, props: readonly PropDef[]): Effect[] {
  const out: Effect[] = props.map((p): Effect => ({ kind: 'overlay', command: { type: look.props.includes(p.id) ? 'showProp' : 'hideProp', id: p.id } }))
  if (look.hideMessages) out.push({ kind: 'overlay', command: { type: 'hideAllMessages' } })
  if (look.stageLayoutId) out.push({ kind: 'setting', key: 'stageLayoutId', value: look.stageLayoutId })
  if (look.transition) out.push({ kind: 'setting', key: 'transitionType', value: look.transition })
  if (look.transitionMs !== null) out.push({ kind: 'setting', key: 'transitionMs', value: look.transitionMs })
  return out
}

/** Turns a macro into timed effects. Things that no longer exist are skipped and reported, never guessed at. */
export function planMacro(macro: Macro, ctx: PlanContext): Plan {
  const steps: PlannedStep[] = []
  const warnings: string[] = []
  let at = 0
  const push = (effect: Effect): void => { steps.push({ atMs: at, effect }) }
  const skip = (what: string): void => { warnings.push(`${what} no longer exists, so that step was skipped.`) }
  for (const a of macro.actions) {
    switch (a.type) {
      case 'delay': at += a.ms; break
      case 'black': case 'freeze': push({ kind: a.type, state: a.state }); break
      case 'clear': push({ kind: 'clear', what: a.what }); break
      case 'timer':
        if (!ctx.timerIds.has(a.timerId)) { skip('A timer'); break }
        push({ kind: 'overlay', command: { type: a.op === 'start' ? 'timerStart' : a.op === 'pause' ? 'timerPause' : 'timerReset', id: a.timerId } })
        break
      case 'message': {
        const def = ctx.messages.find((m) => m.id === a.messageId)
        if (!def) { skip('A message'); break }
        push({ kind: 'overlay', command: a.op === 'show' ? { type: 'showMessage', message: def } : { type: 'hideMessage', id: def.id } })
        break
      }
      case 'prop':
        if (!ctx.props.some((p) => p.id === a.propId)) { skip('A prop'); break }
        push({ kind: 'overlay', command: { type: a.op === 'show' ? 'showProp' : a.op === 'hide' ? 'hideProp' : 'toggleProp', id: a.propId } })
        break
      case 'hideOverlays': push({ kind: 'overlay', command: { type: 'hideAll' } }); break
      case 'look': {
        const look = ctx.looks.find((l) => l.id === a.lookId)
        if (!look) { skip('A look'); break }
        for (const e of lookEffects(look, ctx.props)) push(e)
        break
      }
      case 'audio':
        if (a.op === 'playPlaylist' && !(a.playlistId && ctx.audioPlaylistIds.has(a.playlistId))) { skip('An audio playlist'); break }
        push({ kind: 'audio', op: a.op, ...(a.playlistId ? { playlistId: a.playlistId } : {}) })
        break
      case 'stream': push({ kind: 'stream', op: a.op }); break
      case 'record': push({ kind: 'record', op: a.op }); break
      case 'camera': push({ kind: 'camera', target: a.target, layout: a.layout }); break
      case 'cameraSource':
        if (ctx.cameraSourceIds && !ctx.cameraSourceIds.has(a.sourceId)) { skip('A camera'); break }
        push({ kind: 'cameraSource', sourceId: a.sourceId })
        break
      case 'cameraPosition':
        if (ctx.cameraPositions && !ctx.cameraPositions.has(a.slot)) { skip('A camera position'); break }
        push({ kind: 'cameraPosition', slot: a.slot })
        break
      case 'stage':
        if (!ctx.stageLayoutIds.has(a.layoutId)) { skip('A stage layout'); break }
        push({ kind: 'setting', key: 'stageLayoutId', value: a.layoutId })
        break
      case 'transition':
        push({ kind: 'setting', key: 'transitionType', value: a.transition })
        if (a.ms !== null) push({ kind: 'setting', key: 'transitionMs', value: a.ms })
        break
    }
  }
  return { steps, warnings, totalMs: at }
}

export const describeAction = (a: MacroAction, names: { timers?: Record<string, string>; messages?: Record<string, string>; props?: Record<string, string>; looks?: Record<string, string>; playlists?: Record<string, string>; layouts?: Record<string, string>; cameras?: Record<string, string>; positions?: Record<string, string> } = {}): string => {
  const n = (map: Record<string, string> | undefined, id: string): string => map?.[id] ?? 'missing item'
  switch (a.type) {
    case 'black': return a.state === 'toggle' ? 'Toggle black' : `Black ${a.state}`
    case 'freeze': return a.state === 'toggle' ? 'Toggle freeze' : `Freeze ${a.state}`
    case 'clear': return `Clear ${a.what}`
    case 'timer': return `${a.op[0].toUpperCase()}${a.op.slice(1)} timer “${n(names.timers, a.timerId)}”`
    case 'message': return `${a.op === 'show' ? 'Show' : 'Hide'} message “${n(names.messages, a.messageId)}”`
    case 'prop': return `${a.op[0].toUpperCase()}${a.op.slice(1)} prop “${n(names.props, a.propId)}”`
    case 'hideOverlays': return 'Hide all messages and props'
    case 'look': return `Apply look “${n(names.looks, a.lookId)}”`
    case 'audio': return a.op === 'playPlaylist' ? `Play audio playlist “${n(names.playlists, a.playlistId ?? '')}”` : `Audio: ${a.op}`
    case 'stream': return a.op === 'start' ? 'Start streaming' : 'Stop streaming'
    case 'record': return a.op === 'start' ? 'Start recording' : 'Stop recording'
    case 'camera': return `Camera: ${layoutLabel(a.layout)}${a.target === 'both' ? ' (stream and projector)' : a.target === 'stream' ? ' (stream)' : ' (projector)'}`
    case 'cameraSource': return `Switch to camera “${n(names.cameras, a.sourceId)}”`
    case 'cameraPosition': return `Camera position “${n(names.positions, String(a.slot))}”`
    case 'stage': return `Stage layout “${n(names.layouts, a.layoutId)}”`
    case 'transition': return `Transition: ${a.transition}${a.ms === null ? '' : ` (${a.ms} ms)`}`
    case 'delay': return `Wait ${(a.ms / 1000).toFixed(a.ms % 1000 === 0 ? 0 : 1)} s`
  }
}
