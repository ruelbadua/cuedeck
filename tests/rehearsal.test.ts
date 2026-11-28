import { describe, expect, it } from 'vitest'
import { LiveEngine } from '../src/main/liveEngine'
import { NO_ZOOM, initialLive, reduceLive } from '../src/shared/liveReducer'
import { hiddenFromAudience, initialOverlay } from '../src/shared/overlays'
import { parseCommand, validateSetting, isSlide } from '../src/shared/validate'
import { DEFAULT_FORMAT } from '../src/shared/format'
import type { Slide } from '../src/shared/types'

const slide = (id: string, extra: Partial<Slide> = {}): Slide => ({ id, text: id, background: '#112233', format: DEFAULT_FORMAT, ...extra })

describe('rehearsal mode', () => {
  it('lets the operator work while the outputs stay put', () => {
    const e = new LiveEngine()
    const seen: string[] = []
    e.subscribe((s) => seen.push(s.current?.id ?? 'none'))
    e.dispatch({ type: 'goLive', slide: slide('a') })
    e.setRehearsal(true)
    e.dispatch({ type: 'goLive', slide: slide('b') })
    e.dispatch({ type: 'black' })
    expect(e.get().current?.id).toBe('b')
    expect(e.get().rehearsal).toBe(true)
    expect(e.output().current?.id).toBe('a')
    expect(e.output().black).toBe(false)
    expect(seen).toEqual(['a']) // nothing was published after the first Go Live
  })
  it('puts the operator back on what the outputs show when rehearsal ends, and never publishes rehearsal slides', () => {
    const e = new LiveEngine()
    e.dispatch({ type: 'goLive', slide: slide('a') })
    e.setRehearsal(true)
    e.dispatch({ type: 'goLive', slide: slide('b') })
    const pushed: string[] = []
    e.subscribe((s) => pushed.push(s.current?.id ?? 'none'))
    e.setRehearsal(false)
    expect(e.get().current?.id).toBe('a')
    expect(e.get().rehearsal).toBe(false)
    expect(pushed).toEqual(['a'])
    e.dispatch({ type: 'goLive', slide: slide('c') })
    expect(e.output().current?.id).toBe('c')
  })
  it('keeps revisions moving forward so a screen never ignores an update', () => {
    const e = new LiveEngine()
    let last = -1
    e.subscribe((s) => { expect(s.revision).toBeGreaterThanOrEqual(last); last = s.revision })
    e.dispatch({ type: 'goLive', slide: slide('a') })
    e.setRehearsal(true); e.dispatch({ type: 'black' }); e.dispatch({ type: 'black' }); e.setRehearsal(false)
    e.dispatch({ type: 'goLive', slide: slide('b') })
    expect(e.output().revision).toBeGreaterThan(last - 1)
  })
  it('hides messages and props from the audience but keeps timers', () => {
    const o = { ...initialOverlay, props: ['p1'], messages: [{ key: 'k', shownAt: 0, hideAt: null, def: {} as never }] }
    expect(hiddenFromAudience(o).props).toEqual([])
    expect(hiddenFromAudience(o).messages).toEqual([])
    expect(hiddenFromAudience(o).timers).toBe(o.timers)
  })
})

describe('live zoom', () => {
  it('zooms the live slide, clamps, and resets on a new slide', () => {
    let s = reduceLive(initialLive, { type: 'goLive', slide: slide('a') })
    s = reduceLive(s, { type: 'zoom', scale: 9, x: 120, y: -5 })
    expect(s.zoom).toEqual({ scale: 2, x: 100, y: 0 }) // 200% at most
    s = reduceLive(s, { type: 'goLive', slide: slide('b') })
    expect(s.zoom).toEqual(NO_ZOOM)
  })
  it('ignores zoom when nothing is live', () => {
    expect(reduceLive(initialLive, { type: 'zoom', scale: 2, x: 50, y: 50 })).toBe(initialLive)
  })
  it('validates zoom commands', () => {
    expect(parseCommand({ type: 'zoom', scale: 2, x: 30, y: 70 })).toEqual({ type: 'zoom', scale: 2, x: 30, y: 70 })
    expect(parseCommand({ type: 'zoom', scale: 0.5, x: 30, y: 70 })).toBeNull()
    expect(parseCommand({ type: 'zoom', scale: 2, x: 'a', y: 70 })).toBeNull()
  })
})

describe('auto-advance and logo validation', () => {
  it('accepts whole seconds from 1 to 3600 on a slide', () => {
    expect(isSlide(slide('a', { advanceSec: 10 }))).toBe(true)
    expect(isSlide(slide('a', { advanceSec: null }))).toBe(true)
    expect(isSlide(slide('a', { advanceSec: 0 }))).toBe(false)
    expect(isSlide(slide('a', { advanceSec: 2.5 }))).toBe(false)
  })
  it('validates the logo settings', () => {
    const ok = { enabled: true, assetId: 3, corner: 'top-left', sizePct: 12, opacity: 80, showOnStage: false }
    expect(validateSetting('watermark', ok).ok).toBe(true)
    expect(validateSetting('watermark', { ...ok, corner: 'middle' }).ok).toBe(false)
    expect(validateSetting('watermark', { ...ok, sizePct: 90 }).ok).toBe(false)
  })
})
