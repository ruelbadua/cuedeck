import { spawn } from 'node:child_process'
import { parseFcList, parseWindowsFontRegistry } from '@shared/fontList'

function run(cmd: string, args: string[]): Promise<string> {
  return new Promise((resolve) => {
    let out = ''
    let p
    try { p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }) } catch { resolve(''); return }
    const timer = setTimeout(() => { try { p.kill() } catch { /* gone */ } }, 8000)
    p.stdout.on('data', (c: Buffer) => { if (out.length < 4_000_000) out += c.toString('utf8') })
    p.on('error', () => { clearTimeout(timer); resolve('') })
    p.on('close', () => { clearTimeout(timer); resolve(out) })
  })
}

let cache: Promise<string[]> | null = null

/** The font families installed on this computer (read once, then remembered). Empty when they cannot be listed. */
export function systemFonts(): Promise<string[]> {
  cache ??= (async () => {
    if (process.platform === 'win32') {
      const key = 'SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts'
      const [machine, user] = await Promise.all([run('reg', ['query', `HKLM\\${key}`]), run('reg', ['query', `HKCU\\${key}`])])
      return parseWindowsFontRegistry(`${machine}\n${user}`)
    }
    return parseFcList(await run('fc-list', [':', 'family']))
  })().catch(() => [])
  return cache
}
