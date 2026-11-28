import { describe, expect, it } from 'vitest'
import { createSong, getSong, saveSong } from '../src/main/songRepo'
import { createPresentation, getPresentation, savePresentation } from '../src/main/presentationRepo'
import { computeView, initialLive, reduceLive } from '../src/shared/liveReducer'
import { DEFAULT_FORMAT } from '../src/shared/format'
import { newPresSlide, liveSlideOf } from '../src/shared/slideElements'
import { allTags, hasTag, tagList, tagText } from '../src/shared/songTags'
import { DEFAULT_MOTION_FX, hasMotion, isMotionFx, isTextMotion, MOTION_TYPES, MOTIONS, motionCss, outDurationMs, TEXT_MOTION_CSS, type TextMotion } from '../src/shared/textMotion'
import type { PresentationInput } from '../src/shared/types'
import { song, testDb } from './helpers'

const motion: TextMotion = {
  in: { ...DEFAULT_MOTION_FX, type: 'word-rise', speed: 'custom', durationMs: 1500, delayMs: 200, loop: false },
  out: { ...DEFAULT_MOTION_FX, type: 'blur-in', speed: 'fast', durationMs: 300 }
}

describe('text motion model', () => {
  it('lists every effect the editor asks for, each with keyframes', () => {
    for (const t of ['fade', 'slide-up', 'zoom-in', 'word-fade', 'word-rise', 'line-reveal', 'type-on', 'char-cascade', 'pulse', 'shimmer', 'blur-in', 'shake', 'bounce', 'roll', 'skate', 'clarify', 'ascend', 'shift', 'merge'])
      expect(MOTION_TYPES).toContain(t)
    for (const t of MOTION_TYPES) if (t !== 'none') expect(TEXT_MOTION_CSS).toContain(`@keyframes ${MOTIONS[t].kf}{`)
  })
  it('validates settings and rejects junk', () => {
    expect(isTextMotion(motion)).toBe(true)
    expect(isMotionFx({ ...DEFAULT_MOTION_FX, type: 'explode' })).toBe(false)
    expect(isMotionFx({ ...DEFAULT_MOTION_FX, durationMs: 99999 })).toBe(false)
    expect(isTextMotion({ in: 'fade' })).toBe(false)
    expect(hasMotion({ in: { ...DEFAULT_MOTION_FX, type: 'none' } })).toBe(false)
    expect(hasMotion(motion)).toBe(true)
  })
  it('staggers words in order and reverses them going out', () => {
    const fx = motion.in!
    const d = (i: number, phase: 'in' | 'out') => Number(/(\d+)ms (?:infinite|1) /.exec(motionCss(fx, phase, i, 4)!)![1])
    expect(d(0, 'in')).toBe(200)
    expect(d(3, 'in')).toBeGreaterThan(d(1, 'in'))
    expect(d(0, 'out')).toBeGreaterThan(d(3, 'out'))
    expect(motionCss(fx, 'out', 0, 1)).toContain('reverse')
  })
  it('loops only IN, and emphasis effects leave with a fade', () => {
    const pulse = { ...DEFAULT_MOTION_FX, type: 'pulse' as const, loop: true }
    expect(motionCss(pulse, 'in')).toContain('infinite')
    expect(motionCss(pulse, 'out')).toMatch(/^tm-fade .* 1 reverse/)
    expect(motionCss({ ...DEFAULT_MOTION_FX, type: 'none' }, 'in')).toBeUndefined()
    expect(outDurationMs(motion)).toBe(360)
    expect(outDurationMs({ in: motion.in })).toBe(0)
  })
})

describe('motion is kept when saved and reopened', () => {
  it('song slides keep their motion and notes', () => {
    const db = testDb()
    const s = song()
    s.sections[0].slides[0] = { ...s.sections[0].slides[0], motion, notes: 'Hold the last line' }
    const created = createSong(db, s)
    let first = getSong(db, created.id)!.sections[0].slides[0]
    expect(first.motion).toEqual(motion)
    expect(first.notes).toBe('Hold the last line')
    expect(getSong(db, created.id)!.sections[1].slides[0].motion).toBeUndefined()
    const again = getSong(db, created.id)!
    again.sections[0].slides[0].motion = undefined
    saveSong(db, created.id, again)
    first = getSong(db, created.id)!.sections[0].slides[0]
    expect(first.motion).toBeUndefined()
    expect(first.notes).toBe('Hold the last line')
  })
  it('presentation slides keep their motion', () => {
    const db = testDb()
    let n = 0
    const sl = newPresSlide('text', () => `x${++n}`, 'Point')
    const p: PresentationInput = { title: 'Talk', category: 'sermon', isTemplate: false, background: '#101820', backgroundMedia: null, format: { ...DEFAULT_FORMAT }, slides: [{ ...sl, motion }] }
    const made = createPresentation(db, p)
    expect(getPresentation(db, made.id)!.slides[0].motion).toEqual(motion)
    savePresentation(db, made.id, { ...p, slides: [{ ...sl, motion: { out: motion.out } }] })
    expect(getPresentation(db, made.id)!.slides[0].motion).toEqual({ out: motion.out })
    // Going live carries it to the audience frame.
    const live = liveSlideOf(getPresentation(db, made.id)!, getPresentation(db, made.id)!.slides[0])
    expect(computeView(reduceLive(initialLive, { type: 'goLive', slide: live })).motion).toEqual({ out: motion.out })
  })
})

describe('song tags', () => {
  it('splits, de-duplicates and finds tags', () => {
    expect(tagList(' Worship, hymn ,worship,, Easter')).toEqual(['Worship', 'hymn', 'Easter'])
    expect(tagText(['Kids', 'kids', 'Youth'])).toBe('Kids, Youth')
    expect(hasTag('Praise, Hymn', 'hymn')).toBe(true)
    expect(hasTag('Praise', 'Hym')).toBe(false)
    expect(allTags([{ tags: 'b, A' }, { tags: 'a, C' }]).map((t) => t.toLowerCase())).toEqual(['a', 'b', 'c'])
  })
})
