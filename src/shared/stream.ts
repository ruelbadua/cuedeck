// Live streaming to an RTMP(S) ingest (YouTube, Facebook, Twitch, Resi or any other service that gives you an RTMP address).
// Everything here is pure so it can be tested without ffmpeg, a network, or a stream key.

export type StreamPresetId = 'youtube' | 'facebook' | 'twitch' | 'resi' | 'srt' | 'custom'
export type VideoEncoder = 'libx264' | 'h264_nvenc' | 'h264_qsv' | 'h264_amf'

export const STREAM_PRESETS: { id: StreamPresetId; label: string; url: string; hint: string }[] = [
  { id: 'youtube', label: 'YouTube Live', url: 'rtmp://a.rtmp.youtube.com/live2', hint: 'Paste the stream key from YouTube Studio → Go live → Stream.' },
  { id: 'facebook', label: 'Facebook Live', url: 'rtmps://live-api-s.facebook.com:443/rtmp/', hint: 'Use the persistent stream key from Facebook Live Producer.' },
  { id: 'twitch', label: 'Twitch', url: 'rtmp://live.twitch.tv/app', hint: 'Use your primary stream key from the Twitch dashboard.' },
  { id: 'resi', label: 'Resi', url: '', hint: 'Paste the RTMP address and key that Resi gives you for this encoder or event.' },
  { id: 'srt', label: 'SRT receiver', url: '', hint: 'Enter srt://address:port. A stream id from the receiver goes in the key box; a passphrase can be added to the address as ?passphrase=….' },
  { id: 'custom', label: 'Other RTMP service', url: '', hint: 'Paste the RTMP address, and the key if it is separate.' }
]

export interface StreamSettings {
  preset: StreamPresetId
  url: string // ingest address, without the key
  width: number
  height: number
  fps: number
  videoKbps: number
  audioKbps: number
  audioDevice: string // '' = send silence (the stream still works, but the congregation online hears nothing)
  encoder: VideoEncoder
  ffmpegPath: string // '' = use the copy that ships with the app, then the one on PATH
  extras?: StreamDestination[] // more places to send the same stream (their keys are kept encrypted, like the main key)
}

/** Another place the same picture and sound go: YouTube and Facebook at once, or an SRT receiver. */
export interface StreamDestination {
  id: string // a1..a9: names the encrypted key
  label: string
  url: string // rtmp://, rtmps:// or srt://host:port
  enabled: boolean
}
export const MAX_EXTRA_DESTINATIONS = 3
export const isDestinationId = (x: unknown): x is string => typeof x === 'string' && /^a[1-9]$/.test(x)

export function isStreamDestination(x: unknown): x is StreamDestination {
  if (typeof x !== 'object' || x === null) return false
  const d = x as Record<string, unknown>
  return isDestinationId(d.id) && typeof d.label === 'string' && d.label.length <= 40 && !/[\u0000-\u001f\u007f]/.test(d.label) &&
    (d.url === '' || isValidIngestUrl(d.url)) && typeof d.enabled === 'boolean'
}

export const DEFAULT_STREAM: StreamSettings = {
  preset: 'youtube', url: 'rtmp://a.rtmp.youtube.com/live2', width: 1280, height: 720, fps: 30, videoKbps: 3000, audioKbps: 128,
  audioDevice: '', encoder: 'libx264', ffmpegPath: ''
}

const int = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max
const hasControl = (s: string): boolean => /[\u0000-\u001f\u007f\s"'`\\]/.test(s)

/** rtmp:// or rtmps:// with a host, or srt://host:port (with optional ?streamid=…&passphrase=…). No spaces, quotes or control characters. */
export function isValidIngestUrl(url: unknown): url is string {
  if (typeof url !== 'string' || url.length === 0 || url.length > 400 || hasControl(url)) return false
  if (/^srt:/i.test(url)) {
    const s = /^srt:\/\/([^/:?#]+):(\d{1,5})\/?(\?[^#]*)?$/i.exec(url)
    return !!s && Number(s[2]) >= 1 && Number(s[2]) <= 65535
  }
  const m = /^rtmps?:\/\/([^/:?#]+)(:\d{1,5})?(\/.*)?$/i.exec(url)
  if (!m) return false
  const port = m[2] ? Number(m[2].slice(1)) : 1935
  return port >= 1 && port <= 65535
}

/** Keys are letters, digits and the few symbols services use (Facebook adds a query string). No spaces or quotes. */
export function isValidStreamKey(key: unknown): key is string {
  return typeof key === 'string' && key.length >= 1 && key.length <= 400 && !hasControl(key)
}

export function isStreamSettings(x: unknown): x is StreamSettings {
  if (typeof x !== 'object' || x === null) return false
  const s = x as Record<string, unknown>
  return STREAM_PRESETS.some((p) => p.id === s.preset) &&
    (s.url === '' || isValidIngestUrl(s.url)) &&
    int(s.width, 320, 3840) && int(s.height, 180, 2160) && (s.width as number) % 2 === 0 && (s.height as number) % 2 === 0 &&
    int(s.fps, 10, 60) && int(s.videoKbps, 300, 20000) && int(s.audioKbps, 32, 320) &&
    typeof s.audioDevice === 'string' && s.audioDevice.length <= 200 && !/[\u0000-\u001f\u007f"]/.test(s.audioDevice) &&
    ['libx264', 'h264_nvenc', 'h264_qsv', 'h264_amf'].includes(s.encoder as string) &&
    typeof s.ffmpegPath === 'string' && s.ffmpegPath.length <= 400 && !/[\u0000-\u001f\u007f]/.test(s.ffmpegPath) &&
    (s.extras === undefined || (Array.isArray(s.extras) && s.extras.length <= MAX_EXTRA_DESTINATIONS && s.extras.every(isStreamDestination) &&
      new Set(s.extras.map((d) => (d as StreamDestination).id)).size === s.extras.length))
}

export const isSrt = (url: string): boolean => /^srt:/i.test(url)

/** The full destination. A key is appended to the address, unless the address already contains it. */
export function destinationUrl(url: string, key: string): string {
  if (!key) return url
  // SRT carries the key as its stream id.
  if (isSrt(url)) return /[?&]streamid=/i.test(url) ? url : `${url}${url.includes('?') ? '&' : '?'}streamid=${encodeURIComponent(key)}`
  if (url.includes('?') && key.startsWith('?')) return url + key
  return `${url.replace(/\/+$/, '')}/${key.replace(/^\/+/, '')}`
}

export type Platform = 'win32' | 'darwin' | 'linux'

export function audioInputArgs(device: string, platform: Platform): string[] {
  if (!device) return ['-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100']
  const common = ['-thread_queue_size', '512']
  if (platform === 'win32') return [...common, '-f', 'dshow', '-i', `audio=${device}`]
  if (platform === 'darwin') return [...common, '-f', 'avfoundation', '-i', `:${device}`]
  return [...common, '-f', 'pulse', '-i', device]
}

/**
 * The ffmpeg command line (an argument list, never a shell string). Video arrives as raw BGRA frames on stdin.
 * The result is H.264 + AAC in FLV, which every RTMP service accepts.
 */
export function buildFfmpegArgs(cfg: StreamSettings, key: string, platform: Platform, extra: { url: string; key: string }[] = []): string[] {
  const gop = String(cfg.fps * 2) // a keyframe every two seconds, as YouTube and Facebook ask
  const video = videoEncoderArgs(cfg.encoder)
  return [
    '-hide_banner', '-loglevel', 'info', '-stats_period', '2',
    '-thread_queue_size', '64', '-use_wallclock_as_timestamps', '1',
    '-f', 'rawvideo', '-pix_fmt', 'bgra', '-video_size', `${cfg.width}x${cfg.height}`, '-framerate', String(cfg.fps), '-i', 'pipe:0',
    ...audioInputArgs(cfg.audioDevice, platform),
    '-map', '0:v:0', '-map', '1:a:0',
    ...video,
    '-pix_fmt', 'yuv420p', '-r', String(cfg.fps), '-g', gop, '-keyint_min', gop,
    '-b:v', `${cfg.videoKbps}k`, '-maxrate', `${cfg.videoKbps}k`, '-bufsize', `${cfg.videoKbps * 2}k`,
    '-c:a', 'aac', '-b:a', `${cfg.audioKbps}k`, '-ar', '44100', '-ac', '2',
    ...outputArgs([{ url: cfg.url, key }, ...extra])
  ]
}

/** Characters the tee muxer reads as separators; an address or key with one cannot be sent to several places. */
export const isTeeSafe = (s: string): boolean => !/[|[\]]/.test(s)

/**
 * Where the encoded stream goes. One destination: FLV for RTMP, MPEG-TS for SRT. Several: the tee muxer, so the picture is
 * encoded once. The main destination stops the stream when it fails (and the reconnect logic takes over); an extra one that
 * fails is dropped and the others carry on.
 */
export function outputArgs(dest: { url: string; key: string }[]): string[] {
  const fmt = (url: string) => (isSrt(url) ? 'mpegts' : 'flv')
  if (dest.length === 1) return ['-f', fmt(dest[0].url), destinationUrl(dest[0].url, dest[0].key)]
  const slaves = dest.map((d, i) => `[f=${fmt(d.url)}:onfail=${i === 0 ? 'abort' : 'ignore'}]${destinationUrl(d.url, d.key)}`)
  return ['-flags', '+global_header', '-f', 'tee', slaves.join('|')]
}

/** Encoder name and its speed/quality options, shared by streaming and the system check. */
export function videoEncoderArgs(encoder: VideoEncoder): string[] {
  return encoder === 'libx264'
    ? ['-c:v', 'libx264', '-preset', 'veryfast', '-profile:v', 'high']
    : encoder === 'h264_nvenc' ? ['-c:v', 'h264_nvenc', '-preset', 'p4', '-rc', 'cbr']
      : encoder === 'h264_qsv' ? ['-c:v', 'h264_qsv', '-preset', 'veryfast']
        : ['-c:v', 'h264_amf', '-quality', 'speed', '-rc', 'cbr']
}

/** Lists audio devices (Windows). The result is read from ffmpeg's stderr with parseDshowAudioDevices. */
export const listAudioDevicesArgs = (): string[] => ['-hide_banner', '-list_devices', 'true', '-f', 'dshow', '-i', 'dummy']

export function parseDshowAudioDevices(stderr: string): string[] {
  const out: string[] = []
  let inAudio = false
  for (const line of stderr.split(/\r?\n/)) {
    if (/DirectShow audio devices/i.test(line)) { inAudio = true; continue }
    if (/DirectShow video devices/i.test(line)) { inAudio = false; continue }
    const m = /"([^"]+)"(?:\s+\(audio\))?\s*$/.exec(line)
    if (m && !/Alternative name/i.test(line)) {
      // Newer builds label each device "(audio)"/"(video)" in one list; older ones use two headed lists.
      if (/\(audio\)\s*$/.test(line) || (inAudio && !/\(video\)\s*$/.test(line))) out.push(m[1])
    }
  }
  return [...new Set(out)]
}

// ---------- Progress and errors ----------
export interface Progress { frame: number; fps: number; bitrateKbps: number; speed: number; dropped: number; sizeKb: number }

export function parseProgress(line: string): Progress | null {
  if (!/\bframe=\s*\d+/.test(line)) return null
  const num = (name: string): number => {
    const m = new RegExp(`\\b${name}=\\s*([0-9.]+)`).exec(line)
    return m ? Number(m[1]) : 0
  }
  return { frame: num('frame'), fps: num('fps'), bitrateKbps: num('bitrate'), speed: num('speed'), dropped: num('drop'), sizeKb: sizeKbOf(line) }
}

/** `size=  1024KiB`, `size=512kB`, `size=3MiB` (newer and older ffmpeg spell the unit differently). */
function sizeKbOf(line: string): number {
  const m = /\bsize=\s*([0-9.]+)\s*(B|kB|KiB|MB|MiB|GB|GiB)\b/.exec(line)
  if (!m) return 0
  const n = Number(m[1])
  switch (m[2]) {
    case 'B': return n / 1024
    case 'kB': case 'KiB': return n
    case 'MB': case 'MiB': return n * 1024
    default: return n * 1024 * 1024
  }
}

export interface StreamFailure { message: string; fatal: boolean }

/** Turns ffmpeg's last words into something an operator can act on. `fatal` means retrying cannot help. */
export function classifyFailure(stderr: string): StreamFailure {
  const t = stderr.slice(-4000)
  const rules: [RegExp, StreamFailure][] = [
    [/No space left|ENOSPC|disk full|not enough space/i,
      { message: 'The disk is full.', fatal: true }],
    [/spawn .*(ENOENT|EACCES|EPERM)|ENOENT|EACCES/i,
      { message: 'ffmpeg could not be started. Check its location in the streaming settings.', fatal: true }],
    [/Unknown encoder|Encoder not found|Error selecting an encoder|Error while opening encoder|Error creating a MFX session|Cannot load (nvcuda|libcuda)|No NVENC capable devices|Failed to .* (nvenc|qsv|amf)/i,
      { message: 'This computer could not start the chosen video encoder. Switch the encoder to “Software (x264)” in the streaming settings.', fatal: true }],
    // The picture comes in through a pipe, so an input that cannot be opened is always the audio device.
    [/Could not find audio (only )?device|Error opening input|Could not run graph/i,
      { message: 'The audio device could not be opened. Choose another one in the streaming settings, or pick “No audio”.', fatal: true }],
    [/403 Forbidden|Server returned 4\d\d|Handshake.*failed|rejected|Invalid stream key|stream key|Unauthorized|RTMP_Connect.*failed.*auth/i,
      { message: 'The service refused the stream. Check the stream key (it may have expired or been reset) and that your event is ready to receive video.', fatal: true }],
    [/Cannot open connection|Connection refused|Connection timed out|Network is unreachable|No route to host|Failed to resolve|Name or service not known|getaddrinfo|Could not resolve/i,
      { message: 'Could not reach the streaming service. Check this computer’s internet connection and the address.', fatal: false }],
    [/Broken pipe|Connection reset|I\/O error|Input\/output error|Error writing trailer|av_interleaved_write_frame/i,
      { message: 'The connection to the streaming service dropped.', fatal: false }]
  ]
  for (const [re, f] of rules) if (re.test(t)) return f
  return { message: 'The stream stopped unexpectedly.', fatal: false }
}

/** Removes the stream key (and the ingest path it is appended to) from text that may be logged or shown. */
export function redactKey(text: string, key: string): string {
  let out = text
  if (key) out = out.split(key).join('••••')
  // Also mask anything that looks like an rtmp(s) address's final path segment, in case the key was pasted inside the address.
  return out.replace(/(rtmps?:\/\/[^\s/|]+\/[^\s/|]*\/)[^\s|\]]+/gi, '$1••••').replace(/(streamid|passphrase)=[^&\s|\]]+/gi, '$1=••••')
}

export const MAX_RECONNECTS = 5
export const backoffMs = (attempt: number): number => Math.min(30_000, 2000 * 2 ** Math.max(0, attempt - 1))

// ---------- Status ----------
export interface StreamStatus {
  state: 'idle' | 'starting' | 'live' | 'reconnecting' | 'stopping' | 'error'
  startedAt: number | null // when the stream first went live (kept across reconnects)
  fps: number
  bitrateKbps: number
  speed: number
  dropped: number
  attempt: number
  retryInMs: number | null
  message: string | null
  warning?: string | null // the stream is live, but something needs a look (an extra destination failed)
}
export const initialStream: StreamStatus = { state: 'idle', startedAt: null, fps: 0, bitrateKbps: 0, speed: 0, dropped: 0, attempt: 0, retryInMs: null, message: null }

export type StreamEvent =
  | { type: 'start' }
  | { type: 'progress'; progress: Progress; now: number }
  | { type: 'exit'; stderr: string; stopping: boolean }
  | { type: 'stop' }
  | { type: 'fail'; message: string }
  | { type: 'warn'; message: string }

export const isActive = (s: StreamStatus): boolean => s.state === 'starting' || s.state === 'live' || s.state === 'reconnecting' || s.state === 'stopping'

export function reduceStream(s: StreamStatus, e: StreamEvent): StreamStatus {
  switch (e.type) {
    case 'start':
      return isActive(s) ? s : { ...initialStream, state: 'starting' }
    case 'progress':
      if (s.state !== 'starting' && s.state !== 'reconnecting' && s.state !== 'live') return s
      if (e.progress.frame < 1) return s
      return {
        ...s, state: 'live', startedAt: s.startedAt ?? e.now, fps: e.progress.fps, bitrateKbps: e.progress.bitrateKbps, speed: e.progress.speed,
        dropped: e.progress.dropped, attempt: 0, retryInMs: null, message: null
      }
    case 'stop':
      return s.state === 'idle' || s.state === 'error' ? { ...initialStream } : { ...s, state: 'stopping', retryInMs: null }
    case 'fail':
      return { ...initialStream, state: 'error', message: e.message }
    case 'warn':
      return isActive(s) ? { ...s, warning: s.warning ? `${s.warning} ${e.message}` : e.message } : s
    case 'exit': {
      if (e.stopping || s.state === 'stopping') return { ...initialStream }
      if (s.state === 'idle' || s.state === 'error') return s
      const f = classifyFailure(e.stderr)
      if (f.fatal) return { ...initialStream, state: 'error', message: f.message }
      const attempt = s.attempt + 1
      if (attempt > MAX_RECONNECTS) return { ...initialStream, state: 'error', message: `${f.message} Gave up after ${MAX_RECONNECTS} attempts to reconnect.` }
      return { ...s, state: 'reconnecting', attempt, retryInMs: backoffMs(attempt), fps: 0, bitrateKbps: 0, speed: 0, message: f.message, warning: null }
    }
  }
}

// ---------- Frame pacer ----------
/**
 * The offscreen page only paints when something changes, but the encoder needs a steady stream of frames.
 * The pacer remembers the latest frame and hands it out at a fixed rate, skipping a tick when the encoder is behind.
 */
export class FramePacer {
  private latest: Uint8Array | null = null
  private timer: ReturnType<typeof setInterval> | null = null
  sent = 0
  skipped = 0
  constructor(
    private fps: number,
    private write: (frame: Uint8Array) => boolean, // returns false when the encoder cannot take more right now
    private schedule: (fn: () => void, ms: number) => ReturnType<typeof setInterval> = setInterval,
    private cancel: (t: ReturnType<typeof setInterval>) => void = clearInterval
  ) {}
  push(frame: Uint8Array): void { this.latest = frame }
  get running(): boolean { return this.timer !== null }
  start(): void {
    if (this.timer) return
    this.timer = this.schedule(() => {
      if (!this.latest) return
      if (this.write(this.latest)) this.sent++
      else this.skipped++
    }, Math.round(1000 / this.fps))
  }
  stop(): void {
    if (this.timer) this.cancel(this.timer)
    this.timer = null
    this.latest = null
  }
}
