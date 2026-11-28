import { useEffect, useMemo, useRef, useState } from 'react'
import { create } from 'zustand'
import { Check, ChevronDown, Search } from 'lucide-react'
import { isFontName, LATIN_FONTS, SCRIPT_FONTS } from '@shared/format'

/** The fonts installed on this computer, read once (Local Font Access). Empty where the system does not offer the list. */
const useInstalled = create<{ fonts: string[]; state: 'idle' | 'loading' | 'done'; load: () => void }>((set, get) => ({
  fonts: [], state: 'idle',
  load: () => {
    if (get().state !== 'idle') return
    set({ state: 'loading' })
    const done = (list: string[]) => set({ fonts: [...new Set(list)].filter(isFontName).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' })), state: 'done' })
    // The app's own list first (no permission needed); the browser's font list adds any it missed.
    const fromSystem = window.api.system?.fonts?.().catch(() => [] as string[]) ?? Promise.resolve([] as string[])
    const q = (window as unknown as { queryLocalFonts?: () => Promise<{ family: string }[]> }).queryLocalFonts
    const fromBrowser = q ? q().then((l) => l.map((f) => f.family)).catch(() => [] as string[]) : Promise.resolve([] as string[])
    void Promise.all([fromSystem, fromBrowser]).then(([a, b]) => done([...(a ?? []), ...b]))
  }
}))

interface Entry { name: string; note?: string; group: string }
const family = (f: string) => `"${f}", "Segoe UI", system-ui, sans-serif`

/**
 * Choose a font, with every name written in its own font (as word processors do), so you see the look before you pick it.
 * The app's recommended fonts come first, then fonts for other scripts, then every other font installed on this computer.
 * Type to search; Up, Down and Enter choose; Escape closes.
 */
export function FontPicker({ value, onChange, label = 'Font', className = '' }: { value: string; onChange: (f: string) => void; label?: string; className?: string }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const { fonts, state, load } = useInstalled()
  const [added, setAdded] = useState<string[]>([])
  useEffect(() => {
    if (!open) return
    void window.api.fonts?.list().then((l) => setAdded([...new Set((l ?? []).map((f) => f.family))])).catch(() => undefined)
  }, [open])
  useEffect(() => { if (open) load() }, [open, load])
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [open])
  const entries: Entry[] = useMemo(() => {
    const builtIn = new Set<string>([...LATIN_FONTS, ...SCRIPT_FONTS.map((f) => f.name)])
    const all: Entry[] = [
      ...LATIN_FONTS.map((name) => ({ name, group: 'Recommended' })),
      ...SCRIPT_FONTS.map((f) => ({ name: f.name, note: f.scripts, group: 'Other scripts' })),
      ...added.filter((f) => !builtIn.has(f)).map((name) => ({ name, group: 'Added for imported presentations' })),
      ...fonts.filter((f) => !builtIn.has(f) && !added.includes(f)).map((name) => ({ name, group: 'Installed on this computer' })),
      ...(!builtIn.has(value) && !fonts.includes(value) && !added.includes(value) && value ? [{ name: value, group: 'In use' }] : [])
    ]
    const t = q.trim().toLowerCase()
    return t ? all.filter((e) => e.name.toLowerCase().includes(t) || (e.note ?? '').toLowerCase().includes(t)) : all
  }, [fonts, added, q, value])
  useEffect(() => { if (open) { const i = entries.findIndex((e) => e.name === value); setActive(Math.max(0, i)) } }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setActive(0) }, [q])
  useEffect(() => { list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' }) }, [active, open])
  const choose = (f: string) => { onChange(f); setOpen(false); setQ('') }
  return (
    <div ref={box} className={`relative ${className}`}>
      <button type="button" aria-haspopup="listbox" aria-expanded={open} aria-label={`${label}: ${value}`} onClick={() => setOpen(!open)}
        className="flex w-full items-center gap-2 rounded-lg border border-line bg-base px-2.5 py-1.5 text-left text-sm text-ink hover:border-muted">
        <span className="min-w-0 flex-1 truncate text-[15px]" style={{ fontFamily: family(value) }}>{value}</span>
        <ChevronDown size={14} aria-hidden className="shrink-0 text-muted" />
      </button>
      {open && (
        <div className="pop-in absolute left-0 right-0 top-full z-50 mt-1 flex max-h-[min(440px,60vh)] min-w-[260px] flex-col overflow-hidden rounded-xl border border-line bg-panel shadow-pop">
          <div className="relative border-b border-line p-2">
            <Search size={14} aria-hidden className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
            <input autoFocus type="search" aria-label="Find a font" placeholder="Find a font" value={q} onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(entries.length - 1, a + 1)) }
                else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)) }
                else if (e.key === 'Enter') { e.preventDefault(); if (entries[active]) choose(entries[active].name) }
                else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false) }
              }}
              className="w-full rounded-lg border border-line bg-base py-1.5 pl-8 pr-2 text-sm text-ink" />
          </div>
          <ul ref={list} role="listbox" aria-label={label} className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden p-1">
            {entries.map((e, i) => (
              <li key={`${e.group}:${e.name}`} role="presentation">
                {(i === 0 || entries[i - 1].group !== e.group) && <div className="px-2.5 pb-1 pt-2 text-[11px] font-bold uppercase tracking-wider text-muted">{e.group}</div>}
                <button type="button" role="option" aria-selected={e.name === value} data-i={i} onMouseEnter={() => setActive(i)} onClick={() => choose(e.name)}
                  className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left ${i === active ? 'bg-raised' : ''}`}>
                  <span className="min-w-0 flex-1 truncate text-[17px] leading-snug text-ink" style={{ fontFamily: family(e.name) }}>{e.name}</span>
                  {e.note && <span className="hidden max-w-[45%] truncate text-[11px] text-muted sm:inline">{e.note}</span>}
                  {e.name === value && <Check size={14} aria-hidden className="shrink-0 text-preview" />}
                </button>
              </li>
            ))}
            {entries.length === 0 && <li className="px-3 py-4 text-center text-xs text-muted">No font matches “{q}”.</li>}
            {state === 'loading' && <li className="px-3 py-2 text-xs text-muted">Reading the fonts on this computer…</li>}
          </ul>
        </div>
      )}
    </div>
  )
}
