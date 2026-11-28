import { describe, expect, it } from 'vitest'
import { buildStagePayload } from '../src/shared/stagePayload'
import { BUILTIN_LAYOUTS, EMPTY_FEED, SAMPLE_FEED } from '../src/shared/stage'
import { initialOverlay } from '../src/shared/overlays'
import type { MessageDef, OverlayState, TimerDef } from '../src/shared/types'

const lyrics = BUILTIN_LAYOUTS[0], large = BUILTIN_LAYOUTS[1], band = BUILTIN_LAYOUTS[2]
const NOW = new Date(2026, 10, 8, 9, 5, 0).getTime()
const timers: TimerDef[] = [{ id: 't1', name: 'Countdown', kind: 'countdown', durationSec: 300, toTime: '', overrun: 'stop' }]
const msg = (target: MessageDef['target'], scroll = false): MessageDef => ({ id: 'm', name: 'M', text: 'Wrap up', target, position: 'lower', autoHideSec: 0, scroll, fontScale: 100, color: '#fff', background: '#000', opacity: 60 })
const withMsg = (def: MessageDef): OverlayState => ({ ...initialOverlay, messages: [{ key: 'k', def, shownAt: NOW, hideAt: null }] })
const item = (p: ReturnType<typeof buildStagePayload>, kind: string) => p.items.find((i) => i.kind === kind)!

describe('stage payload', () => {
  it('resolves every box of the layout to its words', () => {
    const p = buildStagePayload(SAMPLE_FEED, lyrics, initialOverlay, timers, NOW)
    expect(p.items).toHaveLength(lyrics.elements.length)
    expect(item(p, 'title').text).toBe(SAMPLE_FEED.title)
    expect(item(p, 'current').text).toBe(SAMPLE_FEED.current)
    expect(item(p, 'next').text).toBe(SAMPLE_FEED.next)
    expect(item(p, 'timer').text).toBe('5:00')
    expect(p.hasLive).toBe(true)
  })
  it('the next slide gets its caption only when the layout asks for one and there is a next slide', () => {
    expect(item(buildStagePayload(SAMPLE_FEED, lyrics, initialOverlay, timers, NOW), 'next').caption).toMatch(/^NEXT/)
    expect(item(buildStagePayload({ ...SAMPLE_FEED, next: '' }, lyrics, initialOverlay, timers, NOW), 'next').caption).toBe('')
    expect(item(buildStagePayload(SAMPLE_FEED, band, initialOverlay, timers, NOW), 'nextItem').text).toBe(SAMPLE_FEED.nextItem ? `NEXT UP: ${SAMPLE_FEED.nextItem}` : '')
    expect(item(buildStagePayload({ ...SAMPLE_FEED, nextItem: 'Amazing Grace' }, band, initialOverlay, timers, NOW), 'nextItem').text).toBe('NEXT UP: Amazing Grace')
  })
  it('high-contrast layouts force white, bold text with a yellow next slide', () => {
    const p = buildStagePayload({ ...SAMPLE_FEED, black: true }, { ...band, highContrast: true }, initialOverlay, timers, NOW)
    expect(p.background).toBe('#000000')
    expect(item(p, 'current')).toMatchObject({ color: '#ffffff', bold: true })
    expect(item(p, 'next').color).toBe('#ffd400')
    expect(item(p, 'status')).toMatchObject({ color: '#ff4d4d', text: 'BLACK SCREEN' })
    expect(buildStagePayload(SAMPLE_FEED, large, initialOverlay, timers, NOW).items.every((i) => i.bold)).toBe(true)
  })
  it('draws chords over the words in fixed-width text, left-aligned, and falls back to the plain words', () => {
    const layout = BUILTIN_LAYOUTS.find((l) => l.id === 'builtin:chords')!
    const withChords = item(buildStagePayload({ ...SAMPLE_FEED, chords: '[G]Amazing [C]grace', key: '' }, layout, initialOverlay, timers, NOW), 'chords')
    expect(withChords).toMatchObject({ text: 'G       C\nAmazing grace', mono: true, align: 'left' })
    expect(withChords).not.toHaveProperty('alt') // no key, so no numbers to offer
    // with the key known a tablet can switch to Nashville numbers; a song that asks for numbers says so
    const keyed = item(buildStagePayload({ ...SAMPLE_FEED, chords: '[G]Amazing [C]grace', key: 'G' }, layout, initialOverlay, timers, NOW), 'chords')
    expect(keyed).toMatchObject({ text: 'G       C\nAmazing grace', alt: '1       4\nAmazing grace' })
    expect(keyed).not.toHaveProperty('pref')
    expect(item(buildStagePayload({ ...SAMPLE_FEED, chords: '[G]Amazing [C]grace', key: 'G', chordMode: 'numbers' }, layout, initialOverlay, timers, NOW), 'chords')).toMatchObject({ pref: 'numbers' })
    const plain = item(buildStagePayload({ ...SAMPLE_FEED, chords: '', current: 'Plain words' }, layout, initialOverlay, timers, NOW), 'chords')
    expect(plain.text).toBe('Plain words')
    expect(plain).not.toHaveProperty('mono')
    const z = { scale: 2, x: 40, y: 60 }
    expect(item(buildStagePayload({ ...SAMPLE_FEED, chords: '[G]words', zoom: z }, layout, initialOverlay, timers, NOW), 'chords').zoom).toEqual(z)
    // layouts without a chords box never send chords to their tablets
    const other = BUILTIN_LAYOUTS.find((l) => !l.elements.some((e) => e.kind === 'chords'))!
    expect(JSON.stringify(buildStagePayload({ ...SAMPLE_FEED, chords: '[G]SECRETCHORD words' }, other, initialOverlay, timers, NOW))).not.toContain('SECRETCHORD')
  })
  it('magnifies only the slide text of the stage when zoomed', () => {
    const layout = BUILTIN_LAYOUTS.find((l) => l.id === 'builtin:presenter')!
    const z = { scale: 2.5, x: 20, y: 80 }
    const p = buildStagePayload({ ...SAMPLE_FEED, zoom: z }, layout, initialOverlay, timers, NOW)
    expect(item(p, 'current').zoom).toEqual(z)
    expect(p.items.filter((i) => i.zoom).map((i) => i.kind)).toEqual(['current']) // the title, notes and next stay still
    expect(item(buildStagePayload(SAMPLE_FEED, layout, initialOverlay, timers, NOW), 'current')).not.toHaveProperty('zoom')
  })
  it('draws presenter notes only where the layout has a notes box, with a caption when asked', () => {
    const presenter = BUILTIN_LAYOUTS.find((l) => l.id === 'builtin:presenter')!
    const p = buildStagePayload(SAMPLE_FEED, presenter, initialOverlay, timers, NOW)
    expect(item(p, 'notes')).toMatchObject({ text: SAMPLE_FEED.notes, caption: 'NOTES', color: '#ffd400' })
    expect(buildStagePayload({ ...SAMPLE_FEED, notes: '' }, presenter, initialOverlay, timers, NOW).items.find((i) => i.kind === 'notes')).toMatchObject({ text: '', caption: '' })
    // the other built-in layouts have no notes box, so notes never reach their tablets
    for (const l of BUILTIN_LAYOUTS.filter((x) => x.id !== presenter.id)) expect(JSON.stringify(buildStagePayload(SAMPLE_FEED, l, initialOverlay, timers, NOW))).not.toContain(SAMPLE_FEED.notes)
    expect(item(buildStagePayload(SAMPLE_FEED, { ...presenter, highContrast: true }, initialOverlay, timers, NOW), 'notes').color).toBe('#ffd400')
  })
  it('shows stage and shared messages but never audience-only ones', () => {
    expect(item(buildStagePayload(SAMPLE_FEED, lyrics, withMsg(msg('stage')), timers, NOW), 'message')).toMatchObject({ text: 'Wrap up', fill: '#c2410c', color: '#ffffff', scroll: false })
    expect(item(buildStagePayload(SAMPLE_FEED, lyrics, withMsg(msg('both', true)), timers, NOW), 'message').scroll).toBe(true)
    expect(item(buildStagePayload(SAMPLE_FEED, lyrics, withMsg(msg('audience')), timers, NOW), 'message').text).toBe('')
  })
  it('an empty feed draws an empty but valid stage', () => {
    const p = buildStagePayload(EMPTY_FEED, lyrics, initialOverlay, timers, NOW)
    expect(p.hasLive).toBe(false)
    expect(item(p, 'current').text).toBe('')
  })
  it('the clock shows the time it was asked for', () => {
    const p = buildStagePayload(SAMPLE_FEED, band, initialOverlay, timers, NOW)
    expect(item(p, 'clock').text).toMatch(/9:05/)
  })
})
