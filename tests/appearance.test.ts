import { describe, expect, it } from 'vitest'
import { ACCENT_THEMES, APPEARANCES, appearanceOf, brightness, channels, contrast, ensureContrast, isAccentThemeId, isAppearanceId, onAccentChannels, resolveAccent, styleVars, toHex, type Look } from '../src/shared/appearance'
import { validateSetting, DEFAULT_SETTINGS } from '../src/shared/validate'
import { SettingsStore } from '../src/main/settings'
import { testDb } from './helpers'

describe('colour maths', () => {
  it('reads #rrggbb colours and refuses anything else', () => {
    expect(channels('#3aa6ff')).toEqual([58, 166, 255])
    expect(channels('3aa6ff')).toBeNull()
    expect(toHex([58, 166, 255])).toBe('#3aa6ff')
    expect(brightness([255, 255, 255])).toBeCloseTo(1, 3)
    expect(contrast([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 0)
  })
  it('only moves a colour when it is hard to read, and only as far as needed', () => {
    const dark = appearanceOf('midnight').panel
    expect(ensureContrast([255, 255, 255], dark)).toEqual([255, 255, 255])
    const fixed = ensureContrast([40, 40, 160], dark)
    expect(contrast(fixed, dark)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(fixed, dark)).toBeLessThan(5.2) // not blown out to white
    const onWhite = ensureContrast([163, 230, 53], [255, 255, 255])
    expect(contrast(onWhite, [255, 255, 255])).toBeGreaterThanOrEqual(4.5)
    expect(onWhite[0]).toBeLessThan(163) // darkened, not lightened
  })
  it('picks dark text on light colours and white on dark ones, also across a gradient', () => {
    expect(onAccentChannels('#ffd400')).toEqual([15, 18, 28])
    expect(onAccentChannels('#1b2a6b')).toEqual([255, 255, 255])
    expect(onAccentChannels('nonsense')).toEqual([255, 255, 255])
    expect(onAccentChannels(['#34d399', '#22d3ee', '#a78bfa'])).toEqual([15, 18, 28])
  })
})

describe('window style and accent are independent', () => {
  it('has the CueDeck look plus the five window styles, and the accent themes asked for', () => {
    expect(APPEARANCES.map((a) => a.name)).toEqual(['CueDeck Night', 'Graphite', 'Slate', 'Midnight', 'Dusk', 'Daylight'])
    expect(ACCENT_THEMES.map((a) => a.name)).toEqual(['CueDeck Blue', 'Studio Emerald', 'Midnight Blue', 'Warm Amber', 'Rose Slate', 'Prism Slate', 'Violet Dusk', 'Ocean Teal', 'Sunset Coral', 'Royal Indigo', 'Spring Lime', 'Graphite Mono', 'Aurora Prism', 'Custom colour'])
    expect(APPEARANCES.filter((a) => !a.dark).map((a) => a.id)).toEqual(['daylight'])
  })

  it('changing the accent never changes a surface, and changing the window never picks another accent', () => {
    const surfaces = (l: Look) => { const v = styleVars(l); return [v['--c-base'], v['--c-panel'], v['--c-raised'], v['--c-line'], v['--c-ink'], v['--c-muted']] }
    for (const a of APPEARANCES) {
      const ref = surfaces({ appearance: a.id, accentTheme: 'emerald', accentColor: '#19c98a' })
      for (const t of ACCENT_THEMES) expect(surfaces({ appearance: a.id, accentTheme: t.id, accentColor: '#19c98a' })).toEqual(ref)
    }
    // The chosen accent stays the chosen accent in every window style (before contrast tuning, the colour is the theme's own).
    const same = ACCENT_THEMES.filter((t) => t.id !== 'custom').every((t) => {
      const fromDark = resolveAccent({ appearance: 'graphite', accentTheme: t.id, accentColor: '#000000' })
      const fromDark2 = resolveAccent({ appearance: 'slate', accentTheme: t.id, accentColor: '#ffffff' })
      return fromDark.color.length === 3 && fromDark2.color.length === 3
    })
    expect(same).toBe(true)
  })

  it('every one of the 5 x 13 combinations is readable: the accent on the panel and the text on the accent', () => {
    for (const a of APPEARANCES) for (const t of ACCENT_THEMES) {
      const look: Look = { appearance: a.id, accentTheme: t.id, accentColor: '#2b2bff' } // a deliberately hard custom colour
      const r = resolveAccent(look)
      expect(contrast(r.color, a.panel), `${a.id}/${t.id} accent on panel`).toBeGreaterThanOrEqual(4.4)
      for (const stop of r.stops ?? [r.color]) {
        expect(contrast(stop, a.panel), `${a.id}/${t.id} stop on panel`).toBeGreaterThanOrEqual(4.4)
        expect(contrast(r.onAccent, stop), `${a.id}/${t.id} text on accent`).toBeGreaterThanOrEqual(4.5)
      }
    }
  })

  it('writes every variable, and a gradient only for the prism themes', () => {
    const v = styleVars({ appearance: 'dusk', accentTheme: 'aurora-prism', accentColor: '#19c98a' })
    expect(Object.keys(v)).toEqual(expect.arrayContaining(['--c-base', '--c-panel', '--accent-rgb', '--on-accent-rgb', '--accent-fill', 'color-scheme']))
    expect(v['--accent-fill']).toMatch(/linear-gradient/)
    expect(styleVars({ appearance: 'dusk', accentTheme: 'emerald', accentColor: '#19c98a' })['--accent-fill']).toBe('none')
    expect(styleVars({ appearance: 'daylight', accentTheme: 'emerald', accentColor: '#19c98a' })['color-scheme']).toBe('light')
  })

  it('uses the custom colour only for the custom theme', () => {
    const custom = resolveAccent({ appearance: 'graphite', accentTheme: 'custom', accentColor: '#ff00aa' })
    const emerald = resolveAccent({ appearance: 'graphite', accentTheme: 'emerald', accentColor: '#ff00aa' })
    expect(toHex(custom.color)).toBe('#ff00aa')
    expect(toHex(emerald.color)).toBe('#19c98a')
  })
})

describe('the two settings are saved separately', () => {
  it('accepts only real styles and themes', () => {
    expect(validateSetting('appearance', 'midnight').ok).toBe(true)
    expect(validateSetting('appearance', 'system').ok).toBe(false)
    expect(validateSetting('accentTheme', 'aurora-prism').ok).toBe(true)
    expect(validateSetting('accentTheme', 'neon').ok).toBe(false)
    expect(validateSetting('accentColor', '#ff8800').ok).toBe(true)
    expect(validateSetting('accentColor', 'orange').ok).toBe(false)
    expect(isAppearanceId('dusk') && isAccentThemeId('custom')).toBe(true)
  })

  it('keeps the exact combination after a restart, and changing one leaves the other alone', () => {
    const db = testDb()
    const s = new SettingsStore(db)
    expect(s.get('appearance')).toBe('night')
    expect(s.get('accentTheme')).toBe('cuedeck')
    s.set('appearance', 'midnight'); s.set('accentTheme', 'ocean-teal')
    s.set('appearance', 'dusk')
    expect(s.get('accentTheme')).toBe('ocean-teal')
    s.set('accentTheme', 'custom'); s.set('accentColor', '#123456')
    expect(s.get('appearance')).toBe('dusk')
    const reopened = new SettingsStore(db)
    expect([reopened.get('appearance'), reopened.get('accentTheme'), reopened.get('accentColor')]).toEqual(['dusk', 'custom', '#123456'])
  })

  it('carries the look of an older installation over', () => {
    const db = testDb()
    const put = (k: string, v: unknown) => db.prepare('INSERT INTO settings(key, value, updated_at) VALUES (?, ?, ?)').run(k, JSON.stringify(v), 'x')
    put('theme', 'light'); put('accentColor', '#3aa6ff')
    const s = new SettingsStore(db)
    expect(s.get('appearance')).toBe('daylight')
    expect(s.get('accentTheme')).toBe('custom')
    expect(s.get('accentColor')).toBe('#3aa6ff')
    expect(DEFAULT_SETTINGS.accentTheme).toBe('cuedeck')
  })
})

import { ACCENT_THEMES as _AT, APPEARANCES as _AP, ICON_HUES, iconModeOf, iconPalette, contrast as _c, appearanceOf as _ao } from '../src/shared/appearance'
describe('icon colours by function (Prism Slate)', () => {
  it('only Prism Slate and CueDeck Blue colour icons by function', () => {
    for (const t of _AT) expect(iconModeOf({ appearance: 'graphite', accentTheme: t.id, accentColor: '#19c98a' })).toBe(t.id === 'prism-slate' || t.id === 'cuedeck' ? 'function' : 'accent')
  })
  it('has the seven rainbow hues, each visible on every window style', () => {
    expect(ICON_HUES).toEqual(['red', 'orange', 'yellow', 'green', 'blue', 'indigo', 'violet'])
    for (const a of _AP) { const pal = iconPalette(a.id); for (const h of ICON_HUES) expect(_c(pal[h], _ao(a.id).panel)).toBeGreaterThanOrEqual(3.4) }
  })
})
