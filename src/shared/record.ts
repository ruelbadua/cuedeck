import { audioInputArgs, classifyFailure, type Platform, type Progress, type VideoEncoder } from './stream'

// Recording the live output to a file on this computer. Everything here is pure; the process handling is in main/recordController.ts.

export type RecordQuality = 'high' | 'standard' | 'small'
export interface RecordSettings {
  folder: string // '' = the "CueDeck Recordings" folder inside the Videos folder
  width: number
  height: number
  fps: number
  quality: RecordQuality
  encoder: VideoEncoder
}
export const DEFAULT_RECORD: RecordSettings = { folder: '', width: 1920, height: 1080, fps: 30, quality: 'standard', encoder: 'libx264' }

export const QUALITY_LABEL: Record<RecordQuality, string> = { high: 'High (large files)', standard: 'Standard', small: 'Small files' }
const CRF: Record<RecordQuality, number> = { high: 19, standard: 23, small: 28 }

const int = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max

export function isRecordSettings(x: unknown): x is RecordSettings {
  if (typeof x !== 'object' || x === null) return false
  const r = x as Record<string, unknown>
  return typeof r.folder === 'string' && r.folder.length <= 400 && !/[\u0000-\u001f\u007f]/.test(r.folder) &&
    int(r.width, 320, 3840) && int(r.height, 180, 2160) && (r.width as number) % 2 === 0 && (r.height as number) % 2 === 0 && int(r.fps, 10, 60) &&
    (r.quality === 'high' || r.quality === 'standard' || r.quality === 'small') &&
    ['libx264', 'h264_nvenc', 'h264_qsv', 'h264_amf'].includes(r.encoder as string)
}

/** CueDeck-2026-11-18-1030.mkv, or -2, -3… when that name is taken (two recordings in one minute). */
export function recordFileName(date: Date, taken: (name: string) => boolean): string {
  const p = (n: number): string => String(n).padStart(2, '0')
  const base = `CueDeck-${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}`
  let name = `${base}.mkv`
  for (let i = 2; taken(name) && i < 1000; i++) name = `${base}-${i}.mkv`
  return name
}

/** Matroska keeps everything recorded so far if the computer loses power or the app crashes; MP4 would not. */
export function buildRecordArgs(rec: RecordSettings, audioDevice: string, platform: Platform, outFile: string): string[] {
  const crf = CRF[rec.quality]
  const video = rec.encoder === 'libx264'
    ? ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', String(crf)]
    : rec.encoder === 'h264_nvenc' ? ['-c:v', 'h264_nvenc', '-preset', 'p4', '-rc', 'vbr', '-cq', String(crf + 3)]
      : rec.encoder === 'h264_qsv' ? ['-c:v', 'h264_qsv', '-global_quality', String(crf)]
        : ['-c:v', 'h264_amf', '-quality', 'balanced', '-rc', 'cqp', '-qp_i', String(crf), '-qp_p', String(crf)]
  return [
    '-hide_banner', '-loglevel', 'info', '-stats_period', '2', '-y',
    '-thread_queue_size', '64', '-use_wallclock_as_timestamps', '1',
    '-f', 'rawvideo', '-pix_fmt', 'bgra', '-video_size', `${rec.width}x${rec.height}`, '-framerate', String(rec.fps), '-i', 'pipe:0',
    ...audioInputArgs(audioDevice, platform),
    '-map', '0:v:0', '-map', '1:a:0',
    ...video, '-pix_fmt', 'yuv420p', '-r', String(rec.fps),
    '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2',
    '-f', 'matroska', outFile
  ]
}

/** A rough size for the warning before a long recording, in megabytes per minute. */
export function megabytesPerMinute(rec: RecordSettings): number {
  const base = rec.height >= 1080 ? 55 : rec.height >= 720 ? 28 : 14 // standard quality at 30 fps
  const q = rec.quality === 'high' ? 1.8 : rec.quality === 'small' ? 0.55 : 1
  return Math.round(base * q * (rec.fps / 30))
}
export const MIN_FREE_BYTES = 1024 ** 3 // 1 GB: refuse to start with less than this free

// ---------- Status ----------
export interface RecordStatus {
  state: 'idle' | 'starting' | 'recording' | 'stopping' | 'error'
  file: string | null // the file being written, or the last one that was saved
  startedAt: number | null
  sizeKb: number
  message: string | null
}
export const initialRecord: RecordStatus = { state: 'idle', file: null, startedAt: null, sizeKb: 0, message: null }
export const isRecording = (s: RecordStatus): boolean => s.state === 'starting' || s.state === 'recording' || s.state === 'stopping'

export type RecordEvent =
  | { type: 'start'; file: string }
  | { type: 'progress'; progress: Progress; now: number }
  | { type: 'stop' }
  | { type: 'exit'; stderr: string; stopping: boolean }
  | { type: 'fail'; message: string }

export function reduceRecord(s: RecordStatus, e: RecordEvent): RecordStatus {
  switch (e.type) {
    case 'start': return isRecording(s) ? s : { ...initialRecord, state: 'starting', file: e.file }
    case 'progress':
      if (s.state !== 'starting' && s.state !== 'recording') return s
      if (e.progress.frame < 1) return s
      return { ...s, state: 'recording', startedAt: s.startedAt ?? e.now, sizeKb: e.progress.sizeKb || s.sizeKb }
    case 'stop': return s.state === 'idle' || s.state === 'error' ? { ...s, state: 'idle', message: null } : { ...s, state: 'stopping' }
    case 'fail': return { ...initialRecord, file: s.file, state: 'error', message: e.message }
    case 'exit': {
      if (s.state === 'idle' || s.state === 'error') return s
      if (e.stopping || s.state === 'stopping') return { ...s, state: 'idle', message: null }
      // It stopped by itself. What was recorded so far is still in the file.
      const f = classifyFailure(e.stderr)
      const generic = f.message === 'The stream stopped unexpectedly.'
      return { ...s, state: 'error', message: `${generic ? 'The recording stopped unexpectedly.' : f.message} What was recorded up to then is saved.` }
    }
  }
}
