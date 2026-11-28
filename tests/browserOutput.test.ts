import { describe, expect, it } from 'vitest'
import { buildBrowserOutput, lyricsOf } from '../src/shared/browserOutput'
import { DEFAULT_FORMAT } from '../src/shared/format'
import { reduceLive } from '../src/shared/liveReducer'
import type { LiveState, MessageDef, OverlayState, Slide } from '../src/shared/types'

const idle: LiveState = { current: null, black: false, textCleared: false, bgCleared: false, frozen: null, testPattern: false, cut: false, build: 0, zoom: { scale: 1, x: 50, y: 50 }, rehearsal: false, revision: 0 }
const overlay: OverlayState = { timers: {}, messages: [], props: [], revision: 0 }
const slide: Slide = { id: 's', text: 'Amazing grace\nhow sweet the sound', background: '#102030', label: 'Verse 1' }
const opts = { transitionType: 'fade' as const, transitionMs: 400, width: 1920, height: 1080 }
const msgDef = (target: MessageDef['target']): MessageDef => ({ id: 'm', name: 'M', text: 'Hello', target, position: 'lower', autoHideSec: 0, scroll: false, fontScale: 100, color: '#fff', background: '#000', opacity: 60 })

describe('browser output', () => {
  it('shows the words of the live slide and its section label', () => {
    const live = reduceLive(idle, { type: 'goLive', slide })
    const out = buildBrowserOutput(live, overlay, opts)
    expect(out.lyrics).toBe('Amazing grace\nhow sweet the sound')
    expect(out.label).toBe('Verse 1')
    expect(out.frame.background).toBe('#102030')
    expect(out.transition).toEqual({ type: 'fade', ms: 400, cut: false })
  })
  it('captions go quiet on black, clear text, and the test pattern', () => {
    const live = reduceLive(idle, { type: 'goLive', slide })
    expect(buildBrowserOutput(live, overlay, opts)).not.toHaveProperty('zoom')
    const zoomed = buildBrowserOutput(reduceLive(live, { type: 'zoom', scale: 2, x: 25, y: 75 }), overlay, opts)
    expect(zoomed.zoom).toEqual({ scale: 2, x: 25, y: 75 })
    expect(buildBrowserOutput(reduceLive(reduceLive(live, { type: 'zoom', scale: 2, x: 25, y: 75 }), { type: 'testPattern' }), overlay, opts)).not.toHaveProperty('zoom')
    expect(buildBrowserOutput(reduceLive(live, { type: 'black' }), overlay, opts).lyrics).toBe('')
    expect(buildBrowserOutput(reduceLive(live, { type: 'clearText' }), overlay, opts).lyrics).toBe('')
    expect(buildBrowserOutput(reduceLive(live, { type: 'testPattern' }), overlay, opts).lyrics).toBe('')
  })
  it('freeze keeps the frozen words even after the operator moves on', () => {
    const a = reduceLive(idle, { type: 'goLive', slide })
    const frozen = reduceLive(a, { type: 'freeze' })
    const moved = reduceLive(frozen, { type: 'goLive', slide: { ...slide, id: 't', text: 'Next verse' } })
    expect(buildBrowserOutput(moved, overlay, opts).lyrics).toBe('Amazing grace\nhow sweet the sound')
  })
  it('presentation boxes: only text boxes count as lyrics', () => {
    const el = (id: string, kind: 'text' | 'image', text: string) => ({ id, kind, x: 0, y: 0, w: 10, h: 10, text, format: null, assetId: null, fit: 'cover' as const })
    const frame = { text: '', background: '#000', format: DEFAULT_FORMAT, media: null, black: false, test: false, build: 0, transition: null, elements: [el('a', 'text', 'Title'), el('b', 'image', ''), el('c', 'text', 'Body')] }
    expect(lyricsOf(frame)).toBe('Title\nBody')
  })
  it('stage-only messages never reach the browser output', () => {
    const shown = (target: MessageDef['target']): OverlayState => ({ ...overlay, messages: [{ key: 'k', def: msgDef(target), shownAt: 1, hideAt: null }] })
    expect(buildBrowserOutput(idle, shown('stage'), opts).messages).toHaveLength(0)
    expect(buildBrowserOutput(idle, shown('both'), opts).messages).toHaveLength(1)
    expect(buildBrowserOutput(idle, shown('audience'), opts).messages[0].text).toBe('Hello')
  })
  it('revision changes when either live state or overlays change', () => {
    const a = buildBrowserOutput(idle, overlay, opts).revision
    const b = buildBrowserOutput(reduceLive(idle, { type: 'black' }), overlay, opts).revision
    const c = buildBrowserOutput(idle, { ...overlay, revision: 1 }, opts).revision
    expect(new Set([a, b, c]).size).toBe(3)
  })
})

import { browserMediaOf, mediaSignature } from '../src/shared/browserOutput'
import type { MediaState } from '../src/shared/types'
const vid = (o: Partial<MediaState> = {}): MediaState => ({ asset: { id: 9, kind: 'video', title: 'Intro' }, playing: true, volume: 1, muted: false, loop: false, seek: null, positionMs: 1234.6, durationMs: 60000, status: 'playing', error: null, ...o })

describe('full-screen video in browser sources', () => {
  it('a playing video is described by asset, play state, loop and position', () => {
    expect(browserMediaOf(vid())).toEqual({ assetId: 9, playing: true, loop: false, positionMs: 1235, seekToken: 0 })
  })
  it('music has no picture, and nothing loaded means nothing to show', () => {
    expect(browserMediaOf(vid({ asset: { id: 3, kind: 'audio', title: 'Song' } }))).toBeNull()
    expect(browserMediaOf(vid({ asset: null }))).toBeNull()
    expect(browserMediaOf(null)).toBeNull()
  })
  it('a finished or failed video is not playing', () => {
    expect(browserMediaOf(vid({ status: 'ended' }))?.playing).toBe(false)
    expect(browserMediaOf(vid({ status: 'error' }))?.playing).toBe(false)
    expect(browserMediaOf(vid({ playing: false, status: 'paused' }))?.playing).toBe(false)
  })
  it('the signature ignores the moving position but notices pause, loop, a new video and a seek', () => {
    const base = mediaSignature(browserMediaOf(vid()))
    expect(mediaSignature(browserMediaOf(vid({ positionMs: 50000 })))).toBe(base)
    expect(mediaSignature(browserMediaOf(vid({ playing: false })))).not.toBe(base)
    expect(mediaSignature(browserMediaOf(vid({ loop: true })))).not.toBe(base)
    expect(mediaSignature(browserMediaOf(vid({ asset: { id: 10, kind: 'video', title: 'B' } })))).not.toBe(base)
    expect(mediaSignature(browserMediaOf(vid({ seek: { ms: 5000, token: 1 } })))).not.toBe(base)
    expect(mediaSignature(null)).toBe('')
  })
  it('the output snapshot carries it', () => {
    const live = reduceLive(idle, { type: 'goLive', slide })
    expect(buildBrowserOutput(live, overlay, { ...opts, media: vid() }).media?.assetId).toBe(9)
    expect(buildBrowserOutput(live, overlay, opts).media).toBeNull()
  })
})

import { browserCameraOf } from '../src/shared/browserOutput'
import { DEFAULT_CAMERA, DEFAULT_SCENE } from '../src/shared/camera'
describe('camera in the stream output', () => {
  const cam = { ...DEFAULT_CAMERA, deviceId: 'cam1', deviceLabel: 'Capture card', stream: { ...DEFAULT_SCENE, layout: 'pip' as const } }
  it('absent when the stream shows slides only, even if a camera is chosen', () => {
    expect(browserCameraOf(DEFAULT_CAMERA, 1280, 720)).toBeNull()
    expect(browserCameraOf({ ...cam, stream: DEFAULT_SCENE }, 1280, 720)).toBeNull()
    expect(browserCameraOf(null, 1280, 720)).toBeNull()
  })
  it('uses the stream scene (not the projector scene) and the output shape', () => {
    const c = browserCameraOf({ ...cam, screen: { ...DEFAULT_SCENE, layout: 'full' } }, 1920, 1080)!
    expect(c).toMatchObject({ deviceId: 'cam1', deviceLabel: 'Capture card', width: 1280, height: 720, fps: 30, mirror: false })
    expect(c.rects.camera).not.toBeNull()
    expect(c.rects.slidesVisible).toBe(true) // corner layout keeps the slides
  })
  it('rides along in the snapshot', () => {
    const live = reduceLive(idle, { type: 'goLive', slide })
    expect(buildBrowserOutput(live, overlay, { ...opts, camera: cam }).camera?.deviceId).toBe('cam1')
    expect(buildBrowserOutput(live, overlay, opts).camera).toBeNull()
  })
})
