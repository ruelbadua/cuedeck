import { useEffect, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { RangeInput } from './RangeInput'

/** A large window over the app for the Countdown, Stage and Audience (slide) editors. Esc or the X closes it; everything edited is saved as it is changed. */
export function EditorShell({ title, icon, onClose, children, footer }: { title: string; icon: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !(e.target instanceof HTMLInputElement && e.target.type === 'color')) onClose() }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])
  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-50 flex items-stretch justify-center bg-black/65 p-4 backdrop-blur-sm">
      <div className="flex min-h-0 w-full max-w-[1500px] flex-col overflow-hidden rounded-2xl border border-line bg-base shadow-pop">
        <header className="flex items-center gap-3 border-b border-line bg-panel px-5 py-3">
          <span aria-hidden className="grid h-8 w-8 place-items-center rounded-lg bg-raised text-preview">{icon}</span>
          <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
          <span className="text-xs text-muted">Changes are saved as you make them.</span>
          <button aria-label="Close" onClick={onClose} className="ml-auto rounded-lg p-2 text-muted hover:bg-raised hover:text-ink"><X size={18} /></button>
        </header>
        <div className="flex min-h-0 flex-1">{children}</div>
        {footer && <footer className="flex items-center gap-3 border-t border-line bg-panel px-5 py-3">{footer}</footer>}
      </div>
    </div>
  )
}

export const ed = {
  field: 'rounded-lg border border-line bg-base px-2 py-1.5 text-sm text-ink',
  btn: 'flex items-center justify-center gap-1.5 rounded-lg border border-line bg-raised px-3 py-1.5 text-xs text-ink hover:border-muted disabled:opacity-45',
  primary: 'flex items-center justify-center gap-1.5 rounded-lg bg-preview px-3 py-1.5 text-xs font-semibold text-onaccent disabled:opacity-45',
  label: 'flex flex-col gap-1 text-xs text-muted',
  section: 'text-[11px] font-semibold uppercase tracking-wide text-muted'
}

export function Chips<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button key={o.id} role="radio" aria-checked={value === o.id} onClick={() => onChange(o.id)}
          className={`rounded-lg border px-2.5 py-1.5 text-xs ${value === o.id ? 'border-preview bg-preview/15 font-semibold text-ink' : 'border-line bg-raised text-muted hover:text-ink'}`}>{o.label}</button>
      ))}
    </div>
  )
}

export function Slider({ label, value, min, max, step = 1, unit = '', onChange }: { label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (v: number) => void }) {
  return (
    <label className={ed.label}>
      <span className="flex justify-between"><span>{label}</span><span className="tabular-nums text-ink">{value}{unit}</span></span>
      <RangeInput aria-label={label} min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  )
}

export function ColorInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex items-center justify-between gap-2 text-xs text-muted">{label}
      <input type="color" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="h-7 w-12 cursor-pointer rounded border border-line bg-base p-0.5" />
    </label>
  )
}
