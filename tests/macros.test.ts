import { describe, expect, it } from 'vitest'
import { cueKey, describeAction, isMacro, lookEffects, planMacro, validCues, validLooks, validMacros, type Look, type Macro, type PlanContext } from '../src/shared/macros'
import type { MessageDef, PropDef } from '../src/shared/types'

const msg: MessageDef = { id: 'm1', text: 'Welcome', position: 'bottom', style: 'banner' } as unknown as MessageDef
const props = [{ id: 'p1', name: 'Logo' }, { id: 'p2', name: 'Bug' }] as unknown as PropDef[]
const look: Look = { id: 'l1', name: 'Sermon', props: ['p1'], hideMessages: true, stageLayoutId: 'sermon', transition: 'fade', transitionMs: 600 }
const ctx: PlanContext = {
  looks: [look], messages: [msg], props, timerIds: new Set(['t1']), stageLayoutIds: new Set(['sermon', 'default']), audioPlaylistIds: new Set(['a1'])
}
const macro = (actions: Macro['actions']): Macro => ({ id: 'x', name: 'X', color: '#336699', actions })

describe('macro validation', () => {
  it('accepts a well-formed macro and rejects bad shapes', () => {
    expect(isMacro(macro([{ type: 'black', state: 'on' }, { type: 'delay', ms: 500 }]))).toBe(true)
    expect(isMacro({ ...macro([]), color: 'red' })).toBe(false)
    expect(isMacro({ ...macro([]), name: '   ' })).toBe(false)
    expect(isMacro(macro([{ type: 'black', state: 'maybe' } as never]))).toBe(false)
    expect(isMacro(macro([{ type: 'audio', op: 'playPlaylist' }]))).toBe(false) // needs a playlist
    expect(isMacro(macro([{ type: 'audio', op: 'stop', playlistId: 'a' }]))).toBe(false)
    expect(isMacro(macro([{ type: 'delay', ms: 61000 }]))).toBe(false)
    expect(isMacro(macro(Array.from({ length: 31 }, () => ({ type: 'hideOverlays' } as const))))).toBe(false)
  })
  it('total waiting time is capped', () => {
    expect(isMacro(macro([{ type: 'delay', ms: 60000 }, { type: 'delay', ms: 60000 }, { type: 'delay', ms: 1 }]))).toBe(false)
  })
  it('lists need unique ids; looks and cues validate', () => {
    expect(validMacros([macro([]), macro([])])).toBe(false)
    expect(validLooks([look])).toBe(true)
    expect(validLooks([{ ...look, transition: 'spin' }])).toBe(false)
    expect(validLooks([{ ...look, transitionMs: 99999 }])).toBe(false)
    expect(validCues({ 's1': 'x' })).toBe(true)
    expect(validCues({ 's1': '' })).toBe(false)
    expect(validCues([])).toBe(false)
  })
  it('cue keys ignore the playlist item prefix', () => {
    expect(cueKey('12:abc-slide')).toBe('abc-slide')
    expect(cueKey('abc-slide')).toBe('abc-slide')
    expect(cueKey('3:bible:John:3:16')).toBe('bible:John:3:16')
  })
})

describe('macro planning', () => {
  it('delays push later steps back; steps before a delay run at 0', () => {
    const plan = planMacro(macro([{ type: 'black', state: 'on' }, { type: 'delay', ms: 2000 }, { type: 'black', state: 'off' }, { type: 'delay', ms: 500 }, { type: 'clear', what: 'all' }]), ctx)
    expect(plan.steps.map((s) => s.atMs)).toEqual([0, 2000, 2500])
    expect(plan.totalMs).toBe(2500)
  })
  it('a look sets every prop explicitly, hides messages and applies stage + transition', () => {
    const effects = lookEffects(look, props)
    expect(effects.slice(0, 2)).toEqual([
      { kind: 'overlay', command: { type: 'showProp', id: 'p1' } },
      { kind: 'overlay', command: { type: 'hideProp', id: 'p2' } }
    ])
    expect(effects).toContainEqual({ kind: 'overlay', command: { type: 'hideAllMessages' } })
    expect(effects).toContainEqual({ kind: 'setting', key: 'stageLayoutId', value: 'sermon' })
    expect(effects).toContainEqual({ kind: 'setting', key: 'transitionType', value: 'fade' })
    expect(effects).toContainEqual({ kind: 'setting', key: 'transitionMs', value: 600 })
  })
  it('a look that leaves things alone adds no settings', () => {
    const e = lookEffects({ ...look, stageLayoutId: null, transition: null, transitionMs: null, hideMessages: false }, props)
    expect(e.every((x) => x.kind === 'overlay')).toBe(true)
    expect(e).toHaveLength(2)
  })
  it('resolves messages to their full definition and timers to commands', () => {
    const plan = planMacro(macro([{ type: 'message', op: 'show', messageId: 'm1' }, { type: 'timer', op: 'start', timerId: 't1' }, { type: 'prop', op: 'toggle', propId: 'p2' }]), ctx)
    expect(plan.steps.map((s) => s.effect)).toEqual([
      { kind: 'overlay', command: { type: 'showMessage', message: msg } },
      { kind: 'overlay', command: { type: 'timerStart', id: 't1' } },
      { kind: 'overlay', command: { type: 'toggleProp', id: 'p2' } }
    ])
    expect(plan.warnings).toEqual([])
  })
  it('skips and reports anything that was deleted, but still runs the rest', () => {
    const plan = planMacro(macro([
      { type: 'timer', op: 'start', timerId: 'gone' }, { type: 'message', op: 'hide', messageId: 'gone' }, { type: 'prop', op: 'show', propId: 'gone' },
      { type: 'look', lookId: 'gone' }, { type: 'stage', layoutId: 'gone' }, { type: 'audio', op: 'playPlaylist', playlistId: 'gone' }, { type: 'black', state: 'on' }
    ]), ctx)
    expect(plan.steps).toHaveLength(1)
    expect(plan.warnings).toHaveLength(6)
    expect(plan.warnings[0]).toMatch(/timer/i)
  })
  it('audio, stream and transition actions plan correctly', () => {
    const plan = planMacro(macro([{ type: 'audio', op: 'playPlaylist', playlistId: 'a1' }, { type: 'audio', op: 'fadeOut' }, { type: 'stream', op: 'start' }, { type: 'record', op: 'stop' }, { type: 'transition', transition: 'push', ms: 300 }, { type: 'transition', transition: 'cut', ms: null }]), ctx)
    expect(plan.steps.map((s) => s.effect)).toEqual([
      { kind: 'audio', op: 'playPlaylist', playlistId: 'a1' }, { kind: 'audio', op: 'fadeOut' }, { kind: 'stream', op: 'start' }, { kind: 'record', op: 'stop' },
      { kind: 'setting', key: 'transitionType', value: 'push' }, { kind: 'setting', key: 'transitionMs', value: 300 },
      { kind: 'setting', key: 'transitionType', value: 'cut' }
    ])
  })
  it('describes actions for the editor', () => {
    expect(describeAction({ type: 'delay', ms: 1500 })).toBe('Wait 1.5 s')
    expect(describeAction({ type: 'timer', op: 'start', timerId: 't1' }, { timers: { t1: 'Countdown' } })).toBe('Start timer “Countdown”')
    expect(describeAction({ type: 'look', lookId: 'zz' })).toMatch(/missing item/)
    expect(describeAction({ type: 'black', state: 'toggle' })).toBe('Toggle black')
  })
})

describe('camera macro steps', () => {
  it('validate, plan and describe', () => {
    expect(isMacro(macro([{ type: 'camera', target: 'stream', layout: 'pip' }]))).toBe(true)
    expect(isMacro(macro([{ type: 'camera', target: 'wall', layout: 'pip' } as never]))).toBe(false)
    expect(isMacro(macro([{ type: 'camera', target: 'both', layout: 'sideways' } as never]))).toBe(false)
    const plan = planMacro(macro([{ type: 'camera', target: 'both', layout: 'full' }]), ctx)
    expect(plan.steps.map((s) => s.effect)).toEqual([{ kind: 'camera', target: 'both', layout: 'full' }])
    expect(describeAction({ type: 'camera', target: 'stream', layout: 'lower' })).toBe('Camera: Words over the camera (stream)')
  })
})
