import { createContext, useContext, useEffect, useRef, useState } from 'react'
import type { CameraSettings } from '@shared/camera'
import type { CameraInput } from '@shared/types'
import { CameraVideo, useCameraStream } from './CameraLayer'

/**
 * Whether this window plays a camera object's own sound: only the main audience screen does (never the operator's previews or
 * the second screen, so the sound is never doubled), through the media output chosen in Settings, and only while not muted.
 */
export interface OutputSound { play: boolean; muted: boolean; sink: string }
export const OutputSoundContext = createContext<OutputSound>({ play: false, muted: true, sink: '' })

/** The microphone of the same physical camera (same group), when it has one. */
async function cameraMicId(videoDeviceId: string, label: string): Promise<string | null> {
  const all = await navigator.mediaDevices.enumerateDevices()
  const cam = all.find((d) => d.kind === 'videoinput' && (d.deviceId === videoDeviceId || (label && d.label === label)))
  if (!cam?.groupId) return null
  return all.find((d) => d.kind === 'audioinput' && d.groupId === cam.groupId && d.deviceId !== 'default' && d.deviceId !== 'communications')?.deviceId ?? null
}

function CameraSound({ input, sound }: { input: CameraInput; sound: OutputSound }) {
  const ref = useRef<HTMLAudioElement>(null)
  const on = sound.play && !sound.muted
  useEffect(() => {
    if (!on || !navigator.mediaDevices?.getUserMedia) return
    let stream: MediaStream | null = null, cancelled = false
    void (async () => {
      const mic = await cameraMicId(input.deviceId, input.deviceLabel)
      if (!mic || cancelled) return
      const s = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: mic }, echoCancellation: false, noiseSuppression: false, autoGainControl: false }, video: false })
      if (cancelled) { s.getTracks().forEach((t) => t.stop()); return }
      stream = s
      const a = ref.current
      if (!a) return
      a.srcObject = s
      const sink = a as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }
      if (sound.sink && sink.setSinkId) await sink.setSinkId(sound.sink).catch(() => undefined)
      await a.play().catch(() => undefined)
    })().catch(() => undefined)
    return () => { cancelled = true; stream?.getTracks().forEach((t) => t.stop()); if (ref.current) ref.current.srcObject = null }
  }, [on, input.deviceId, input.deviceLabel, sound.sink])
  return on ? <audio ref={ref} hidden /> : null
}

/**
 * The live camera (a video input) inside an object on a slide: the camera chosen for this object, or else the one in Settings.
 * The operator's thumbnails only show a label, so the camera is opened by the audience screen alone.
 */
export function LiveInput({ still, w, h, input }: { still: boolean; w?: number; h?: number; input?: CameraInput }) {
  const [cam, setCam] = useState<CameraSettings | null>(null)
  const sound = useContext(OutputSoundContext)
  useEffect(() => { if (!still) void window.api.settings.get().then((s) => setCam(s.camera)) }, [still])
  const base = cam ?? { deviceId: '', deviceLabel: '', width: 1280, height: 720, fps: 30, mirror: false }
  const wanted = input ? { ...base, deviceId: input.deviceId, deviceLabel: input.deviceLabel } : base
  const { stream, error } = useCameraStream(wanted, !still && cam !== null)
  if (still || !stream) {
    return (
      <div style={{ width: '100%', height: '100%', background: '#0b1220', color: '#94a3b8', display: 'grid', placeItems: 'center', fontSize: Math.max(12, (h ?? 720) * 0.04), textAlign: 'center', padding: '4%', boxSizing: 'border-box' }}>
        {still ? `Camera${input?.label ? ` · ${input.label}` : input?.deviceLabel ? ` · ${input.deviceLabel}` : ''}` : error ?? 'Opening the camera…'}
      </div>
    )
  }
  void w
  return <>
    <CameraVideo stream={stream} mirror={input?.mirror ?? cam?.mirror ?? false} fit="cover" />
    {input?.audio && <CameraSound input={input} sound={sound} />}
  </>
}
