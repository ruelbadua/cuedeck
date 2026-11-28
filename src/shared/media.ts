import { isMotionId } from './motionLoops'
import type { BackgroundMedia, MediaType } from './types'

export const MAX_MEDIA_BYTES = 4 * 1024 * 1024 * 1024
export const MEDIA_EXTENSIONS: Record<string, { type: MediaType; mime: string }> = {
  jpg: { type: 'image', mime: 'image/jpeg' }, jpeg: { type: 'image', mime: 'image/jpeg' }, png: { type: 'image', mime: 'image/png' },
  webp: { type: 'image', mime: 'image/webp' }, gif: { type: 'image', mime: 'image/gif' },
  mp4: { type: 'video', mime: 'video/mp4' }, m4v: { type: 'video', mime: 'video/mp4' }, webm: { type: 'video', mime: 'video/webm' },
  mp3: { type: 'audio', mime: 'audio/mpeg' }, wav: { type: 'audio', mime: 'audio/wav' }, ogg: { type: 'audio', mime: 'audio/ogg' },
  m4a: { type: 'audio', mime: 'audio/mp4' }, flac: { type: 'audio', mime: 'audio/flac' }
}
export const CATEGORIES = ['image', 'video', 'audio', 'background', 'logo', 'other'] as const

export const extOf = (name: string): string => {
  const i = name.lastIndexOf('.')
  return i < 0 ? '' : name.slice(i + 1).toLowerCase()
}

const at = (b: Uint8Array, i: number, s: string) => s.split('').every((c, k) => b[i + k] === c.charCodeAt(0))

/**
 * Checks the first bytes of a file against the type its extension claims, so a renamed or corrupt file is rejected
 * before it enters the library. Returns the media type and mime, or null.
 */
export function sniff(b: Uint8Array, ext: string): { type: MediaType; mime: string } | null {
  const info = MEDIA_EXTENSIONS[ext]
  if (!info || b.length < 12) return null
  let ok = false
  switch (ext) {
    case 'jpg': case 'jpeg': ok = b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff; break
    case 'png': ok = b[0] === 0x89 && at(b, 1, 'PNG') && b[4] === 0x0d && b[5] === 0x0a; break
    case 'gif': ok = at(b, 0, 'GIF87a') || at(b, 0, 'GIF89a'); break
    case 'webp': ok = at(b, 0, 'RIFF') && at(b, 8, 'WEBP'); break
    case 'mp4': case 'm4v': case 'm4a': ok = at(b, 4, 'ftyp'); break
    case 'webm': ok = b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3; break
    case 'mp3': ok = at(b, 0, 'ID3') || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0); break
    case 'wav': ok = at(b, 0, 'RIFF') && at(b, 8, 'WAVE'); break
    case 'ogg': ok = at(b, 0, 'OggS'); break
    case 'flac': ok = at(b, 0, 'fLaC'); break
  }
  return ok ? info : null
}

/** Parses an HTTP Range header for one range. `null` = serve the whole file, 'invalid' = 416. */
export function parseRange(header: string | null | undefined, size: number): { start: number; end: number } | 'invalid' | null {
  if (!header) return null
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (!m || (m[1] === '' && m[2] === '')) return null
  let start: number
  let end: number
  if (m[1] === '') {
    const n = Number(m[2])
    if (n === 0) return 'invalid'
    start = Math.max(0, size - n)
    end = size - 1
  } else {
    start = Number(m[1])
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1)
  }
  return start >= size || start > end ? 'invalid' : { start, end }
}

export const formatBytes = (n: number): string =>
  n < 1024 ? `${n} B` : n < 1024 ** 2 ? `${(n / 1024).toFixed(0)} KB` : n < 1024 ** 3 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${(n / 1024 ** 3).toFixed(2)} GB`

export const formatDuration = (ms: number): string => {
  const s = Math.max(0, Math.round(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export function parseBackgroundMedia(x: unknown): BackgroundMedia | null {
  if (typeof x !== 'object' || x === null) return null
  const o = x as Record<string, unknown>
  const dim = o.dim
  if (typeof dim !== 'number' || !Number.isFinite(dim) || dim < 0 || dim > 80) return null
  if (o.fit !== 'cover' && o.fit !== 'contain') return null
  // A built-in motion loop: no file, just which loop.
  if (o.kind === 'motion') return isMotionId(o.motion) ? { assetId: 0, kind: 'motion', motion: o.motion, dim, fit: o.fit } : null
  if (typeof o.assetId !== 'number' || !Number.isInteger(o.assetId) || o.assetId < 1) return null
  if (o.kind !== 'image' && o.kind !== 'video') return null
  return { assetId: o.assetId, kind: o.kind, dim, fit: o.fit }
}

/** The media a slide shows: its own choice, none, or the song's. */
export function resolveMedia(slide: BackgroundMedia | 'none' | null | undefined, song: BackgroundMedia | null): BackgroundMedia | null {
  return slide === 'none' ? null : slide ?? song
}

/** Plain-language reason for an HTMLMediaElement error code. */
export function describeMediaError(code: number | undefined): string {
  switch (code) {
    case 1: return 'Playback was cancelled.'
    case 2: return 'The file could not be read from disk.'
    case 3: return 'The file is damaged, or part of it cannot be decoded.'
    case 4: return 'This file’s format or codec is not supported. Convert it to MP4 (H.264 video, AAC audio) and import it again.'
    default: return 'The file could not be played.'
  }
}

/**
 * Files the app converts on import (with ffmpeg) because Chromium cannot play them: other video containers and codecs become MP4
 * (H.264 video, AAC sound), other sound files become M4A (AAC).
 */
export const CONVERTIBLE: Record<string, 'video' | 'audio'> = {
  mov: 'video', mkv: 'video', avi: 'video', wmv: 'video', flv: 'video', mpg: 'video', mpeg: 'video', m2ts: 'video', mts: 'video', ts: 'video', '3gp': 'video', vob: 'video', ogv: 'video',
  aac: 'audio', wma: 'audio', aiff: 'audio', aif: 'audio', opus: 'audio', m4b: 'audio', amr: 'audio'
}
export const needsConversion = (name: string): 'video' | 'audio' | null => CONVERTIBLE[extOf(name)] ?? null

/** ffmpeg arguments: a widely playable MP4 (H.264, yuv420p, AAC, fast start) or M4A. Pictures keep their size, capped at 4K. */
export function convertArgs(input: string, output: string, kind: 'video' | 'audio', encoder = 'libx264'): string[] {
  const common = ['-hide_banner', '-nostdin', '-y', '-i', input]
  if (kind === 'audio') return [...common, '-vn', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', output]
  const video = encoder === 'libx264' ? ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20'] : ['-c:v', encoder, '-b:v', '8M']
  return [...common, '-map', '0:v:0', '-map', '0:a:0?', ...video, '-pix_fmt', 'yuv420p', '-vf', "scale='min(3840,iw)':-2", '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', output]
}

/** Progress from ffmpeg's messages: the length ("Duration: 00:03:12.40") and how far it is ("time=00:01:05.12"). */
export function parseFfmpegTime(s: string): number | null {
  const m = s.match(/(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/)
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null
}
export function ffmpegProgress(chunk: string, state: { duration: number | null }): number | null {
  const d = chunk.match(/Duration:\s*(\d+:\d{2}:\d{2}(?:\.\d+)?)/)
  if (d) state.duration = parseFfmpegTime(d[1])
  const times = [...chunk.matchAll(/time=\s*(\d+:\d{2}:\d{2}(?:\.\d+)?)/g)]
  const t = times.length ? parseFfmpegTime(times[times.length - 1][1]) : null
  return t !== null && state.duration ? Math.max(0, Math.min(1, t / state.duration)) : null
}
