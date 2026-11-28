import { describe, expect, it } from 'vitest'
import { isMotionId, MOTION_CSS, MOTION_LOOPS, motionHtml, motionLayers } from '../src/shared/motionLoops'
import { parseBackgroundMedia } from '../src/shared/media'
import { mapSongMedia } from '../src/shared/backup'
import { outputPage } from '../src/main/web/pages'
import { song } from './helpers'

describe('built-in motion loops', () => {
  it('has 34 loops with unique ids and names', () => {
    expect(MOTION_LOOPS).toHaveLength(34)
    expect(new Set(MOTION_LOOPS.map((m) => m.id)).size).toBe(34)
    expect(new Set(MOTION_LOOPS.map((m) => m.name)).size).toBe(34)
  })
  it('builds every loop from known keyframes only, with no outside resources', () => {
    for (const m of MOTION_LOOPS) {
      const l = motionLayers(m.id)!
      expect(l.layers.length).toBeGreaterThan(0)
      const css = [l.root, ...l.layers].join(';')
      for (const name of css.match(/ml-[a-z0-9]+(?= \d)/g) ?? []) expect(MOTION_CSS).toContain(`@keyframes ${name}{`)
      expect(css).not.toMatch(/url\(|https?:|<|>|javascript/i)
    }
    expect(motionLayers('nope')).toBeNull()
    expect(motionHtml('aurora', true)).toContain('ml-still')
  })
  it('is a valid background that needs no file, survives validation and backups', () => {
    const bg = parseBackgroundMedia({ kind: 'motion', motion: 'sunset-horizon', assetId: 0, dim: 20, fit: 'cover' })
    expect(bg).toEqual({ assetId: 0, kind: 'motion', motion: 'sunset-horizon', dim: 20, fit: 'cover' })
    expect(parseBackgroundMedia({ kind: 'motion', motion: 'made-up', assetId: 0, dim: 20, fit: 'cover' })).toBeNull()
    expect(parseBackgroundMedia({ kind: 'image', assetId: 0, dim: 20, fit: 'cover' })).toBeNull() // files still need a real id
    const s = mapSongMedia(song({ backgroundMedia: bg }), () => null) // no media files on the new computer: the loop still comes across
    expect(s.backgroundMedia).toEqual(bg)
    expect(isMotionId('emerald-mesh')).toBe(true)
  })
  it('ships every loop to the OBS / vMix page without inline style attributes', () => {
    const page = outputPage('n0nce')
    expect(page).toContain('"cross-of-light"')
    expect(page).toContain('@keyframes ml-drift1')
    expect(page).not.toMatch(/style="/)
  })
})
