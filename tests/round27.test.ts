import { describe, expect, it } from 'vitest'
import {
  AREA_PRESETS, DEFAULT_OUTPUT_MAPPING, DEFAULT_SCREEN_MAP, blendRamp, blendShare, blendedAspect, featherMasks, isArea, isOutputMapping,
  isPlain, isScreenMapping, maskLayers, sliceStart
} from '../src/shared/outputMap'
import { DEFAULT_KEY_STYLE, DEFAULT_OUTPUT2, OUTPUT2_LOOKS, isKeyLook, isKeyStyle, isOutput2Settings } from '../src/shared/output2'
import { DEFAULT_SETTINGS, validateSetting } from '../src/shared/validate'

const alphas = (g: string) => [...g.matchAll(/rgba\(0,0,0,([\d.]+)\)/g)].map((m) => Number(m[1]))

describe('edge blending', () => {
  it('splits one picture across two projectors with the overlap shared', () => {
    expect(blendShare(0)).toBeCloseTo(0.5)
    expect(blendShare(15)).toBeCloseTo(1 / 1.85)
    expect(blendedAspect(16 / 9, 15)).toBeCloseTo((16 / 9) * 1.85)
    // The right slice ends at the picture's right edge, and the two slices overlap by o of one projector.
    const s = blendShare(20)
    expect(sliceStart('right', 20) + s).toBeCloseTo(1)
    expect(s - sliceStart('right', 20)).toBeCloseTo(0.2 * s)
    expect(sliceStart('left', 20)).toBe(0)
    expect(sliceStart('whole', 20)).toBe(0)
  })
  it('fades each projector out across the overlap so the two add up to even light', () => {
    const g = 2.2
    const left = alphas(blendRamp('left', 15, g)), right = alphas(blendRamp('right', 15, g))
    expect(left[0]).toBe(1); expect(left.at(-1)).toBe(0)
    expect(right[0]).toBe(0); expect(right.at(-1)).toBe(1)
    // At every point of the overlap, the light (alpha^gamma) of the two projectors adds to 1.
    for (let i = 0; i < left.length; i++) expect(Math.pow(left[i], g) + Math.pow(right[i], g)).toBeCloseTo(1, 2)
    expect(blendRamp('left', 15, g)).toContain('85.00%')
    expect(blendRamp('right', 15, g)).toContain('15.00%')
  })
})

describe('masks', () => {
  it('builds only the layers that are needed', () => {
    const blend = DEFAULT_OUTPUT_MAPPING.blend
    expect(maskLayers(DEFAULT_SCREEN_MAP, 'whole', blend, null)).toEqual([])
    expect(featherMasks(0)).toEqual([])
    expect(featherMasks(10)).toHaveLength(2)
    const pic = { ...DEFAULT_SCREEN_MAP, mask: 'image' as const, maskAssetId: 4, feather: 5 }
    const layers = maskLayers(pic, 'left', blend, 'media://asset/4')
    expect(layers).toHaveLength(4)
    expect(layers.at(-1)).toBe('url("media://asset/4")')
    // A picture mask with no picture chosen yet draws nothing.
    expect(maskLayers({ ...pic, feather: 0 }, 'whole', blend, null)).toEqual([])
  })
  it('knows when a screen is drawn exactly as before', () => {
    expect(isPlain(DEFAULT_SCREEN_MAP)).toBe(true)
    expect(isPlain({ ...DEFAULT_SCREEN_MAP, radius: 30 })).toBe(true) // a corner size only matters with rounded corners
    expect(isPlain({ ...DEFAULT_SCREEN_MAP, flipH: true })).toBe(false)
    expect(isPlain({ ...DEFAULT_SCREEN_MAP, area: { x: 0, y: 50, w: 100, h: 50 } })).toBe(false)
  })
})

describe('validation', () => {
  it('accepts sensible mappings and refuses broken ones', () => {
    expect(isOutputMapping(DEFAULT_OUTPUT_MAPPING)).toBe(true)
    for (const p of AREA_PRESETS) expect(isArea(p.area)).toBe(true)
    expect(isArea({ x: 60, y: 0, w: 50, h: 100 })).toBe(false) // runs off the screen
    expect(isArea({ x: 0, y: 0, w: 0, h: 100 })).toBe(false)
    expect(isScreenMapping({ ...DEFAULT_SCREEN_MAP, mask: 'star' })).toBe(false)
    expect(isScreenMapping({ ...DEFAULT_SCREEN_MAP, maskAssetId: -1 })).toBe(false)
    expect(isScreenMapping({ ...DEFAULT_SCREEN_MAP, feather: 30 })).toBe(false)
    expect(isOutputMapping({ ...DEFAULT_OUTPUT_MAPPING, blend: { on: true, overlap: 50, gamma: 2 } })).toBe(false)
    expect(isOutputMapping({ ...DEFAULT_OUTPUT_MAPPING, blend: { on: true, overlap: 20, gamma: 0.5 } })).toBe(false)
    expect(DEFAULT_SETTINGS.outputMapping).toEqual(DEFAULT_OUTPUT_MAPPING)
    expect(validateSetting('outputMapping', DEFAULT_OUTPUT_MAPPING).ok).toBe(true)
    expect(validateSetting('outputMapping', { audience: {} }).ok).toBe(false)
  })
})

describe('fill and key', () => {
  it('offers fill, key and both side by side for a vision mixer', () => {
    expect(OUTPUT2_LOOKS.map((l) => l.id)).toEqual(expect.arrayContaining(['fill', 'key', 'keyFill']))
    expect(isKeyLook('fill')).toBe(true); expect(isKeyLook('keyFill')).toBe(true); expect(isKeyLook('words')).toBe(false)
  })
  it('checks the key style, and older settings without one still load', () => {
    expect(isKeyStyle(DEFAULT_KEY_STYLE)).toBe(true)
    expect(isKeyStyle({ ...DEFAULT_KEY_STYLE, layout: 'top' })).toBe(false)
    expect(isKeyStyle({ ...DEFAULT_KEY_STYLE, size: 20 })).toBe(false)
    expect(isOutput2Settings(DEFAULT_OUTPUT2)).toBe(true)
    expect(isOutput2Settings({ ...DEFAULT_OUTPUT2, look: 'keyFill', key: DEFAULT_KEY_STYLE })).toBe(true)
    expect(isOutput2Settings({ ...DEFAULT_OUTPUT2, look: 'key', key: { layout: 'lower' } })).toBe(false)
  })
})
