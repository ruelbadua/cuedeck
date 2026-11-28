import { describe, expect, it } from 'vitest'
import { validateSetting } from '../src/shared/validate'
import { CAMERA_LAYOUTS, DEFAULT_CAMERA, DEFAULT_SCENE, cameraConstraints, cameraErrorMessage, cameraRects, isCameraScene, isCameraSettings, matchDevice, sceneUsesCamera, withLayout, type CameraScene } from '../src/shared/camera'

const scene = (o: Partial<CameraScene> = {}): CameraScene => ({ ...DEFAULT_SCENE, ...o })
const A = 16 / 9

describe('camera settings', () => {
  it('validates the defaults and rejects bad values', () => {
    expect(isCameraSettings(DEFAULT_CAMERA)).toBe(true)
    expect(isCameraSettings({ ...DEFAULT_CAMERA, fps: 200 })).toBe(false)
    expect(isCameraSettings({ ...DEFAULT_CAMERA, deviceId: 'a\nb' })).toBe(false)
    expect(isCameraSettings({ ...DEFAULT_CAMERA, width: 100 })).toBe(false)
    expect(isCameraSettings({ ...DEFAULT_CAMERA, stream: { ...DEFAULT_SCENE, layout: 'wild' } })).toBe(false)
    expect(isCameraSettings({ ...DEFAULT_CAMERA, mirror: 'yes' })).toBe(false)
    expect(isCameraScene(scene({ size: 90 }))).toBe(false)
    expect(isCameraScene(scene({ ratio: 10 }))).toBe(false)
    expect(isCameraScene(scene({ corner: 'middle' as never }))).toBe(false)
  })
  it('every layout has a label, and only "off" does not use the camera', () => {
    expect(CAMERA_LAYOUTS.map((l) => l.layout)).toEqual(['off', 'full', 'pip', 'split', 'lower'])
    expect(CAMERA_LAYOUTS.filter((l) => sceneUsesCamera(scene({ layout: l.layout }))).map((l) => l.layout)).toEqual(['full', 'pip', 'split', 'lower'])
  })
  it('changing the layout keeps the rest of the scene, and only for the chosen target', () => {
    const c = { ...DEFAULT_CAMERA, stream: scene({ corner: 'tl', size: 35 }), screen: scene({ ratio: 60 }) }
    const s = withLayout(c, 'stream', 'pip')
    expect(s.stream).toMatchObject({ layout: 'pip', corner: 'tl', size: 35 })
    expect(s.screen).toEqual(c.screen)
    const b = withLayout(c, 'both', 'split')
    expect(b.screen).toMatchObject({ layout: 'split', ratio: 60 })
    expect(b.stream.layout).toBe('split')
    expect(withLayout(c, 'screen', 'full').stream).toEqual(c.stream)
  })
})

describe('where the camera and the slides go', () => {
  it('off: slides fill the screen, no camera', () => {
    expect(cameraRects(scene(), A)).toMatchObject({ camera: null, slides: { x: 0, y: 0, w: 100, h: 100 }, slidesVisible: true, lowerThird: false })
  })
  it('camera only hides the slides; words over camera hides them but shows their words', () => {
    expect(cameraRects(scene({ layout: 'full' }), A)).toMatchObject({ camera: { w: 100, h: 100 }, slidesVisible: false, lowerThird: false })
    expect(cameraRects(scene({ layout: 'lower' }), A)).toMatchObject({ camera: { w: 100, h: 100 }, slidesVisible: false, lowerThird: true })
  })
  it('corner: a small 16:9 picture with equal pixel margins in each corner, always on screen', () => {
    for (const corner of ['tl', 'tr', 'bl', 'br'] as const) {
      const r = cameraRects(scene({ layout: 'pip', corner, size: 30 }), A)
      const c = r.camera!
      expect(c.w).toBe(30)
      expect(c.h).toBeCloseTo(30 * A * 9 / 16, 5) // 30% of the width at 16:9 = this share of the height
      expect(c.x).toBeGreaterThanOrEqual(0); expect(c.y).toBeGreaterThanOrEqual(0)
      expect(c.x + c.w).toBeLessThanOrEqual(100.0001); expect(c.y + c.h).toBeLessThanOrEqual(100.0001)
      expect(r.slidesVisible).toBe(true)
      expect(r.rounded).toBe(true)
    }
    const br = cameraRects(scene({ layout: 'pip', corner: 'br', size: 30 }), A).camera!
    const tl = cameraRects(scene({ layout: 'pip', corner: 'tl', size: 30 }), A).camera!
    expect(br.x).toBeGreaterThan(50); expect(br.y).toBeGreaterThan(50)
    expect(tl.x).toBeLessThan(10); expect(tl.y).toBeLessThan(10)
    // equal margin in pixels on a 1920x1080 output: x margin% * 19.2 == y margin% * 10.8
    expect(tl.x * 19.2).toBeCloseTo(tl.y * 10.8, 3)
  })
  it('a 4:3 projector still gives a 16:9 camera picture', () => {
    const c = cameraRects(scene({ layout: 'pip', size: 30 }), 4 / 3).camera!
    expect((c.w / 100) * 4 / ((c.h / 100) * 3)).toBeCloseTo(16 / 9, 3) // width px / height px
  })
  it('side by side: camera and slides share the width with no gap or overlap', () => {
    const right = cameraRects(scene({ layout: 'split', side: 'right', ratio: 40 }), A)
    expect(right.camera).toEqual({ x: 60, y: 0, w: 40, h: 100 })
    expect(right.slides).toEqual({ x: 0, y: 0, w: 60, h: 100 })
    const left = cameraRects(scene({ layout: 'split', side: 'left', ratio: 30 }), A)
    expect(left.camera).toEqual({ x: 0, y: 0, w: 30, h: 100 })
    expect(left.slides).toEqual({ x: 30, y: 0, w: 70, h: 100 })
  })
  it('a nonsense aspect ratio falls back to 16:9 instead of producing broken boxes', () => {
    expect(cameraRects(scene({ layout: 'pip' }), 0).camera!.h).toBeGreaterThan(0)
    expect(cameraRects(scene({ layout: 'pip' }), NaN).camera!.h).toBeGreaterThan(0)
  })
})

describe('asking the browser for the camera', () => {
  it('never asks for sound, and asks for the exact camera chosen', () => {
    const c = cameraConstraints({ deviceId: 'abc', width: 1280, height: 720, fps: 30 })
    expect(c.audio).toBe(false)
    expect(c.video).toEqual({ deviceId: { exact: 'abc' }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } })
  })
  it('no camera chosen means the default one; relaxed drops size and rate but keeps the device', () => {
    expect(cameraConstraints({ deviceId: '', width: 1280, height: 720, fps: 30 }).video.deviceId).toBeUndefined()
    expect(cameraConstraints({ deviceId: 'abc', width: 1280, height: 720, fps: 30 }, true).video).toEqual({ deviceId: { exact: 'abc' } })
  })
  it('explains each failure in plain words', () => {
    expect(cameraErrorMessage('NotAllowedError')).toMatch(/Privacy/)
    expect(cameraErrorMessage('NotFoundError', 'Logitech C920')).toMatch(/Logitech C920.*not found/)
    expect(cameraErrorMessage('NotReadableError')).toMatch(/another program/)
    expect(cameraErrorMessage('OverconstrainedError')).toMatch(/smaller size/)
    expect(cameraErrorMessage('Weird')).toMatch(/\(Weird\)/)
    expect(cameraErrorMessage(undefined)).toMatch(/could not be opened/)
  })
  it('finds a replugged camera by name when its id changed, and never guesses a different one', () => {
    const devices = [{ deviceId: 'new1', label: 'USB Capture HDMI' }, { deviceId: 'x2', label: 'Built-in camera' }]
    expect(matchDevice(devices, { deviceId: 'x2', deviceLabel: 'Built-in camera' })?.deviceId).toBe('x2')
    expect(matchDevice(devices, { deviceId: 'old', deviceLabel: 'USB Capture HDMI' })?.deviceId).toBe('new1')
    expect(matchDevice(devices, { deviceId: 'old', deviceLabel: 'Some other camera' })).toBeNull()
    expect(matchDevice(devices, { deviceId: '', deviceLabel: '' })).toBeNull()
  })
})

describe('camera in the settings store', () => {
  it('is accepted when valid and rejected with a message when not', () => {
    expect(validateSetting('camera', DEFAULT_CAMERA).ok).toBe(true)
    const bad = validateSetting('camera', { ...DEFAULT_CAMERA, fps: 500 })
    expect(bad.ok).toBe(false)
  })
})
