import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'fs'
import { join } from 'path'
import { MAX_ZOOM, NO_ZOOM, stepZoom, zoomPercent, zoomStepFrom } from '../src/shared/liveReducer'
import { DEFAULT_SETTINGS, validateSetting } from '../src/shared/validate'
import { ACCENT_THEMES, appearanceOf, resolveAccent } from '../src/shared/appearance'

const root = join(__dirname, '..')

describe('live zoom from 100% to 200% in 5% steps', () => {
  it('goes 100, 105, 110, 115, 120 … 200 and back', () => {
    const up: string[] = []
    let z = NO_ZOOM
    for (let i = 0; i < 25; i++) { z = stepZoom(z, 'in'); up.push(zoomPercent(z.scale)) }
    expect(up.slice(0, 4)).toEqual(['105%', '110%', '115%', '120%'])
    expect(up.at(-1)).toBe('200%')
    expect(new Set(up).size).toBe(20) // 105 … 200, then it stays at 200
    expect(MAX_ZOOM).toBe(2)
    expect(zoomStepFrom(2, -1)).toBe(1.95)
    expect(zoomStepFrom(1, -1)).toBe(1)
    expect(zoomStepFrom(1.15, 1)).toBe(1.2) // no floating-point drift
  })
})

describe('brand kit', () => {
  it('is the default look', () => {
    expect(DEFAULT_SETTINGS.appearance).toBe('night')
    expect(DEFAULT_SETTINGS.accentTheme).toBe('cuedeck')
    expect(appearanceOf('night').base).toEqual([15, 20, 28]) // App Night #0f141c
    expect(appearanceOf('night').muted).toEqual([169, 187, 208]) // Mist #a9bbd0
    const t = ACCENT_THEMES.find((a) => a.id === 'cuedeck')!
    expect([t.color, ...(t.stops ?? [])]).toEqual(['#1e88d9', '#3aa0ee', '#1768b4'])
    expect(resolveAccent({ appearance: 'night', accentTheme: 'cuedeck', accentColor: '#000000' }).stops).toHaveLength(2)
  })
  it('ships the favicons, installer icons and the splash', () => {
    for (const f of ['favicon.ico', 'favicon.svg', 'apple-touch-icon.png', 'site.webmanifest']) expect(existsSync(join(root, 'src/renderer/public', f))).toBe(true)
    const html = readFileSync(join(root, 'src/renderer/index.html'), 'utf8')
    expect(html).toContain('href="./favicon.svg"')
    expect(html).toContain('href="./favicon.ico"')
    for (const f of ['build/icon.png', 'build/icon.ico']) expect(existsSync(join(root, f))).toBe(true)
    const splash = readFileSync(join(root, 'src/main/splash.html'), 'utf8')
    expect(splash).not.toContain('<script')
    expect(splash).toContain('prefers-reduced-motion')
    expect(splash).toContain("default-src 'none'")
  })
  it('has a splash setting, on by default', () => {
    expect(DEFAULT_SETTINGS.splashScreen).toBe(true)
    expect(validateSetting('splashScreen', false).ok).toBe(true)
    expect(validateSetting('splashScreen', 'yes').ok).toBe(false)
  })
})
