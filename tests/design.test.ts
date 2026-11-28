import { describe, expect, it } from 'vitest'
import { DEFAULT_FILL, fxCss, isFill, isFx, seeded, shapeCss } from '../src/shared/design'
import { DEFAULT_COUNTDOWN, isCountdown } from '../src/shared/validate'
import { COUNTDOWN_TIMER, countdownTimer } from '../src/shared/overlays'

describe('design', () => {
  it('validates fills and effects', () => {
    expect(isFill(DEFAULT_FILL)).toBe(true)
    expect(isFill({ type: 'nope' })).toBe(false)
    expect(isFx({ opacity: 50 })).toBe(true)
    expect(isFx('x')).toBe(false)
  })
  it('produces css', () => {
    expect(typeof fxCss({ opacity: 50 } as never)).toBe('object')
    expect(typeof shapeCss('ellipse')).toBe('object')
  })
  it('seeded is deterministic', () => {
    const a = seeded(7), b = seeded(7)
    expect([a(), a(), a()]).toEqual([b(), b(), b()])
  })
})

describe('countdown', () => {
  it('default is valid and rejects junk', () => {
    expect(isCountdown(DEFAULT_COUNTDOWN)).toBe(true)
    expect(isCountdown({ ...DEFAULT_COUNTDOWN, mode: 'bad' })).toBe(false)
  })
  it('builds a timer for its mode', () => {
    expect(countdownTimer(DEFAULT_COUNTDOWN).id).toBe(COUNTDOWN_TIMER)
  })
})
