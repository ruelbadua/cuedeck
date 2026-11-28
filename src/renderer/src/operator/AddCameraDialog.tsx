import { useEffect, useState } from 'react'
import { Camera, FlipHorizontal2, Mic, MicOff, RefreshCw, Video } from 'lucide-react'
import { DEFAULT_FORMAT } from '@shared/format'
import type { CameraInput } from '@shared/types'
import { CameraVideo, useCameraStream } from '../components/CameraLayer'
import { allowCameraAccess, listCameras, type CameraDevice } from '../lib/camera'
import { Modal } from './Panels'
import { useAddTarget } from './addTarget'
import { appendToPresentation, cameraSlide } from './contentSlides'
import { usePresentations } from './presentationStore'
import { useOperator } from './store'

const field = 'w-full rounded-lg border border-line bg-base px-3 py-2 text-sm text-ink'

/** A labelled on/off switch. */
function Switch({ on, set, label, hint, disabled }: { on: boolean; set: (v: boolean) => void; label: string; hint: string; disabled?: boolean }) {
  return (
    <label className={`flex items-center gap-3 ${disabled ? 'opacity-45' : 'cursor-pointer'}`}>
      <span className="min-w-0 flex-1"><span className="block text-sm font-medium text-ink">{label}</span><span className="block text-xs text-muted">{hint}</span></span>
      <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => set(!on)}
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${on ? 'bg-preview' : 'bg-raised ring-1 ring-line'}`}>
        <span className={`absolute top-1 h-4 w-4 rounded-full shadow transition-all ${on ? 'left-6 bg-onaccent' : 'left-1 bg-muted'}`} />
      </button>
    </label>
  )
}

/**
 * Add camera: picks a webcam, USB camera or capture card, shows it live, and adds it to the service (as its own item) or to the
 * open presentation (as a full-screen camera slide). Its own sound can be turned on; it starts muted unless chosen otherwise.
 */
export function AddCameraDialog() {
  const setDialog = useOperator((s) => s.setDialog)
  const addPresentationItem = useOperator((s) => s.addPresentationItem)
  const saveSetting = useOperator((s) => s.saveSetting)
  const showInfo = useOperator((s) => s.showInfo)
  const target = useAddTarget((t) => t.target)
  const [devices, setDevices] = useState<CameraDevice[] | null>(null)
  const [deviceId, setDeviceId] = useState('')
  const [label, setLabel] = useState('')
  const [audio, setAudio] = useState(false)
  const [startMuted, setStartMuted] = useState(true)
  const [mirror, setMirror] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const refresh = async () => {
    try {
      let list = await listCameras()
      if (list.length && list.every((d) => !d.label)) { await allowCameraAccess().catch(() => undefined); list = await listCameras() } // names appear once allowed
      setDevices(list)
      setDeviceId((cur) => (list.some((d) => d.deviceId === cur) ? cur : list[0]?.deviceId ?? ''))
    } catch (e) { setError((e as Error).message); setDevices([]) }
  }
  useEffect(() => {
    void refresh()
    const onChange = () => void refresh() // newly connected cameras appear by themselves
    navigator.mediaDevices?.addEventListener?.('devicechange', onChange)
    return () => navigator.mediaDevices?.removeEventListener?.('devicechange', onChange)
  }, [])
  const device = devices?.find((d) => d.deviceId === deviceId)
  const { stream, error: camError } = useCameraStream({ deviceId, deviceLabel: device?.label ?? '', width: 640, height: 360, fps: 30 }, !!deviceId)
  const name = label.trim() || device?.label || 'Camera'

  const add = async () => {
    if (!device) return
    setBusy(true)
    try {
      const input: CameraInput = { deviceId: device.deviceId, deviceLabel: device.label, label: name.slice(0, 120), audio, ...(mirror ? { mirror } : {}) }
      if (audio) await saveSetting('cameraAudioMuted', startMuted)
      if (target === 'presentation') appendToPresentation([cameraSlide(input)])
      else {
        const made = await window.api.presentations.create({ title: name.slice(0, 120), category: 'other', isTemplate: false, background: '#000000', backgroundMedia: null, format: { ...DEFAULT_FORMAT }, slides: [cameraSlide(input)] })
        await usePresentations.getState().load()
        await addPresentationItem(made.id)
      }
      showInfo(`Added “${name}”${audio ? (startMuted ? ' (sound muted: turn it on with Camera sound in the control bar)' : ' with its sound on') : ''}`)
      setDialog(null)
    } catch (e) { setError((e as Error).message); setBusy(false) }
  }

  return (
    <Modal title="Add camera" width={560}>
      <div className="flex flex-col gap-4">
        <div className="relative aspect-video overflow-hidden rounded-xl border border-line bg-black">
          {stream
            ? <CameraVideo stream={stream} mirror={mirror} fit="cover" />
            : <div className="grid h-full place-items-center text-center text-xs text-muted"><span className="flex flex-col items-center gap-2"><Video size={28} aria-hidden />{devices === null ? 'Looking for cameras…' : devices.length === 0 ? 'No camera found. Plug one in; it appears here by itself.' : camError ?? 'Opening the camera…'}</span></div>}
          {stream && <span className="absolute left-2.5 top-2.5 flex items-center gap-1.5 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-white"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-live" /> Preview</span>}
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-ink">Camera</span>
          <div className="flex gap-2">
            <select value={deviceId} onChange={(e) => setDeviceId(e.target.value)} aria-label="Camera" className={field} disabled={!devices?.length}>
              {!devices?.length && <option value="">No camera found</option>}
              {devices?.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Camera ${i + 1}`}</option>)}
            </select>
            <button type="button" onClick={() => void refresh()} title="Look for cameras again" aria-label="Look for cameras again" className="grid w-10 shrink-0 place-items-center rounded-lg border border-line text-muted hover:text-ink"><RefreshCw size={15} /></button>
          </div>
          <p className="text-xs text-muted">Webcams, USB cameras and HDMI/USB capture cards. A network NDI camera can be used through the NDI Tools Webcam Input on this computer: choose the NDI source there, then pick the new virtual webcam here.</p>
        </div>
        <label className="flex flex-col gap-1.5"><span className="text-sm font-medium text-ink">Name</span>
          <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder={device?.label || 'Camera'} maxLength={120} className={field} />
        </label>
        <div className="flex flex-col gap-3 rounded-xl border border-line bg-raised/40 p-3">
          <Switch on={mirror} set={setMirror} label="Mirror the picture" hint="Flip left and right, like a mirror (handy for a presenter facing the camera)." />
          <Switch on={audio} set={setAudio} label="Use the camera’s sound" hint="Plays the camera’s own microphone on the audience screen’s sound output." />
          <Switch on={startMuted} set={setStartMuted} disabled={!audio} label="Start muted" hint="The sound stays off until you turn on Camera sound in the control bar." />
        </div>
        {error && <p role="alert" className="text-xs text-live">{error}</p>}
        <div className="flex items-center justify-between gap-2 border-t border-line pt-3">
          <span className="flex items-center gap-1.5 text-xs text-muted">{audio ? (startMuted ? <MicOff size={13} aria-hidden /> : <Mic size={13} aria-hidden />) : <Camera size={13} aria-hidden />}{target === 'presentation' ? 'Adds a camera slide to the presentation' : 'Adds the camera to the service'}{mirror && <FlipHorizontal2 size={13} aria-hidden className="ml-1" />}</span>
          <div className="flex gap-2">
            <button className="rounded-lg px-3 py-2 text-sm text-muted hover:text-ink" onClick={() => setDialog(null)}>Cancel</button>
            <button disabled={!device || busy} onClick={() => void add()} className="rounded-lg bg-preview px-4 py-2 text-sm font-semibold text-onaccent disabled:opacity-45">Add camera</button>
          </div>
        </div>
      </div>
    </Modal>
  )
}
