// A small QR code encoder for the phone-remote address: byte mode, error correction level M, versions 1 to 10
// (up to 213 characters, far more than an address needs). It has no dependencies. tools/verify-qr.py checks its output
// by scanning it with a real QR decoder.

export interface QrCode { version: number; size: number; modules: boolean[][] }

// Per version (1..10) at level M: [error-correction codewords per block, blocks in group 1, data codewords per block in group 1, blocks in group 2, data codewords per block in group 2]
const EC_M: Record<number, [number, number, number, number, number]> = {
  1: [10, 1, 16, 0, 0], 2: [16, 1, 28, 0, 0], 3: [26, 1, 44, 0, 0], 4: [18, 2, 32, 0, 0], 5: [24, 2, 43, 0, 0],
  6: [16, 4, 27, 0, 0], 7: [18, 4, 31, 0, 0], 8: [22, 2, 38, 2, 39], 9: [22, 3, 36, 2, 37], 10: [26, 4, 43, 1, 44]
}
const ALIGN: Record<number, number[]> = { 1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50] }
export const MAX_VERSION = 10

const dataCodewords = (v: number): number => { const [, b1, d1, b2, d2] = EC_M[v]; return b1 * d1 + b2 * d2 }

/** How many bytes fit in each version at level M, for the tests and for a friendly "too long" message. */
export const capacityBytes = (v: number): number => Math.floor((dataCodewords(v) * 8 - 4 - (v <= 9 ? 8 : 16)) / 8)

// ---- Reed–Solomon over GF(256), polynomial 0x11D
const EXP = new Uint8Array(512), LOG = new Uint8Array(256)
{ let x = 1; for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d } for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255] }
const mul = (a: number, b: number): number => (a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]])

function generator(degree: number): number[] {
  let g = [1]
  for (let i = 0; i < degree; i++) {
    const next = new Array<number>(g.length + 1).fill(0)
    for (let j = 0; j < g.length; j++) { next[j] ^= g[j]; next[j + 1] ^= mul(g[j], EXP[i]) }
    g = next
  }
  return g // highest power first, leading 1 included
}

function remainder(data: number[], degree: number): number[] {
  const g = generator(degree)
  const r = new Array<number>(degree).fill(0)
  for (const b of data) {
    const factor = b ^ r.shift()!
    r.push(0)
    for (let i = 0; i < degree; i++) r[i] ^= mul(g[i + 1], factor)
  }
  return r
}

// ---- Bits
function buildCodewords(bytes: Uint8Array, version: number): number[] {
  const bits: number[] = []
  const push = (value: number, len: number): void => { for (let i = len - 1; i >= 0; i--) bits.push((value >>> i) & 1) }
  push(0b0100, 4)
  push(bytes.length, version <= 9 ? 8 : 16)
  for (const b of bytes) push(b, 8)
  const capBits = dataCodewords(version) * 8
  push(0, Math.min(4, capBits - bits.length))
  while (bits.length % 8 !== 0) bits.push(0)
  const data: number[] = []
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2))
  for (let pad = 0xec; data.length < dataCodewords(version); pad = pad === 0xec ? 0x11 : 0xec) data.push(pad)

  const [ec, b1, d1, b2, d2] = EC_M[version]
  const blocks: number[][] = []
  let at = 0
  for (let i = 0; i < b1 + b2; i++) { const n = i < b1 ? d1 : d2; blocks.push(data.slice(at, at + n)); at += n }
  const ecBlocks = blocks.map((b) => remainder(b, ec))
  const out: number[] = []
  for (let i = 0; i < Math.max(d1, d2); i++) for (const b of blocks) if (i < b.length) out.push(b[i])
  for (let i = 0; i < ec; i++) for (const e of ecBlocks) out.push(e[i])
  return out
}

// ---- Matrix
class Grid {
  readonly size: number
  readonly m: boolean[][]
  readonly fn: boolean[][]
  constructor(readonly version: number) {
    this.size = 17 + 4 * version
    this.m = Array.from({ length: this.size }, () => new Array<boolean>(this.size).fill(false))
    this.fn = Array.from({ length: this.size }, () => new Array<boolean>(this.size).fill(false))
  }
  set(x: number, y: number, dark: boolean): void { this.m[y][x] = dark; this.fn[y][x] = true } // x = column, y = row
  drawFunctionPatterns(): void {
    const n = this.size
    for (let i = 0; i < n; i++) { this.set(6, i, i % 2 === 0); this.set(i, 6, i % 2 === 0) } // timing
    for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) { // finders with their light borders
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx, y = cy + dy
        if (x < 0 || y < 0 || x >= n || y >= n) continue
        const d = Math.max(Math.abs(dx), Math.abs(dy))
        this.set(x, y, d !== 2 && d !== 4)
      }
    }
    const pos = ALIGN[this.version]
    for (let i = 0; i < pos.length; i++) for (let j = 0; j < pos.length; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === pos.length - 1) || (i === pos.length - 1 && j === 0)) continue // would overlap a finder
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) this.set(pos[i] + dx, pos[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1)
    }
    this.drawFormat(0) // reserve the space; the real value is written once the mask is chosen
    this.drawVersion()
  }
  drawFormat(mask: number): void {
    const n = this.size
    const data = (0b00 << 3) | mask // level M is 00
    let rem = data
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537)
    const bits = ((data << 10) | rem) ^ 0x5412
    const bit = (i: number): boolean => ((bits >>> i) & 1) !== 0
    for (let i = 0; i <= 5; i++) this.set(8, i, bit(i))
    this.set(8, 7, bit(6)); this.set(8, 8, bit(7)); this.set(7, 8, bit(8))
    for (let i = 9; i < 15; i++) this.set(14 - i, 8, bit(i))
    for (let i = 0; i < 8; i++) this.set(n - 1 - i, 8, bit(i))
    for (let i = 8; i < 15; i++) this.set(8, n - 15 + i, bit(i))
    this.set(8, n - 8, true) // the always-dark module
  }
  drawVersion(): void {
    if (this.version < 7) return
    let rem = this.version
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25)
    const bits = (this.version << 12) | rem
    for (let i = 0; i < 18; i++) {
      const dark = ((bits >>> i) & 1) !== 0
      const a = this.size - 11 + (i % 3), b = Math.floor(i / 3)
      this.set(a, b, dark); this.set(b, a, dark)
    }
  }
  placeData(codewords: number[]): void {
    const bits: boolean[] = []
    for (const c of codewords) for (let i = 7; i >= 0; i--) bits.push(((c >>> i) & 1) !== 0)
    let i = 0
    for (let right = this.size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5 // the vertical timing column is skipped
      for (let v = 0; v < this.size; v++) for (let j = 0; j < 2; j++) {
        const x = right - j
        const upward = ((right + 1) & 2) === 0
        const y = upward ? this.size - 1 - v : v
        if (!this.fn[y][x]) { this.m[y][x] = i < bits.length ? bits[i] : false; i++ }
      }
    }
  }
  applyMask(mask: number): void {
    for (let y = 0; y < this.size; y++) for (let x = 0; x < this.size; x++) {
      if (this.fn[y][x]) continue
      const inv = mask === 0 ? (x + y) % 2 === 0 : mask === 1 ? y % 2 === 0 : mask === 2 ? x % 3 === 0 : mask === 3 ? (x + y) % 3 === 0
        : mask === 4 ? (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0 : mask === 5 ? ((x * y) % 2) + ((x * y) % 3) === 0
          : mask === 6 ? (((x * y) % 2) + ((x * y) % 3)) % 2 === 0 : (((x + y) % 2) + ((x * y) % 3)) % 2 === 0
      if (inv) this.m[y][x] = !this.m[y][x]
    }
  }
  penalty(): number {
    const n = this.size, m = this.m
    let score = 0
    const lines: boolean[][] = []
    for (let i = 0; i < n; i++) { lines.push(m[i]); lines.push(m.map((row) => row[i])) }
    for (const line of lines) {
      let run = 1
      for (let i = 1; i <= n; i++) {
        if (i < n && line[i] === line[i - 1]) run++
        else { if (run >= 5) score += 3 + (run - 5); run = 1 }
      }
      const s = line.map((d) => (d ? '1' : '0')).join('')
      for (const p of ['10111010000', '00001011101']) for (let i = s.indexOf(p); i !== -1; i = s.indexOf(p, i + 1)) score += 40
    }
    for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) if (m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) score += 3
    const dark = m.reduce((t, row) => t + row.filter(Boolean).length, 0)
    score += (Math.ceil(Math.abs(dark * 20 - n * n * 10) / (n * n)) - 1) * 10
    return score
  }
}

/** Encodes text as a QR code. Throws a plain-language error if it is too long. */
export function encodeQr(text: string): QrCode {
  const bytes = new TextEncoder().encode(text)
  let version = 1
  while (version <= MAX_VERSION && bytes.length > capacityBytes(version)) version++
  if (version > MAX_VERSION) throw new Error(`That is too long for a QR code here (${bytes.length} bytes; the limit is ${capacityBytes(MAX_VERSION)}).`)
  const codewords = buildCodewords(bytes, version)

  let best: Grid | null = null, bestScore = Infinity
  for (let mask = 0; mask < 8; mask++) {
    const g = new Grid(version)
    g.drawFunctionPatterns()
    g.placeData(codewords)
    g.applyMask(mask)
    g.drawFormat(mask)
    const s = g.penalty()
    if (s < bestScore) { best = g; bestScore = s }
  }
  return { version, size: best!.size, modules: best!.m.map((r) => [...r]) }
}

/** One SVG path for every dark module (with a quiet-zone border), ready for a viewBox of `size + 2 * border` units. */
export function qrSvgPath(qr: QrCode, border = 4): string {
  const parts: string[] = []
  for (let y = 0; y < qr.size; y++) for (let x = 0; x < qr.size; x++) if (qr.modules[y][x]) parts.push(`M${x + border},${y + border}h1v1h-1z`)
  return parts.join('')
}
