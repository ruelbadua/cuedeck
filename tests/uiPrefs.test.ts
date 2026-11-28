import { describe, expect, it } from 'vitest'
import { DEFAULT_UI, isUiPrefs, normalizeUiPrefs, sidebarWidthOf, STRIP_IDS } from '../src/shared/uiPrefs'
import { validateSetting, DEFAULT_SETTINGS } from '../src/shared/validate'
import { gpuVendorOf, profileEffects, recommendations, shouldLighten, suggestedProfile, type Hardware, type PerfSample } from '../src/shared/performance'
import { countdownBackground } from '../src/shared/countdownFx'
import { isCountdown } from '../src/shared/validate'

describe('layout preferences', () => {
  it('fills in a damaged or old value', () => {
    expect(normalizeUiPrefs(undefined)).toEqual(DEFAULT_UI)
    const u = normalizeUiPrefs({ sidebarWidth: { playlists: 9999, songs: 'x', nope: 300 }, pager: { service: { x: 140, y: -3 }, songs: { x: 'a' } }, hidden: ['upNext', 'bogus', 'upNext'], strips: ['chat', 'chat', 'nope'], railWidth: 10,
      icons: { mode: 'function', custom: true, colors: { red: '#FF0000', blue: 'blue' } }, notes: [{ id: 'a', text: 'Hi', color: 'pink', x: 50, y: 50, w: 10, h: 9999 }, { id: 'a' }, { id: '../x' }], media: { view: 'list', sort: 'oldest', folders: ['/a', '/a', 5] } })
    expect(u.sidebarWidth).toEqual({ playlists: 560 })
    expect(u.pager).toEqual({ service: { x: 100, y: 0 } })
    expect(u.hidden).toEqual(['upNext'])
    expect(u.strips[0]).toBe('chat')
    expect([...u.strips].sort()).toEqual([...STRIP_IDS].sort())
    expect(u.railWidth).toBe(300)
    expect(u.icons).toEqual({ mode: 'function', custom: true, colors: { red: '#ff0000' } })
    expect(u.notes.map((n) => [n.id, n.w, n.h])).toEqual([['a', 180, 700]])
    expect(u.media).toEqual({ view: 'list', sort: 'oldest', folders: ['/a'] })
    expect(isUiPrefs(u)).toBe(true)
    expect(validateSetting('ui', u).ok).toBe(true)
    expect(validateSetting('ui', { ...u, hidden: ['bogus'] }).ok).toBe(false)
    expect(sidebarWidthOf(u, 'playlists')).toBe(560)
    expect(sidebarWidthOf(u, 'themes')).toBe(300)
    expect(DEFAULT_SETTINGS.ui).toEqual(DEFAULT_UI)
  })
})

describe('performance engine', () => {
  const hw = (p: Partial<Hardware> = {}): Hardware => ({ platform: 'win32', cpuModel: 'X', cores: 8, totalMemMB: 16384, gpuName: 'NVIDIA GeForce RTX 3060', gpuVendor: 'nvidia', gpuAccelerated: true, gpuEnabled: true, ...p })
  const s = (systemCpu: number, memUsedMB = 4000): PerfSample => ({ at: 0, systemCpu, appCpu: 5, memUsedMB, memTotalMB: 16384, appMemMB: 500, processes: 6 })
  const ctx = { livePreviews: true, reduceMotion: false, encoder: 'libx264', outputWidth: 1920, outputHeight: 1080, profile: 'auto' as const }
  it('picks a profile for the computer', () => {
    expect(suggestedProfile(hw())).toBe('quality')
    expect(suggestedProfile(hw({ cores: 6 }))).toBe('balanced')
    expect(suggestedProfile(hw({ cores: 4 }))).toBe('saver')
    expect(suggestedProfile(hw({ gpuAccelerated: false }))).toBe('saver')
    expect(profileEffects('saver')).toEqual({ livePreviews: false, reduceMotion: true })
  })
  it('knows graphics card makers', () => {
    expect(gpuVendorOf(0x10de, '')).toBe('nvidia')
    expect(gpuVendorOf(null, 'Intel(R) UHD Graphics 620')).toBe('intel')
    expect(gpuVendorOf(null, 'AMD Radeon RX 6600')).toBe('amd')
    expect(gpuVendorOf(null, 'Google SwiftShader')).toBe('none')
  })
  it('lightens only after half a minute of a very busy computer', () => {
    expect(shouldLighten([s(95), s(95), s(95), s(95), s(95)], true)).toBe(false)
    expect(shouldLighten(Array.from({ length: 6 }, () => s(92)), true)).toBe(true)
    expect(shouldLighten(Array.from({ length: 6 }, () => s(92)), false)).toBe(false)
    expect(shouldLighten(Array.from({ length: 6 }, () => s(60)), true)).toBe(false)
  })
  it('gives advice with something to do', () => {
    const r = recommendations(hw(), [s(20)], ctx)
    expect(r.map((x) => x.id)).toEqual(['encoder'])
    expect(r[0].action?.do).toEqual({ kind: 'encoder', encoder: 'h264_nvenc' })
    const busy = recommendations(hw({ cores: 4, gpuVendor: 'none', gpuName: '' }), [s(90), s(90), s(90, 15000)], { ...ctx, outputWidth: 3840, outputHeight: 2160 })
    expect(busy.map((x) => x.id)).toEqual(['busy', 'memory', 'output', 'previews'])
    expect(recommendations(hw({ gpuEnabled: false }), [s(10)], { ...ctx, encoder: 'h264_nvenc' }).map((x) => x.id)).toEqual(['gpu-off'])
    expect(recommendations(hw(), [s(10)], { ...ctx, encoder: 'h264_nvenc' })[0].level).toBe('good')
  })
})

describe('countdown backgrounds', () => {
  it('blends two or three colours, straight or round', () => {
    expect(countdownBackground({ bgColor: '#000000', bgColor2: null })).toBe('#000000')
    expect(countdownBackground({ bgColor: '#000000', bgColor2: '#ffffff' })).toBe('linear-gradient(135deg, #000000, #ffffff)')
    expect(countdownBackground({ bgColor: '#000000', bgColor2: '#ffffff', bgGradient: { type: 'radial', angle: 0, color3: '#ff0000' } })).toBe('radial-gradient(circle at 50% 45%, #000000, #ffffff, #ff0000)')
    const cd = DEFAULT_SETTINGS.countdown
    expect(isCountdown({ ...cd, bgGradient: { type: 'linear', angle: 90, color3: null, animate: true }, animation: 'neon' })).toBe(true)
    expect(isCountdown({ ...cd, bgCamera: { deviceId: 'abc', deviceLabel: 'Cam', label: 'Cam', audio: false } })).toBe(true)
    expect(isCountdown({ ...cd, bgGradient: { type: 'diagonal', angle: 90, color3: null, animate: true } })).toBe(false)
    expect(isCountdown({ ...cd, animation: 'spin' })).toBe(false)
  })
})
