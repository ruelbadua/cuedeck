import { describe, expect, it } from 'vitest'
import { MacroRunner, type MacroDeps } from '../src/main/macroRunner'
import { activeSource, DEFAULT_CAMERA, isCameraSettings, withSource, type CameraSettings } from '../src/shared/camera'
import { describeAction, isMacroAction, planMacro, type PlanContext } from '../src/shared/macros'
import { initialLive } from '../src/shared/liveReducer'
import { DEFAULT_SETTINGS } from '../src/shared/validate'

const cam: CameraSettings = {
  ...DEFAULT_CAMERA, deviceId: 'dev-a', deviceLabel: 'USB A',
  sources: [{ id: 'c1', name: 'Pulpit', deviceId: 'dev-a', deviceLabel: 'USB A', mirror: false }, { id: 'c2', name: 'Wide', deviceId: 'dev-b', deviceLabel: 'Capture B', mirror: true }]
}

describe('named cameras', () => {
  it('switches the device (and mirroring) while keeping the layouts', () => {
    const s = withSource({ ...cam, stream: { ...cam.stream, layout: 'pip' } }, 'c2')
    expect([s.deviceId, s.deviceLabel, s.mirror, s.stream.layout]).toEqual(['dev-b', 'Capture B', true, 'pip'])
    expect(activeSource(s)?.name).toBe('Wide')
    expect(withSource(cam, 'c9')).toBe(cam)
  })
  it('keeps older saved settings valid and checks the list', () => {
    expect(isCameraSettings(DEFAULT_CAMERA)).toBe(true)
    expect(isCameraSettings(cam)).toBe(true)
    expect(isCameraSettings({ ...cam, sources: [cam.sources![0], cam.sources![0]] })).toBe(false)
    expect(isCameraSettings({ ...cam, sources: [{ ...cam.sources![0], name: ' ' }] })).toBe(false)
    expect(isCameraSettings({ ...cam, sources: [1, 2, 3, 4, 5].map((n) => ({ ...cam.sources![0], id: `c${n}` })) })).toBe(false)
  })
  it('a macro step switches camera, and is skipped with a warning when that camera was removed', () => {
    expect(isMacroAction({ type: 'cameraSource', sourceId: 'c2' })).toBe(true)
    expect(isMacroAction({ type: 'cameraSource', sourceId: 'x' })).toBe(false)
    expect(describeAction({ type: 'cameraSource', sourceId: 'c2' }, { cameras: { c2: 'Wide' } })).toBe('Switch to camera “Wide”')
    const ctx: PlanContext = { looks: [], messages: [], props: [], timerIds: new Set(), stageLayoutIds: new Set(), audioPlaylistIds: new Set(), cameraSourceIds: new Set(['c1']) }
    const plan = planMacro({ id: 'm', name: 'm', color: '#336699', actions: [{ type: 'cameraSource', sourceId: 'c1' }, { type: 'cameraSource', sourceId: 'c2' }] }, ctx)
    expect(plan.steps.map((s) => s.effect)).toEqual([{ kind: 'cameraSource', sourceId: 'c1' }])
    expect(plan.warnings.join(' ')).toContain('camera')
  })
  it('the runner asks the app to switch', () => {
    const calls: string[] = []
    const settings = { ...DEFAULT_SETTINGS, camera: cam, macros: [{ id: 'go', name: 'Go', color: '#336699', actions: [{ type: 'cameraSource' as const, sourceId: 'c2' }] }] }
    const d: MacroDeps = {
      settings: { get: (k) => settings[k] }, setSetting: () => {}, live: { get: () => initialLive, dispatch: () => {} }, overlay: { dispatch: () => {} },
      audio: () => {}, stream: () => {}, record: () => {}, setCameraLayout: () => {}, setCameraSource: (id) => calls.push(id),
      schedule: (fn) => { fn(); return 0 as never }, cancel: () => {}, onError: (m) => calls.push(`error ${m}`)
    }
    new MacroRunner(d).run('go')
    expect(calls).toEqual(['c2'])
  })
})
