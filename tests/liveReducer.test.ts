import { describe, expect, it } from 'vitest'
import { computeView, initialLive, NO_ZOOM, reduceLive, stepZoom } from '@shared/liveReducer'
import { DEFAULT_FORMAT } from '@shared/format'
import type { Slide } from '@shared/types'

const a: Slide = { id: 'a', text: 'Amazing grace', background: '#112233' }
const b: Slide = { id: 'b', text: 'How sweet the sound', background: '#445566' }

describe('live reducer', () => {
  it('starts with a clear black-background output', () => {
    expect(computeView(initialLive)).toEqual({ text: '', background: '#000000', black: false, test: false, media: null, elements: null, format: DEFAULT_FORMAT, build: 0, transition: null })
  })
  it('goLive shows the slide', () => {
    const s = reduceLive(initialLive, { type: 'goLive', slide: a })
    expect(computeView(s)).toEqual({ text: a.text, background: a.background, black: false, test: false, media: null, elements: null, format: DEFAULT_FORMAT, build: 0, transition: null })
  })
  it('steps zoom the way the phone buttons do', () => {
    const z1 = stepZoom(NO_ZOOM, 'in')
    expect(z1).toEqual({ scale: 1.05, x: 50, y: 50 }) // 105%
    let z = z1
    const seen = [z.scale]
    for (let i = 0; i < 30; i++) { z = stepZoom(z, 'in'); seen.push(z.scale) }
    expect(seen.slice(0, 5)).toEqual([1.05, 1.1, 1.15, 1.2, 1.25]) // 5% at a time
    expect(z.scale).toBe(2) // never past 200%
    expect(seen.filter((x) => x < 2)).toHaveLength(19)
    expect(stepZoom(z1, 'out')).toEqual(NO_ZOOM) // back to 1x recentres
    expect(stepZoom({ scale: 2, x: 30, y: 60 }, 'out')).toEqual({ scale: 1.95, x: 30, y: 60 })
    expect(stepZoom({ scale: 1.12, x: 50, y: 50 }, 'in').scale).toBe(1.15) // off the grid: to the next step
    expect(stepZoom({ scale: 1.12, x: 50, y: 50 }, 'out').scale).toBe(1.1)
    expect(stepZoom({ scale: 2, x: 95, y: 5 }, 'right').x).toBe(100)
    expect(stepZoom({ scale: 2, x: 95, y: 5 }, 'up').y).toBe(0)
    expect(stepZoom({ scale: 2, x: 50, y: 50 }, 'left').x).toBe(40)
    expect(stepZoom(NO_ZOOM, 'left')).toEqual(NO_ZOOM) // nothing to pan when the whole slide shows
    expect(stepZoom({ scale: 3, x: 10, y: 10 }, 'reset')).toEqual(NO_ZOOM)
  })
  it('chord sheets never go live either', () => {
    const s = reduceLive(initialLive, { type: 'goLive', slide: { ...a, chords: 'SECRET\nwords', notes: 'n' } })
    expect(JSON.stringify(s)).not.toContain('SECRET')
    expect(s.current).toEqual(a)
  })
  it('presenter notes never go live', () => {
    const s = reduceLive(initialLive, { type: 'goLive', slide: { ...a, notes: 'Private cue' } })
    expect(JSON.stringify(s)).not.toContain('Private cue')
    expect(s.current).toEqual(a)
  })
  it('black toggles and goLive removes it', () => {
    let s = reduceLive(reduceLive(initialLive, { type: 'goLive', slide: a }), { type: 'black' })
    expect(computeView(s).black).toBe(true)
    s = reduceLive(s, { type: 'black' })
    expect(computeView(s).black).toBe(false)
    s = reduceLive(reduceLive(s, { type: 'black' }), { type: 'goLive', slide: b })
    expect(computeView(s).black).toBe(false)
  })
  it('clearText and clearBackground are independent', () => {
    const live = reduceLive(initialLive, { type: 'goLive', slide: a })
    expect(computeView(reduceLive(live, { type: 'clearText' }))).toMatchObject({ text: '', background: a.background })
    expect(computeView(reduceLive(live, { type: 'clearBackground' }))).toMatchObject({ text: a.text, background: '#000000' })
  })
  it('freeze pins output while new slides go live underneath', () => {
    let s = reduceLive(initialLive, { type: 'goLive', slide: a })
    s = reduceLive(s, { type: 'freeze' })
    s = reduceLive(s, { type: 'goLive', slide: b })
    expect(computeView(s).text).toBe(a.text)
    s = reduceLive(s, { type: 'freeze' })
    expect(computeView(s).text).toBe(b.text)
  })
  it('black overrides freeze', () => {
    let s = reduceLive(reduceLive(initialLive, { type: 'goLive', slide: a }), { type: 'freeze' })
    s = reduceLive(s, { type: 'black' })
    expect(computeView(s).black).toBe(true)
  })
  it('clearAll resets everything including freeze', () => {
    let s = reduceLive(reduceLive(initialLive, { type: 'goLive', slide: a }), { type: 'freeze' })
    s = reduceLive(s, { type: 'clearAll' })
    expect(computeView(s)).toEqual({ text: '', background: '#000000', black: false, test: false, media: null, elements: null, format: DEFAULT_FORMAT, build: 0, transition: null })
  })
  it('increments revision on every command', () => {
    const s = reduceLive(reduceLive(initialLive, { type: 'black' }), { type: 'black' })
    expect(s.revision).toBe(2)
  })
})
