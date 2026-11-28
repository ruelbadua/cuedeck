import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

export interface SecretCrypto { available(): boolean; encrypt(plain: string): Buffer; decrypt(data: Buffer): string }

/**
 * Keeps one secret (the stream key) encrypted on disk with the operating system's own protection (Electron safeStorage:
 * Windows DPAPI, macOS Keychain, Linux libsecret). If the system cannot protect it, the key is held in memory for this
 * session only and never written in plain text.
 */
export class SecretStore {
  private memory = ''
  constructor(private file: string, private crypto: SecretCrypto) {
    if (crypto.available()) {
      try { this.memory = crypto.decrypt(readFileSync(file)) } catch { /* no saved key, or it cannot be read on this account */ }
    }
  }

  /** True when the key survives a restart. */
  get persistent(): boolean { return this.crypto.available() }
  has(): boolean { return this.memory !== '' }
  get(): string { return this.memory }

  set(value: string): void {
    this.memory = value
    if (!this.crypto.available()) return
    mkdirSync(dirname(this.file), { recursive: true })
    writeFileSync(this.file, this.crypto.encrypt(value), { mode: 0o600 })
  }

  clear(): void {
    this.memory = ''
    try { rmSync(this.file, { force: true }) } catch { /* nothing to remove */ }
  }
}

/** Several named secrets (the keys of the extra stream destinations) kept as one encrypted entry. */
export class SecretMap {
  constructor(private store: SecretStore) {}
  private all(): Record<string, string> {
    try {
      const o = JSON.parse(this.store.get() || '{}') as unknown
      return typeof o === 'object' && o !== null && !Array.isArray(o) ? Object.fromEntries(Object.entries(o).filter(([, v]) => typeof v === 'string')) as Record<string, string> : {}
    } catch { return {} }
  }
  get persistent(): boolean { return this.store.persistent }
  get(id: string): string { return this.all()[id] ?? '' }
  /** Which names have a secret saved (never the secrets themselves). */
  saved(): Record<string, boolean> { return Object.fromEntries(Object.keys(this.all()).map((k) => [k, true])) }
  set(id: string, value: string | null): void {
    const a = this.all()
    if (value) a[id] = value
    else delete a[id]
    if (Object.keys(a).length) this.store.set(JSON.stringify(a))
    else this.store.clear()
  }
}
