import { createSocket, type Socket as UdpSocket } from 'node:dgram'
import { Socket as TcpSocket } from 'node:net'
import { usesSonyFraming, viscaBytes, viscaOverIp, type PtzCommand } from '@shared/ptz'
import type { PtzSettings } from '@shared/camera'

export interface PtzDeps {
  settings(): PtzSettings | undefined
  /** USB cameras are moved by the operator window, which holds the camera. */
  toOperator(cmd: PtzCommand, speed: number): void
  log?(level: 'info' | 'warn', message: string): void
}

/**
 * Sends PTZ commands to the camera. VISCA goes straight to the camera's address on the church network (UDP or TCP); a USB camera
 * is moved by the operator window. Problems are thrown as plain messages so the operator (or phone) sees why nothing moved.
 */
export class PtzController {
  private udp: UdpSocket | null = null
  private tcp: { socket: TcpSocket; key: string } | null = null
  private seq = 0
  constructor(private d: PtzDeps) {}

  async run(cmd: PtzCommand): Promise<void> {
    const p = this.d.settings()
    if (!p || p.mode === 'off') throw new Error('Camera movement is off. Turn it on in the Camera tab.')
    if (p.mode === 'usb') { this.d.toOperator(cmd, p.speed); return }
    if (!p.host) throw new Error('Enter the PTZ camera’s network address in the Camera tab.')
    const payload = viscaBytes(cmd, p.speed)
    if (p.protocol === 'udp') await this.sendUdp(p, usesSonyFraming('udp', p.port) ? viscaOverIp(payload, ++this.seq >>> 0) : Uint8Array.from(payload))
    else await this.sendTcp(p, Uint8Array.from(payload))
  }

  private sendUdp(p: PtzSettings, bytes: Uint8Array): Promise<void> {
    if (!this.udp) {
      this.udp = createSocket('udp4')
      this.udp.on('error', (e) => { this.d.log?.('warn', `PTZ: ${e.message}`); this.udp?.close(); this.udp = null })
      this.udp.unref()
    }
    const sock = this.udp
    return new Promise((resolve, reject) => sock.send(bytes, p.port, p.host, (e) => (e ? reject(new Error(`The PTZ camera at ${p.host} could not be reached: ${e.message}`)) : resolve())))
  }

  private sendTcp(p: PtzSettings, bytes: Uint8Array): Promise<void> {
    const key = `${p.host}:${p.port}`
    if (this.tcp && (this.tcp.key !== key || this.tcp.socket.destroyed)) { this.tcp.socket.destroy(); this.tcp = null }
    if (!this.tcp) {
      const socket = new TcpSocket()
      socket.setNoDelay(true)
      socket.on('error', (e) => { this.d.log?.('warn', `PTZ: ${e.message}`) })
      socket.on('close', () => { if (this.tcp?.socket === socket) this.tcp = null })
      socket.on('data', () => { /* replies (ACK / completion) are not needed */ })
      socket.connect(p.port, p.host)
      socket.unref()
      this.tcp = { socket, key }
    }
    const { socket } = this.tcp
    return new Promise((resolve, reject) => {
      const fail = (e: Error) => reject(new Error(`The PTZ camera at ${p.host} could not be reached: ${e.message}`))
      const timer = setTimeout(() => { socket.destroy(); fail(new Error('no answer')) }, 3000)
      socket.once('error', (e) => { clearTimeout(timer); fail(e) })
      socket.write(bytes, (e) => { clearTimeout(timer); if (e) fail(e); else resolve() })
    })
  }

  dispose(): void {
    try { this.udp?.close() } catch { /* already closed */ }
    this.tcp?.socket.destroy()
    this.udp = null; this.tcp = null
  }
}
