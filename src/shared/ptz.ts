/**
 * Moving a PTZ camera: one small set of commands for the operator, the phone and macros, sent either as VISCA over the network
 * (PTZOptics, Sony, Lumens, BirdDog and most church PTZ cameras) or through the browser to a USB camera that supports it.
 */
export type PtzDir = 'up' | 'down' | 'left' | 'right' | 'upleft' | 'upright' | 'downleft' | 'downright' | 'stop'
export type PtzCommand =
  | { op: 'move'; dir: PtzDir }
  | { op: 'zoom'; dir: 'in' | 'out' | 'stop' }
  | { op: 'home' }
  | { op: 'preset'; action: 'recall' | 'save'; slot: number }

export const PTZ_DIRS: readonly PtzDir[] = ['up', 'down', 'left', 'right', 'upleft', 'upright', 'downleft', 'downright', 'stop']

export function parsePtzCommand(x: unknown): PtzCommand | null {
  if (typeof x !== 'object' || x === null) return null
  const c = x as Record<string, unknown>
  if (c.op === 'move') return PTZ_DIRS.includes(c.dir as PtzDir) ? { op: 'move', dir: c.dir as PtzDir } : null
  if (c.op === 'zoom') return c.dir === 'in' || c.dir === 'out' || c.dir === 'stop' ? { op: 'zoom', dir: c.dir } : null
  if (c.op === 'home') return { op: 'home' }
  if (c.op === 'preset') return (c.action === 'recall' || c.action === 'save') && typeof c.slot === 'number' && Number.isInteger(c.slot) && c.slot >= 0 && c.slot <= 127 ? { op: 'preset', action: c.action, slot: c.slot } : null
  return null
}

// Pan (first) and tilt (second) direction bytes of the VISCA Pan-tiltDrive command.
const DIR_BYTES: Record<PtzDir, [number, number]> = {
  up: [3, 1], down: [3, 2], left: [1, 3], right: [2, 3], upleft: [1, 1], upright: [2, 1], downleft: [1, 2], downright: [2, 2], stop: [3, 3]
}

/** The VISCA command bytes (camera address 1). `speed` is 1..24; pan goes up to 0x18 and tilt up to 0x14. */
export function viscaBytes(cmd: PtzCommand, speed = 8): number[] {
  const s = Math.max(1, Math.min(24, Math.round(speed)))
  switch (cmd.op) {
    case 'move': { const [p, t] = DIR_BYTES[cmd.dir]; return [0x81, 0x01, 0x06, 0x01, Math.min(0x18, s), Math.min(0x14, s), p, t, 0xff] }
    case 'zoom': { const z = Math.max(0, Math.min(7, Math.round((s / 24) * 7))); return [0x81, 0x01, 0x04, 0x07, cmd.dir === 'in' ? 0x20 + z : cmd.dir === 'out' ? 0x30 + z : 0x00, 0xff] }
    case 'home': return [0x81, 0x01, 0x06, 0x04, 0xff]
    case 'preset': return [0x81, 0x01, 0x04, 0x3f, cmd.action === 'save' ? 0x01 : 0x02, cmd.slot & 0x7f, 0xff]
  }
}

/** Sony's VISCA-over-IP framing (UDP 52381): payload type 0x0100 (command), payload length, sequence number, then the command. */
export function viscaOverIp(payload: number[], seq: number): Uint8Array {
  const b = new Uint8Array(8 + payload.length)
  b[0] = 0x01; b[1] = 0x00; b[2] = (payload.length >> 8) & 0xff; b[3] = payload.length & 0xff
  b[4] = (seq >>> 24) & 0xff; b[5] = (seq >>> 16) & 0xff; b[6] = (seq >>> 8) & 0xff; b[7] = seq & 0xff
  b.set(payload, 8)
  return b
}

/** Sony-style cameras (UDP port 52381) want the framing; PTZOptics and most others take plain VISCA on 1259 (UDP) or 5678 (TCP). */
export const usesSonyFraming = (protocol: 'udp' | 'tcp', port: number): boolean => protocol === 'udp' && port === 52381

/** For USB cameras: how far one step moves (pan/tilt in the camera's own units, zoom as a share of its range). */
export function usbStep(dir: PtzDir, speed: number): { pan: number; tilt: number } {
  const [p, t] = DIR_BYTES[dir]
  const k = Math.max(1, Math.min(24, speed)) / 8
  return { pan: (p === 1 ? -1 : p === 2 ? 1 : 0) * k, tilt: (t === 1 ? 1 : t === 2 ? -1 : 0) * k }
}
