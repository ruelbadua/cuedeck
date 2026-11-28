import { spawn } from 'node:child_process'
import { existsSync, statSync } from 'node:fs'
import { delimiter, dirname, join } from 'node:path'
import { listAudioDevicesArgs, parseDshowAudioDevices } from '@shared/stream'

const exe = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'
const isFile = (p: string): boolean => { try { return statSync(p).isFile() } catch { return false } }

/**
 * Finds ffmpeg. A location chosen in the settings is used as-is (and is an error if it is wrong, so a typo is never hidden).
 * Otherwise: a copy shipped inside the app, one next to the program, then the system PATH.
 */
export function findFfmpeg(configured: string): string | null {
  if (configured.trim() !== '') return isFile(configured.trim()) ? configured.trim() : null
  const candidates = [
    join(process.resourcesPath ?? '', 'ffmpeg', exe),
    join(dirname(process.execPath), exe),
    ...(process.env.PATH ?? '').split(delimiter).filter(Boolean).map((d) => join(d, exe))
  ]
  return candidates.find(isFile) ?? null
}

/** Audio inputs the encoder can listen to. Only Windows can list them; elsewhere the operator types the device name. */
export function listAudioDevices(ffmpegPath: string): Promise<string[]> {
  if (process.platform !== 'win32') return Promise.resolve([])
  return new Promise((resolve) => {
    let out = ''
    const p = spawn(ffmpegPath, listAudioDevicesArgs(), { windowsHide: true })
    const done = (): void => resolve(parseDshowAudioDevices(out))
    const timer = setTimeout(() => { p.kill(); done() }, 8000)
    p.stderr.on('data', (c: Buffer) => { out += c.toString('utf8') })
    p.on('error', () => { clearTimeout(timer); resolve([]) })
    p.on('close', () => { clearTimeout(timer); done() })
  })
}

export const ffmpegExists = (p: string): boolean => existsSync(p)
