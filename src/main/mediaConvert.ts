import { spawn } from 'node:child_process'
import { promises as fs } from 'fs'
import { basename, extname, join } from 'path'
import { convertArgs, ffmpegProgress, needsConversion } from '@shared/media'

/**
 * Converts a video or sound file the screens cannot play (MOV, MKV, AVI, WMV, HEVC…) into MP4 or M4A with ffmpeg, into a private
 * work folder, keeping the original's name. The original file is never changed. Progress is reported from 0 to 1.
 */
export async function convertForLibrary(ffmpeg: string, src: string, workDir: string, onProgress?: (p: number) => void, kind = needsConversion(src) ?? 'video'): Promise<string> {
  await fs.mkdir(workDir, { recursive: true })
  const name = basename(src, extname(src)).replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').trim().slice(0, 100) || 'Converted'
  const out = join(workDir, `${name}.${kind === 'audio' ? 'm4a' : 'mp4'}`)
  await fs.rm(out, { force: true })
  await new Promise<void>((resolve, reject) => {
    const p = spawn(ffmpeg, convertArgs(src, out, kind), { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] })
    const state = { duration: null as number | null }
    let tail = ''
    p.stderr.on('data', (c: Buffer) => {
      const s = c.toString('utf8')
      tail = (tail + s).slice(-4000)
      const pr = ffmpegProgress(s, state)
      if (pr !== null) onProgress?.(pr)
    })
    p.on('error', (e) => reject(new Error(`ffmpeg could not start: ${e.message}`)))
    p.on('close', (code) => {
      if (code === 0) { onProgress?.(1); resolve(); return }
      const why = tail.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).reverse().find((l) => /error|invalid|unsupported|not/i.test(l)) ?? ''
      reject(new Error(`The file could not be converted${why ? `: ${why.slice(0, 160)}` : '.'}`))
    })
  })
  return out
}
