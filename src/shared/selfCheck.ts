import { videoEncoderArgs, type StreamSettings, type VideoEncoder } from './stream'

// The "System check": tests what this computer can actually do before a service. Pure parts here; the process handling is in main/selfCheck.ts.

export type CheckStatus = 'ok' | 'warn' | 'fail' | 'info'
export interface CheckItem { id: string; label: string; status: CheckStatus; detail: string }

export function parseFfmpegVersion(output: string): string | null {
  const m = /ffmpeg version\s+(\S+)/i.exec(output)
  return m ? m[1].replace(/^n/, '') : null
}

/** Names from `ffmpeg -encoders`. */
export function parseEncoders(output: string): Set<string> {
  const out = new Set<string>()
  for (const line of output.split(/\r?\n/)) {
    const m = /^\s*[VAS][.A-Z]{5}\s+(\S+)/.exec(line)
    if (m) out.add(m[1])
  }
  return out
}

/** A few seconds of a moving test picture encoded with the chosen settings, thrown away. How fast it goes says whether a live stream would keep up. */
export function buildEncodeTestArgs(cfg: Pick<StreamSettings, 'width' | 'height' | 'fps' | 'videoKbps' | 'encoder'>, seconds = 5): string[] {
  return [
    '-hide_banner', '-loglevel', 'info', '-stats_period', '1',
    '-f', 'lavfi', '-i', `testsrc2=size=${cfg.width}x${cfg.height}:rate=${cfg.fps}`,
    '-t', String(seconds),
    ...videoEncoderArgs(cfg.encoder), '-pix_fmt', 'yuv420p', '-b:v', `${cfg.videoKbps}k`, '-maxrate', `${cfg.videoKbps}k`, '-bufsize', `${cfg.videoKbps * 2}k`,
    '-an', '-f', 'null', '-'
  ]
}

/** The encoding speed of the last progress line, e.g. 1.6 means 1.6 times faster than real time. Null if none was printed. */
export function parseFinalSpeed(stderr: string): number | null {
  const all = [...stderr.matchAll(/\bspeed=\s*([0-9.]+)x/g)]
  return all.length > 0 ? Number(all[all.length - 1][1]) : null
}

/** Live video needs at least 1.0x, and some room to spare for the page drawing, the audio, and the rest of the computer. */
export function judgeSpeed(speed: number | null, what: string): CheckItem {
  if (speed === null) return { id: 'speed', label: `Encoding speed (${what})`, status: 'warn', detail: 'The test ran but did not report a speed.' }
  const s = speed.toFixed(1)
  if (speed >= 1.5) return { id: 'speed', label: `Encoding speed (${what})`, status: 'ok', detail: `${s}× real time: plenty of room.` }
  if (speed >= 1.1) return { id: 'speed', label: `Encoding speed (${what})`, status: 'warn', detail: `${s}× real time: it keeps up, but with little to spare once the pictures are also being drawn. A lower size or frame rate would be safer.` }
  return { id: 'speed', label: `Encoding speed (${what})`, status: 'fail', detail: `${s}× real time: too slow for live video. Lower the size or frame rate, or choose your graphics card as the encoder.` }
}

export const ENCODER_NAME: Record<VideoEncoder, string> = { libx264: 'software x264', h264_nvenc: 'NVIDIA NVENC', h264_qsv: 'Intel Quick Sync', h264_amf: 'AMD AMF' }

export function overall(items: readonly CheckItem[]): CheckStatus {
  return items.some((i) => i.status === 'fail') ? 'fail' : items.some((i) => i.status === 'warn') ? 'warn' : 'ok'
}

/** Plain text for pasting into an email or message. Contains no keys, PINs or addresses with secrets. */
export function formatReport(items: readonly CheckItem[], meta: { app: string; os: string; when: string }): string {
  const mark: Record<CheckStatus, string> = { ok: '[ OK ]', warn: '[WARN]', fail: '[FAIL]', info: '[info]' }
  return [
    `CueDeck system check — ${meta.when}`, `CueDeck ${meta.app} on ${meta.os}`, `Overall: ${overall(items).toUpperCase()}`, '',
    ...items.map((i) => `${mark[i.status]} ${i.label}: ${i.detail}`)
  ].join('\n')
}
