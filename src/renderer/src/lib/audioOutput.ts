import { useEffect, type RefObject } from 'react'

type Sinkable = HTMLMediaElement & { setSinkId?: (id: string) => Promise<void> }

/**
 * Sends a sound or video element to a chosen output (speakers, a USB sound card, the mixer). '' is the computer's default.
 * If the device is unplugged or refused, the sound stays on the default output rather than going silent; `onError` says why.
 */
export function useAudioOutput(ref: RefObject<HTMLMediaElement | null>, deviceId: string, onError?: (message: string) => void, deps: unknown[] = []): void {
  useEffect(() => {
    const el = ref.current as Sinkable | null
    if (!el || typeof el.setSinkId !== 'function') return
    el.setSinkId(deviceId).catch(() => {
      onError?.('The chosen sound output is not available, so the computer’s default output is used.')
      void el.setSinkId?.('').catch(() => undefined)
    })
  }, [deviceId, ...deps]) // eslint-disable-line react-hooks/exhaustive-deps
}

export interface AudioOutputDevice { deviceId: string; label: string }

/** The sound outputs this computer has. Names can be blank until the app has been allowed a microphone or camera. */
export async function listAudioOutputs(): Promise<AudioOutputDevice[]> {
  const all = (await navigator.mediaDevices?.enumerateDevices?.()) ?? []
  return all.filter((d) => d.kind === 'audiooutput' && d.deviceId !== 'default' && d.deviceId !== 'communications' && d.deviceId !== '').map((d) => ({ deviceId: d.deviceId, label: d.label }))
}
