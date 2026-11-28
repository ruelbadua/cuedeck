import { create } from 'zustand'
import { initialAudio, type AudioBinState, type AudioRequest } from '@shared/audioBin'
import type { NetworkInfo } from '@shared/remote'
import { initialRecord, type RecordStatus } from '@shared/record'
import { initialStream, type StreamStatus } from '@shared/stream'
import { useOperator } from './store'

interface ControlStore {
  audio: AudioBinState
  stream: StreamStatus
  record: RecordStatus
  defaultRecordFolder: string
  keyInfo: { hasKey: boolean; persistent: boolean }
  network: NetworkInfo | null
  ffmpeg: { found: boolean; path: string | null } | null
  devices: string[]
  init: () => Promise<void>
  audioRequest: (r: AudioRequest) => Promise<void>
  streamStart: () => Promise<void>
  streamStop: () => Promise<void>
  recordStart: () => Promise<void>
  recordStop: () => Promise<void>
  recordReveal: () => Promise<void>
  chooseRecordFolder: () => Promise<string | null>
  setStreamKey: (key: string | null) => Promise<void>
  refreshNetwork: () => Promise<void>
  refreshFfmpeg: () => Promise<void>
  refreshDevices: () => Promise<void>
  regeneratePin: () => Promise<void>
  regenerateKey: () => Promise<void>
}

const notice = (e: unknown): void => useOperator.getState().setNotice((e as Error).message)

export const useControl = create<ControlStore>((set) => ({
  audio: initialAudio,
  stream: initialStream,
  record: initialRecord,
  defaultRecordFolder: '',
  keyInfo: { hasKey: false, persistent: true },
  network: null,
  ffmpeg: null,
  devices: [],
  init: async () => {
    window.api.audio.onState((audio) => set({ audio }))
    window.api.stream.onStatus((stream) => set({ stream }))
    window.api.record.onStatus((record) => set({ record }))
    const [audio, stream, keyInfo, record, defaultRecordFolder] = await Promise.all([window.api.audio.state(), window.api.stream.status(), window.api.stream.keyInfo(), window.api.record.status(), window.api.record.defaultFolder()])
    set({ audio, stream, keyInfo, record, defaultRecordFolder })
  },
  audioRequest: async (r) => { try { await window.api.audio.request(r) } catch (e) { notice(e) } },
  streamStart: async () => { try { await window.api.stream.start() } catch (e) { notice(e) } },
  streamStop: async () => { try { await window.api.stream.stop() } catch (e) { notice(e) } },
  recordStart: async () => { try { await window.api.record.start() } catch (e) { notice(e) } },
  recordStop: async () => { try { await window.api.record.stop() } catch (e) { notice(e) } },
  recordReveal: async () => { try { await window.api.record.reveal() } catch (e) { notice(e) } },
  chooseRecordFolder: async () => { try { return await window.api.record.chooseFolder() } catch (e) { notice(e); return null } },
  setStreamKey: async (key) => { try { set({ keyInfo: await window.api.stream.setKey(key) }) } catch (e) { notice(e) } },
  refreshNetwork: async () => { try { set({ network: await window.api.network.info() }) } catch (e) { notice(e) } },
  refreshFfmpeg: async () => { try { set({ ffmpeg: await window.api.stream.ffmpeg() }) } catch (e) { notice(e) } },
  refreshDevices: async () => { try { set({ devices: await window.api.stream.audioDevices() }) } catch (e) { notice(e) } },
  regeneratePin: async () => { try { set({ network: await window.api.network.regeneratePin() }) } catch (e) { notice(e) } },
  regenerateKey: async () => { try { set({ network: await window.api.network.regenerateKey() }) } catch (e) { notice(e) } }
}))
