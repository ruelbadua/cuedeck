import type { ReactNode } from 'react'

/** One page of Settings: a title, a line saying what it is for, and cards. */
export function Page({ title, blurb, children }: { title: string; blurb: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-4">
      <header>
        <h3 className="text-lg font-semibold tracking-tight text-ink">{title}</h3>
        <p className="mt-0.5 text-xs text-muted">{blurb}</p>
      </header>
      {children}
    </section>
  )
}
export const Card = ({ children, title }: { children: ReactNode; title?: string }) => (
  <div className="flex flex-col gap-3 rounded-xl border border-line bg-base/50 p-4 text-xs text-muted">
    {title && <h4 className="text-sm font-semibold text-ink">{title}</h4>}
    {children}
  </div>
)
/** A setting: its name and what it does on the left, the control on the right. */
export const Row = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) => (
  <div className="flex items-center justify-between gap-4">
    <div className="min-w-0"><div className="text-sm font-medium text-ink">{label}</div>{hint && <div className="mt-0.5 text-xs text-muted">{hint}</div>}</div>
    <div className="shrink-0">{children}</div>
  </div>
)
export const Toggle = ({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) => (
  <button role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
    className={`relative h-6 w-11 rounded-full border border-line transition-colors ${on ? 'bg-preview' : 'bg-raised'}`}>
    <span className={`absolute top-0.5 h-4.5 w-4.5 rounded-full bg-ink transition-all ${on ? 'left-[22px] bg-onaccent' : 'left-0.5'}`} style={{ height: 18, width: 18 }} />
  </button>
)
