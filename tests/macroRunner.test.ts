import { describe, expect, it } from 'vitest'
import { MacroRunner, type MacroDeps } from '../src/main/macroRunner'
import { initialLive, reduceLive } from '../src/shared/liveReducer'
import { DEFAULT_SETTINGS } from '../src/shared/validate'
import type { LiveCommand, LiveState, OverlayCommand, Settings } from '../src/shared/types'
import type { Macro } from '../src/shared/macros'

function harness(over: Partial<Settings> = {}) {
  const settings = { ...DEFAULT_SETTINGS, ...over }
  let live: LiveState = initialLive
  const calls: string[] = []
  const timers: { fn: () => void; ms: number; id: number; done: boolean }[] = []
  const d: MacroDeps = {
    settings: { get: (k) => settings[k] },
    setSetting: (k, v) => calls.push(`set ${k}=${v}`),
    live: { get: () => live, dispatch: (c: LiveCommand) => { live = reduceLive(live, c); calls.push(`live ${c.type}`) } },
    overlay: { dispatch: (c: OverlayCommand) => { calls.push(`overlay ${c.type}${'id' in c ? ' ' + c.id : ''}`) } },
    audio: (op, id) => calls.push(`audio ${op}${id ? ' ' + id : ''}`),
    stream: (op) => { calls.push(`stream ${op}`) },
    record: (op) => { calls.push(`record ${op}`) },
    setCameraLayout: (t, l) => { calls.push(`camera ${t} ${l}`) },
    schedule: (fn, ms) => { const t = { fn, ms, id: timers.length, done: false }; timers.push(t); return t.id as never },
    cancel: (id) => { timers[id as unknown as number].done = true },
    onError: (m) => calls.push(`error ${m}`)
  }
  const fire = () => timers.filter((t) => !t.done).forEach((t) => { t.done = true; t.fn() })
  return { runner: new MacroRunner(d), calls, fire, timers, get live() { return live } }
}
const macro = (id: string, actions: Macro['actions']): Macro => ({ id, name: id, color: '#336699', actions })

describe('macro runner', () => {
  it('runs immediate steps at once and later steps when their time comes', () => {
    const h = harness({ macros: [macro('go', [{ type: 'black', state: 'on' }, { type: 'delay', ms: 3000 }, { type: 'black', state: 'off' }])] })
    const r = h.runner.run('go')
    expect(r).toMatchObject({ steps: 2, totalMs: 3000, warnings: [] })
    expect(h.calls).toEqual(['live black'])
    expect(h.live.black).toBe(true)
    expect(h.timers[0].ms).toBe(3000)
    h.fire()
    expect(h.live.black).toBe(false)
  })
  it('on/off are idempotent: asking for black when already black does nothing', () => {
    const h = harness({ macros: [macro('b', [{ type: 'black', state: 'on' }])] })
    h.runner.run('b'); h.runner.run('b')
    expect(h.calls).toEqual(['live black'])
  })
  it('toggle always toggles; freeze follows the same rule', () => {
    const h = harness({ macros: [macro('t', [{ type: 'black', state: 'toggle' }, { type: 'freeze', state: 'off' }, { type: 'freeze', state: 'on' }])] })
    h.runner.run('t')
    expect(h.calls).toEqual(['live black', 'live freeze'])
  })
  it('routes overlay, setting, audio and stream steps to the right places', () => {
    const h = harness({
      macros: [macro('all', [{ type: 'timer', op: 'start', timerId: 't1' }, { type: 'transition', transition: 'push', ms: 300 }, { type: 'audio', op: 'fadeOut' }, { type: 'stream', op: 'start' }, { type: 'record', op: 'start' }, { type: 'clear', what: 'text' }])],
      timers: [{ id: 't1', name: 'T', kind: 'countdown', durationSec: 60, toTime: '', overrun: 'stop' }]
    })
    h.runner.run('all')
    expect(h.calls).toEqual(['overlay timerStart t1', 'set transitionType=push', 'set transitionMs=300', 'audio fadeOut', 'stream start', 'record start', 'live clearText'])
  })
  it('an unknown macro is an error; a deleted item inside one is a warning and the rest still runs', () => {
    const h = harness({ macros: [macro('m', [{ type: 'timer', op: 'start', timerId: 'gone' }, { type: 'clear', what: 'all' }])] })
    expect(() => h.runner.run('nope')).toThrow(/no longer exists/)
    const r = h.runner.run('m')
    expect(r.warnings).toHaveLength(1)
    expect(h.calls).toEqual(['live clearAll'])
  })
  it('camera steps change the layout for the chosen target', () => {
    const h = harness({ macros: [macro('cam', [{ type: 'camera', target: 'stream', layout: 'pip' }, { type: 'camera', target: 'both', layout: 'off' }])] })
    h.runner.run('cam')
    expect(h.calls).toEqual(['camera stream pip', 'camera both off'])
  })
  it('built-in stage layouts can be selected', () => {
    const h = harness({ macros: [macro('s', [{ type: 'stage', layoutId: 'builtin:lyrics-next' }])] })
    h.runner.run('s')
    expect(h.calls).toEqual(['set stageLayoutId=builtin:lyrics-next'])
  })
  it('a step that throws is reported and does not stop the others', () => {
    const h = harness({ macros: [macro('x', [{ type: 'audio', op: 'stop' }, { type: 'clear', what: 'all' }])] })
    ;(h.runner as unknown as { d: MacroDeps }).d.audio = () => { throw new Error('boom') }
    h.runner.run('x')
    expect(h.calls).toEqual(['error A macro step (audio) failed', 'live clearAll'])
  })
  it('cancelAll stops pending steps', () => {
    const h = harness({ macros: [macro('c', [{ type: 'delay', ms: 5000 }, { type: 'black', state: 'on' }])] })
    h.runner.run('c')
    expect(h.runner.pending).toBe(1)
    h.runner.cancelAll()
    h.fire()
    expect(h.runner.pending).toBe(0)
    expect(h.live.black).toBe(false)
  })
})
