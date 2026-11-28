import { describe, expect, it } from 'vitest'
import { buildDurationMs, buildInOrder, clearAnimations, elementAnimationCss, isElementAnimation, transitionAnimations, TRANSITIONS } from '../src/shared/animation'
import { isElement, validateSetting } from '../src/shared/validate'
import type { SlideElement } from '../src/shared/types'

const el = (id: string, x: number, y: number): SlideElement => ({ id, kind: 'text', x, y, w: 20, h: 10, text: id, format: null, assetId: null, fit: 'cover' })

describe('transitions', () => {
  it('cut and zero duration do nothing', () => {
    expect(transitionAnimations('cut', 400)).toEqual({})
    expect(transitionAnimations('push', 0)).toEqual({})
  })
  it('every non-cut transition animates the arriving layer', () => {
    for (const t of TRANSITIONS.filter((x) => x.type !== 'cut')) expect(transitionAnimations(t.type, 400).in).toMatch(/400ms|200ms/)
  })
  it('fade is split in halves: out, then in', () => {
    expect(transitionAnimations('fade', 400)).toEqual({ out: 'fadeout 200ms ease both', in: 'fadein 200ms ease 200ms both' })
  })
  it('settings accept the new transitions and reject unknown ones', () => {
    expect(validateSetting('transitionType', 'wipe').ok).toBe(true)
    expect(validateSetting('transitionType', 'spin').ok).toBe(false)
  })
})

describe('element animation', () => {
  it('validates shape and ranges', () => {
    expect(isElementAnimation({ type: 'fade', delayMs: 0, durationMs: 500 })).toBe(true)
    expect(isElementAnimation({ type: 'bounce', delayMs: 0, durationMs: 500 })).toBe(false)
    expect(isElementAnimation({ type: 'fade', delayMs: -1, durationMs: 500 })).toBe(false)
    expect(isElementAnimation({ type: 'fade', delayMs: 0, durationMs: 99999 })).toBe(false)
    expect(isElementAnimation({ type: 'fade', delayMs: 1.5, durationMs: 500 })).toBe(false)
  })
  it('elements accept an optional animation', () => {
    expect(isElement(el('a', 0, 0))).toBe(true)
    expect(isElement({ ...el('a', 0, 0), animation: { type: 'zoom', delayMs: 100, durationMs: 300 } })).toBe(true)
    expect(isElement({ ...el('a', 0, 0), animation: { type: 'zoom', delayMs: 100 } })).toBe(false)
    expect(isElement({ ...el('a', 0, 0), animation: null })).toBe(true)
  })
  it('css: none means no animation; delay keeps the box hidden until its turn', () => {
    expect(elementAnimationCss(null)).toBeUndefined()
    expect(elementAnimationCss({ type: 'none', delayMs: 0, durationMs: 500 })).toBeUndefined()
    expect(elementAnimationCss({ type: 'slide-up', delayMs: 300, durationMs: 400 })).toBe('el-slide-up 400ms cubic-bezier(.2,.7,.2,1) 300ms both')
  })
  it('build in order sorts top-to-bottom then left-to-right', () => {
    const out = buildInOrder([el('c', 0, 50), el('a', 0, 0), el('b', 50, 0)], 'fade', 300)
    const delay = (id: string) => out.find((e) => e.id === id)?.animation?.delayMs
    expect([delay('a'), delay('b'), delay('c')]).toEqual([0, 300, 600])
    expect(out.map((e) => e.id)).toEqual(['c', 'a', 'b']) // original order is kept
  })
  it('build duration is the end of the last animation; clearing removes it', () => {
    const els = buildInOrder([el('a', 0, 0), el('b', 0, 20)], 'fade', 300, 500)
    expect(buildDurationMs(els)).toBe(800)
    expect(buildDurationMs(clearAnimations(els))).toBe(0)
    expect(buildDurationMs(buildInOrder(els, 'none', 300))).toBe(0)
  })
})
