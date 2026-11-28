import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

export type LoginResult = { ok: true; token: string } | { ok: false; reason: 'wrong' | 'locked'; retryAfterMs: number }

export interface AuthOptions {
  now?: () => number
  random?: (n: number) => Buffer
  tokenTtlMs?: number
  perClientFailures?: number // wrong PINs from one device before it is locked out
  perClientLockMs?: number
  globalFailures?: number // wrong PINs from anyone, within the window, before every device is locked out
  globalWindowMs?: number
  globalLockMs?: number
  maxTokens?: number
}

const sha = (s: string): Buffer => createHash('sha256').update(s).digest()

/** Compares in constant time (both sides are hashed first so lengths never leak). */
export function safeEqual(a: string, b: string): boolean {
  return timingSafeEqual(sha(a), sha(b))
}

/**
 * PIN login for phones and tablets on the network. A correct PIN returns a random token that must accompany every command.
 * Wrong guesses are throttled per device and overall, so a 4-digit PIN cannot simply be tried one number after another.
 */
export class RemoteAuth {
  private tokens = new Map<string, number>() // token -> expiry
  private failures = new Map<string, { count: number; lockedUntil: number }>()
  private recent: number[] = []
  private globalLockedUntil = 0
  private o: Required<AuthOptions>

  constructor(options: AuthOptions = {}) {
    this.o = {
      now: Date.now, random: randomBytes, tokenTtlMs: 12 * 3600_000, perClientFailures: 5, perClientLockMs: 60_000,
      globalFailures: 30, globalWindowMs: 10 * 60_000, globalLockMs: 5 * 60_000, maxTokens: 50, ...options
    }
  }

  login(client: string, pin: string, expectedPin: string): LoginResult {
    const now = this.o.now()
    if (now < this.globalLockedUntil) return { ok: false, reason: 'locked', retryAfterMs: this.globalLockedUntil - now }
    const f = this.failures.get(client)
    if (f && now < f.lockedUntil) return { ok: false, reason: 'locked', retryAfterMs: f.lockedUntil - now }

    if (expectedPin !== '' && safeEqual(pin, expectedPin)) {
      this.failures.delete(client)
      return { ok: true, token: this.issue(now) }
    }

    const count = (f && now >= f.lockedUntil && f.lockedUntil > 0 ? 0 : f?.count ?? 0) + 1
    const locked = count >= this.o.perClientFailures
    this.failures.set(client, { count: locked ? 0 : count, lockedUntil: locked ? now + this.o.perClientLockMs : 0 })
    this.recent = [...this.recent.filter((t) => now - t < this.o.globalWindowMs), now]
    if (this.recent.length >= this.o.globalFailures) {
      this.globalLockedUntil = now + this.o.globalLockMs
      this.recent = []
    }
    if (this.failures.size > 500) this.failures.clear() // bounded memory
    return { ok: false, reason: locked ? 'locked' : 'wrong', retryAfterMs: locked ? this.o.perClientLockMs : 0 }
  }

  private issue(now: number): string {
    for (const [t, exp] of this.tokens) if (exp <= now) this.tokens.delete(t)
    while (this.tokens.size >= this.o.maxTokens) this.tokens.delete(this.tokens.keys().next().value as string) // drop the oldest
    const token = this.o.random(24).toString('hex')
    this.tokens.set(token, now + this.o.tokenTtlMs)
    return token
  }

  check(token: string | null | undefined): boolean {
    if (!token) return false
    const exp = this.tokens.get(token)
    if (exp === undefined) return false
    if (exp <= this.o.now()) { this.tokens.delete(token); return false }
    return true
  }

  /** Called when the PIN changes or remote control is turned off: everyone has to log in again. */
  revokeAll(): void { this.tokens.clear() }
  get activeSessions(): number { return this.tokens.size }
}
