import { spawn } from 'node:child_process'
import { lookup } from 'node:dns/promises'
import net from 'node:net'
import type { RunResult } from './selfCheck'

/** Runs a program and collects its output. Never throws: a program that cannot start is reported in the result. */
export function runProcess(command: string, args: string[], timeoutMs: number): Promise<RunResult> {
  return new Promise((resolve) => {
    let stdout = '', stderr = '', done = false
    const finish = (r: RunResult): void => { if (!done) { done = true; clearTimeout(timer); resolve(r) } }
    const p = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
    const timer = setTimeout(() => { try { p.kill() } catch { /* gone */ } }, timeoutMs)
    p.stdout.on('data', (c: Buffer) => { stdout = (stdout + c.toString('utf8')).slice(-200_000) })
    p.stderr.on('data', (c: Buffer) => { stderr = (stderr + c.toString('utf8')).slice(-200_000) })
    p.on('error', () => finish({ code: null, stdout, stderr, failedToStart: true }))
    p.on('close', (code) => finish({ code, stdout, stderr, failedToStart: false }))
  })
}

/** True when nothing is using the port on this computer right now. */
export function portIsFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const s = net.createServer()
    s.once('error', () => resolve(false))
    s.listen(port, '0.0.0.0', () => s.close(() => resolve(true)))
  })
}

/** True when the name can be looked up (nothing is sent to the host itself). */
export async function canResolve(host: string): Promise<boolean> {
  try { await Promise.race([lookup(host), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 6000))]); return true } catch { return false }
}
