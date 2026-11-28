import { useEffect } from 'react'
import { usbStep, type PtzCommand } from '@shared/ptz'
import { DEFAULT_PTZ } from '@shared/camera'
import { useOperator } from '../operator/store'

type Range = { min: number; max: number; step?: number }
type PtzCaps = { pan?: Range; tilt?: Range; zoom?: Range }
type PtzValues = { pan?: number; tilt?: number; zoom?: number }

let track: MediaStreamTrack | null = null
let opening: Promise<MediaStreamTrack | null> | null = null
let move: ReturnType<typeof setInterval> | null = null
let zoom: ReturnType<typeof setInterval> | null = null
let idle: ReturnType<typeof setTimeout> | null = null
const notice = (m: string) => useOperator.getState().setNotice(m)

/** The camera, opened with permission to move it. Kept open briefly after the last command, then let go. */
async function cameraTrack(): Promise<MediaStreamTrack | null> {
  if (track && track.readyState === 'live') return track
  if (opening) return opening
  const cam = useOperator.getState().settings.camera
  const video = { ...(cam.deviceId ? { deviceId: { exact: cam.deviceId } } : {}), pan: true, tilt: true, zoom: true } as MediaTrackConstraints
  opening = navigator.mediaDevices.getUserMedia({ video, audio: false })
    .then((s) => { track = s.getVideoTracks()[0] ?? null; return track })
    .catch((e: Error) => { notice(`The camera could not be moved: ${e.message}`); return null })
    .finally(() => { opening = null })
  return opening
}
function release(): void {
  if (idle) clearTimeout(idle)
  idle = setTimeout(() => { track?.stop(); track = null }, 30_000)
}
const caps = (t: MediaStreamTrack): PtzCaps => (t.getCapabilities?.() ?? {}) as PtzCaps
const now = (t: MediaStreamTrack): PtzValues => t.getSettings() as PtzValues
const apply = (t: MediaStreamTrack, v: PtzValues) => t.applyConstraints({ advanced: [v as MediaTrackConstraintSet] }).catch(() => undefined)
const clampTo = (r: Range, v: number) => Math.min(r.max, Math.max(r.min, v))

/** Carries out one PTZ command on a USB camera through the browser (UVC pan, tilt and zoom). */
export async function runUsbPtz(cmd: PtzCommand, speed: number): Promise<void> {
  if ((cmd.op === 'move' && cmd.dir === 'stop') || (cmd.op === 'zoom' && cmd.dir === 'stop')) {
    if (cmd.op === 'move' && move) { clearInterval(move); move = null }
    if (cmd.op === 'zoom' && zoom) { clearInterval(zoom); zoom = null }
    release()
    return
  }
  const t = await cameraTrack()
  if (!t) return
  const c = caps(t)
  if (!c.pan && !c.tilt && !c.zoom) { notice('This camera cannot be moved from the computer. Use a PTZ camera, or set it up as a network (VISCA) camera.'); return }
  if (idle) clearTimeout(idle)
  if (cmd.op === 'move') {
    if (move) clearInterval(move)
    const step = usbStep(cmd.dir, speed)
    const tick = () => {
      const v = now(t), next: PtzValues = {}
      if (c.pan && step.pan) next.pan = clampTo(c.pan, (v.pan ?? 0) + step.pan * (c.pan.max - c.pan.min) / 120)
      if (c.tilt && step.tilt) next.tilt = clampTo(c.tilt, (v.tilt ?? 0) + step.tilt * (c.tilt.max - c.tilt.min) / 120)
      void apply(t, next)
    }
    tick(); move = setInterval(tick, 100)
  } else if (cmd.op === 'zoom') {
    if (zoom) clearInterval(zoom)
    if (!c.zoom) return
    const dir = cmd.dir === 'in' ? 1 : -1
    const tick = () => { void apply(t, { zoom: clampTo(c.zoom!, (now(t).zoom ?? c.zoom!.min) + dir * (c.zoom!.max - c.zoom!.min) / 60 * Math.max(1, speed / 8)) }) }
    tick(); zoom = setInterval(tick, 100)
  } else if (cmd.op === 'home') {
    await apply(t, { ...(c.pan ? { pan: clampTo(c.pan, 0) } : {}), ...(c.tilt ? { tilt: clampTo(c.tilt, 0) } : {}), ...(c.zoom ? { zoom: c.zoom.min } : {}) })
    release()
  } else {
    const op = useOperator.getState()
    const cam = op.settings.camera
    const ptz = cam.ptz ?? DEFAULT_PTZ
    if (cmd.action === 'save') {
      const v = now(t)
      const usb = { pan: v.pan ?? 0, tilt: v.tilt ?? 0, zoom: v.zoom ?? 0 }
      await op.saveSetting('camera', { ...cam, ptz: { ...ptz, presets: ptz.presets.map((p) => (p.slot === cmd.slot ? { ...p, usb } : p)) } })
    } else {
      const p = ptz.presets.find((x) => x.slot === cmd.slot)?.usb
      if (p) await apply(t, { ...(c.pan ? { pan: p.pan } : {}), ...(c.tilt ? { tilt: p.tilt } : {}), ...(c.zoom ? { zoom: p.zoom } : {}) })
      else notice('That position has not been saved for this camera yet.')
    }
    release()
  }
}

/** Mounted once in the operator window: the main process (phone, macros) asks it to move a USB camera. */
export function usePtzUsb(): void {
  useEffect(() => window.api.ptz.onUsb(({ cmd, speed }) => { void runUsbPtz(cmd, speed) }), [])
}
