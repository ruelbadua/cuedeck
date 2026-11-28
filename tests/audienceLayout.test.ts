import { describe, expect, it } from 'vitest'
import { clampBox, DEFAULT_AUDIENCE_LAYOUT, isAudienceLayout, isBox, TEXT_AREA_PRESETS } from '../src/shared/audienceLayout'
import { DEFAULT_SETTINGS, validateSetting } from '../src/shared/validate'
import { buildBrowserOutput } from '../src/shared/browserOutput'
import { initialLive, reduceLive } from '../src/shared/liveReducer'
import { outputPage } from '../src/main/web/pages'

describe('audience layout', () => {
  it('validates areas and keeps every preset on the screen', () => {
    expect(DEFAULT_SETTINGS.audienceLayout).toEqual(DEFAULT_AUDIENCE_LAYOUT)
    for (const p of TEXT_AREA_PRESETS) expect(p.box === null || isBox(p.box)).toBe(true)
    expect(validateSetting('audienceLayout', { textArea: { x: 5, y: 64, w: 90, h: 30 }, creditArea: null }).ok).toBe(true)
    expect(isAudienceLayout({ textArea: { x: 50, y: 0, w: 60, h: 20 }, creditArea: null })).toBe(false) // runs off the right edge
    expect(isAudienceLayout({ textArea: { x: 0, y: 0, w: 1, h: 20 }, creditArea: null })).toBe(false) // too small
    expect(isAudienceLayout({ textArea: null })).toBe(false)
  })
  it('keeps a dragged box on the screen, at a sensible size, on half percents', () => {
    expect(clampBox({ x: 95.3, y: -4, w: 20, h: 1 })).toEqual({ x: 80, y: 0, w: 20, h: 2 })
    expect(clampBox({ x: 10.26, y: 10.74, w: 140, h: 50 })).toEqual({ x: 0, y: 10.5, w: 100, h: 50 })
  })
  it('lets the logo be placed freely, within the screen', () => {
    const wm = { ...DEFAULT_SETTINGS.watermark, assetId: 3, enabled: true }
    expect(validateSetting('watermark', { ...wm, x: 40, y: 80 }).ok).toBe(true)
    expect(validateSetting('watermark', { ...wm, x: 140, y: 80 }).ok).toBe(false)
    expect(validateSetting('watermark', wm).ok).toBe(true) // corner placement still works
  })
  it('sends the layout to browser sources, and the OBS page places text and credit with it', () => {
    const layout = { textArea: { x: 5, y: 64, w: 90, h: 30 }, creditArea: { x: 10, y: 92, w: 80, h: 6 } }
    const o = buildBrowserOutput(reduceLive(initialLive, { type: 'goLive', slide: { id: 'a', text: 'x', background: '#000000' } }), { timers: {}, messages: [], props: [], revision: 0 },
      { transitionType: 'cut', transitionMs: 0, width: 1920, height: 1080, layout })
    expect(o.layout).toEqual(layout)
    const page = outputPage('n')
    expect(page).toContain('layoutA.textArea')
    expect(page).toContain('layoutA.creditArea')
  })
})
