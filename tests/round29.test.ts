import { describe, expect, it } from 'vitest'
import { join } from 'path'
import { APP_NAME, legacyDataFolder } from '../src/shared/appName'
import { ART_STYLES, CUEDECK_COLORS, isArtSpec } from '../src/shared/design'
import { MOTION_LOOPS, motionHtml, motionLayers } from '../src/shared/motionLoops'
import { APPEARANCES, BRAND_WORD_COLORS, styleVars } from '../src/shared/appearance'
import { CUEDECK_ICON_SVG, CUEDECK_ICON_URI } from '../src/shared/brand'
import { remotePage } from '../src/main/web/pages'

describe('the name CueDeck', () => {
  it('keeps using the folder of the earlier name, so nobody loses their library', () => {
    const has = (files: string[]) => (p: string) => files.includes(p)
    const ad = '/appdata'
    expect(APP_NAME).toBe('CueDeck')
    expect(legacyDataFolder(ad, has([join(ad, 'Worship Presenter', 'library.db')]))).toBe(join(ad, 'Worship Presenter'))
    expect(legacyDataFolder(ad, has([join(ad, 'worship-presenter', 'library.db')]))).toBe(join(ad, 'worship-presenter'))
    // Once CueDeck has a library of its own, that one wins; a fresh computer gets the CueDeck folder.
    expect(legacyDataFolder(ad, has([join(ad, 'CueDeck', 'library.db'), join(ad, 'Worship Presenter', 'library.db')]))).toBeNull()
    expect(legacyDataFolder(ad, has([]))).toBeNull()
  })
  it('shows CueDeck on the phone remote, with its icon', () => {
    const html = remotePage('n0nce', '')
    expect(html).toContain('<title>CueDeck remote</title>')
    expect(html).toContain(CUEDECK_ICON_URI)
    expect(html).not.toMatch(/Shepherd/)
    expect(Buffer.from(CUEDECK_ICON_URI.split(',')[1], 'base64').toString()).toBe(CUEDECK_ICON_SVG)
  })
})

describe('logo colours follow the theme', () => {
  it('dark words on the light theme, light words on the dark ones', () => {
    for (const a of APPEARANCES) {
      const v = styleVars({ appearance: a.id, accentTheme: 'prism-slate', accentColor: '#4f7cff' } as never)
      const want = BRAND_WORD_COLORS[a.dark ? 'dark' : 'light']
      expect(v['--brand-cue']).toBe(want.cue)
      expect(v['--brand-deck']).toBe(want.deck)
    }
    expect(BRAND_WORD_COLORS.light).toEqual({ cue: '#0f141c', deck: '#1e88d9' })
    expect(BRAND_WORD_COLORS.dark).toEqual({ cue: '#ffffff', deck: '#a9bbd0' })
  })
})

describe('the CueDeck slide background', () => {
  it('is the first choice in Generate', () => {
    expect(ART_STYLES[0]).toEqual({ id: 'cuedeck', label: 'CueDeck' })
    expect(isArtSpec({ style: 'cuedeck', colors: CUEDECK_COLORS, seed: 1 })).toBe(true)
  })
  it('is a motion loop too (the first), with its three rings and a ripple', () => {
    expect(MOTION_LOOPS[0].id).toBe('cuedeck')
    const l = motionLayers('cuedeck')!
    expect(l.layers.filter((x) => x.includes('ml-breathe'))).toHaveLength(3)
    expect(l.layers.some((x) => x.includes('ml-ring'))).toBe(true)
    expect(motionHtml('cuedeck', true)).toContain('ml-still')
    expect(new Set(MOTION_LOOPS.map((m) => m.id)).size).toBe(MOTION_LOOPS.length)
  })
})
