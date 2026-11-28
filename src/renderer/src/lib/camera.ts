import { cameraConstraints, cameraErrorMessage, matchDevice, type CameraSettings } from '@shared/camera'

export interface CameraDevice { deviceId: string; label: string }

/** The cameras and capture cards this computer can see. Names are blank until the camera has been allowed once. */
export async function listCameras(): Promise<CameraDevice[]> {
  if (!navigator.mediaDevices?.enumerateDevices) return []
  const all = await navigator.mediaDevices.enumerateDevices()
  return all.filter((d) => d.kind === 'videoinput').map((d) => ({ deviceId: d.deviceId, label: d.label }))
}

type Wanted = Pick<CameraSettings, 'deviceId' | 'deviceLabel' | 'width' | 'height' | 'fps'>

/**
 * Opens the chosen camera (never the microphone). A camera that was unplugged and replugged can come back with a new id,
 * so it is found again by its name; a different camera is never used in its place. Errors are plain sentences.
 */
export async function openCamera(c: Wanted): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('This window cannot use a camera.')
  let deviceId = c.deviceId
  if (deviceId) {
    const devices = await listCameras()
    if (devices.length > 0 && devices.every((d) => d.label !== '')) { // names are known, so the saved camera can be checked
      const found = matchDevice(devices, c)
      if (!found) throw new Error(cameraErrorMessage('NotFoundError', c.deviceLabel))
      deviceId = found.deviceId
    }
  }
  try {
    return await navigator.mediaDevices.getUserMedia(cameraConstraints({ ...c, deviceId }))
  } catch (e) {
    const name = (e as { name?: string }).name
    if (name === 'OverconstrainedError') {
      try { return await navigator.mediaDevices.getUserMedia(cameraConstraints({ ...c, deviceId }, true)) } catch (e2) { throw new Error(cameraErrorMessage((e2 as { name?: string }).name, c.deviceLabel)) }
    }
    throw new Error(cameraErrorMessage(name, c.deviceLabel))
  }
}

/** Asks for permission once, so that camera names show up in the list, then lets the camera go again. */
export async function allowCameraAccess(): Promise<void> {
  const s = await openCamera({ deviceId: '', deviceLabel: '', width: 640, height: 480, fps: 15 })
  s.getTracks().forEach((t) => t.stop())
}
