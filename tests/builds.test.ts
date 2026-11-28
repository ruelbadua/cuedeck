import { describe, expect, it } from 'vitest'
import { buildState, elementAnimationCss, isElementAnimation, isSlideTransition, maxBuildStep } from '../src/shared/animation'
import { computeView, initialLive, reduceLive } from '../src/shared/liveReducer'
import { parseCommand } from '../src/shared/validate'
import { liveSlideOf } from '../src/shared/slideElements'
import type { Slide, SlideElement } from '../src/shared/types'

const el = (id: string, step: number | undefined, exit = false, type: 'fade' | 'appear' | 'none' = 'fade'): SlideElement => ({
  id, kind: 'text', x: 0, y: 0, w: 50, h: 20, text: id, format: null, assetId: null, fit: 'contain',
  animation: type === 'none' ? null : { type, delayMs: 0, durationMs: 400, ...(step === undefined ? {} : { step }), ...(exit ? { exit: true } : {}) }
})
const slide = (elements: SlideElement[], extra: Partial<Slide> = {}): Slide => ({ id: 's', text: 't', background: '#000000', elements, ...extra })

describe('click builds', () => {
  it('counts the clicks of a slide', () => {
    expect(maxBuildStep([el('a', 0), el('b', 1), el('c', 3)])).toBe(3)
    expect(maxBuildStep([el('a', undefined)])).toBe(0)
    expect(maxBuildStep(null)).toBe(0)
    expect(maxBuildStep([el('a', 5, false, 'none')])).toBe(0)
  })

  it('hides a box until its click, plays it on that click, then leaves it', () => {
    const a = el('a', 2).animation!
    expect(buildState(a, 0)).toEqual({ hidden: true, play: false })
    expect(buildState(a, 1)).toEqual({ hidden: true, play: false })
    expect(buildState(a, 2)).toEqual({ hidden: false, play: true })
    expect(buildState(a, 3)).toEqual({ hidden: false, play: false })
  })

  it('a box with step 0 (or none) is there from the start', () => {
    expect(buildState(el('a', 0).animation, 0)).toEqual({ hidden: false, play: true })
    expect(buildState(el('a', undefined).animation, 0)).toEqual({ hidden: false, play: true })
    expect(buildState(null, 0)).toEqual({ hidden: false, play: false })
  })

  it('an exit effect shows the box until its click and then removes it', () => {
    const x = el('x', 1, true).animation!
    expect(buildState(x, 0)).toEqual({ hidden: false, play: false })
    expect(buildState(x, 1)).toEqual({ hidden: false, play: true })
    expect(buildState(x, 2)).toEqual({ hidden: true, play: false })
    expect(elementAnimationCss(x)).toMatch(/^el-exit/)
  })

  it('validates the new animation fields', () => {
    expect(isElementAnimation({ type: 'wipe-from-left', delayMs: 0, durationMs: 300, step: 4, exit: false })).toBe(true)
    expect(isElementAnimation({ type: 'fade', delayMs: 0, durationMs: 300, step: -1 })).toBe(false)
    expect(isElementAnimation({ type: 'fade', delayMs: 0, durationMs: 300, step: 2.5 })).toBe(false)
    expect(isElementAnimation({ type: 'fade', delayMs: 0, durationMs: 300, step: 99 })).toBe(false)
    expect(isElementAnimation({ type: 'fade', delayMs: 0, durationMs: 300, exit: 'yes' })).toBe(false)
    expect(isSlideTransition({ type: 'push', durationMs: 700 })).toBe(true)
    expect(isSlideTransition({ type: 'spin', durationMs: 700 })).toBe(false)
    expect(isSlideTransition({ type: 'push', durationMs: 9000 })).toBe(false)
  })
})

describe('the build command', () => {
  const live = (s: Slide) => reduceLive(initialLive, { type: 'goLive', slide: s })

  it('steps through the clicks and stops at both ends', () => {
    let s = live(slide([el('a', 1), el('b', 2)]))
    expect(s.build).toBe(0)
    s = reduceLive(s, { type: 'build', delta: -1 })
    expect(s.build).toBe(0)
    s = reduceLive(s, { type: 'build', delta: 1 }); s = reduceLive(s, { type: 'build', delta: 1 })
    expect(s.build).toBe(2)
    const rev = s.revision
    expect(reduceLive(s, { type: 'build', delta: 1 })).toBe(s) // nothing left to play: no change, no new revision
    expect(s.revision).toBe(rev)
    expect(reduceLive(s, { type: 'build', delta: -1 }).build).toBe(1)
  })

  it('does nothing on a slide without clicks or with nothing live', () => {
    expect(reduceLive(live(slide([el('a', 0)])), { type: 'build', delta: 1 }).build).toBe(0)
    expect(reduceLive(initialLive, { type: 'build', delta: 1 })).toBe(initialLive)
  })

  it('a new slide starts again at click 0, and the frame carries the click and the slide transition', () => {
    let s = live(slide([el('a', 1)], { transition: { type: 'push', durationMs: 600 } }))
    s = reduceLive(s, { type: 'build', delta: 1 })
    expect(computeView(s)).toMatchObject({ build: 1, transition: { type: 'push', durationMs: 600 } })
    s = reduceLive(s, { type: 'goLive', slide: slide([el('b', 1)]) })
    expect(computeView(s)).toMatchObject({ build: 0, transition: null })
    expect(reduceLive(reduceLive(s, { type: 'build', delta: 1 }), { type: 'clearAll' }).build).toBe(0)
  })

  it('freeze keeps the clicks that were showing', () => {
    let s = live(slide([el('a', 1)]))
    s = reduceLive(reduceLive(s, { type: 'build', delta: 1 }), { type: 'freeze' })
    expect(computeView(s).build).toBe(1)
  })

  it('accepts only +1 and -1 from outside', () => {
    expect(parseCommand({ type: 'build', delta: 1 })).toEqual({ type: 'build', delta: 1 })
    expect(parseCommand({ type: 'build', delta: -1 })).toEqual({ type: 'build', delta: -1 })
    expect(parseCommand({ type: 'build', delta: 5 })).toBeNull()
    expect(parseCommand({ type: 'build' })).toBeNull()
  })

  it('a presentation slide carries its own transition live', () => {
    const p = { background: '#000000', backgroundMedia: null, format: undefined }
    const ps = { id: 'x', name: 'n', background: null, media: null, elements: [], playback: null, notes: '', transition: { type: 'zoom' as const, durationMs: 500 } }
    expect(liveSlideOf(p as never, ps).transition).toEqual({ type: 'zoom', durationMs: 500 })
    expect(liveSlideOf(p as never, { ...ps, transition: null }).transition).toBeUndefined()
  })
})

describe('saving a presentation keeps clicks and transitions', () => {
  it('round-trips the click number, exit flag and the slide transition through the database', async () => {
    const { testDb } = await import('./helpers')
    const { createPresentation, getPresentation } = await import('../src/main/presentationRepo')
    const { parsePresentationInput } = await import('../src/shared/validate')
    const { DEFAULT_FORMAT } = await import('../src/shared/format')
    const input = {
      title: 'Clicks', category: 'other' as const, isTemplate: false, background: '#000000', backgroundMedia: null, format: { ...DEFAULT_FORMAT },
      slides: [{ id: 'one', name: 'One', background: null, media: null, playback: null, notes: '', advanceSec: 7, transition: { type: 'push' as const, durationMs: 650 },
        elements: [el('a', 1), el('b', 2, true)] }]
    }
    const ok = parsePresentationInput(input)
    expect(ok.ok).toBe(true)
    if (!ok.ok) return
    const db = testDb()
    const m2 = createPresentation(db, ok.value)
    const got = getPresentation(db, m2.id)!
    expect(got.slides[0].transition).toEqual({ type: 'push', durationMs: 650 })
    expect(got.slides[0].advanceSec).toBe(7)
    expect(got.slides[0].elements.map((e) => [e.animation?.step, e.animation?.exit ?? false])).toEqual([[1, false], [2, true]])
  })

  it('refuses a malformed slide transition', async () => {
    const { parsePresentationInput } = await import('../src/shared/validate')
    const { DEFAULT_FORMAT } = await import('../src/shared/format')
    const bad = parsePresentationInput({
      title: 'x', category: 'other', isTemplate: false, background: '#000000', backgroundMedia: null, format: { ...DEFAULT_FORMAT },
      slides: [{ id: 'one', name: 'One', background: null, media: null, playback: null, notes: '', transition: { type: 'spin', durationMs: 1 }, elements: [] }]
    })
    expect(bad.ok).toBe(false)
  })
})
