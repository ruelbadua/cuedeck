export const field = 'rounded border border-line bg-base px-2 py-1.5 text-sm text-ink'
export const btn = 'flex items-center justify-center gap-1.5 rounded border border-line bg-raised px-2.5 py-2 text-xs hover:border-muted disabled:opacity-45'
export const uid = (p: string): string => `${p}-${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`
export const fmtTime = (ms: number): string => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }
