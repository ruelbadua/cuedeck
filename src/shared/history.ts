/** Undo/redo stack. Rapid edits with the same key (typing in one field) collapse into one step. */
export class History<T> {
  private past: T[] = []
  private future: T[] = []
  private lastKey: string | null = null
  private lastAt = 0
  private cap: number
  private coalesceMs: number
  constructor(cap = 100, coalesceMs = 1200) {
    this.cap = cap
    this.coalesceMs = coalesceMs
  }

  /** Call with the state as it was BEFORE the change. */
  record(before: T, key: string | null = null, now = Date.now()): void {
    const merge = key !== null && key === this.lastKey && now - this.lastAt < this.coalesceMs
    this.lastKey = key
    this.lastAt = now
    if (!merge) {
      this.past.push(before)
      if (this.past.length > this.cap) this.past.shift()
    }
    this.future = []
  }
  undo(current: T): T | null {
    const prev = this.past.pop()
    if (prev === undefined) return null
    this.future.push(current)
    this.lastKey = null
    return prev
  }
  redo(current: T): T | null {
    const next = this.future.pop()
    if (next === undefined) return null
    this.past.push(current)
    this.lastKey = null
    return next
  }
  clear(): void { this.past = []; this.future = []; this.lastKey = null }
  get canUndo(): boolean { return this.past.length > 0 }
  get canRedo(): boolean { return this.future.length > 0 }
}
