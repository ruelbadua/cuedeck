import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, ChevronUp, MoreHorizontal } from 'lucide-react'
import { FloatingMenu, MenuDivider, MenuIcon, menuDanger, menuItem, type MenuAnchor } from './FloatingMenu'
import { updateUi, useUi } from './uiPrefs'

/** A small, even toolbar button: icon and a short word. */
export const toolBtn = 'flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-line bg-raised/60 px-2.5 text-xs font-medium text-ink transition-colors hover:border-muted hover:bg-raised disabled:opacity-40 disabled:hover:border-line disabled:hover:bg-raised/60'

export interface MoreItem { label: string; icon: ReactNode; run: () => void; danger?: boolean; disabled?: boolean; hint?: string }

/** "⋯": the actions you need less often, in a menu under the button. A dangerous one (Delete) sits last, after a line. */
export function MoreMenu({ items, label = 'More actions' }: { items: MoreItem[]; label?: string }) {
  const [anchor, setAnchor] = useState<MenuAnchor | null>(null)
  const safe = items.filter((i) => !i.danger), danger = items.filter((i) => i.danger)
  const line = (i: MoreItem) => (
    <button key={i.label} role="menuitem" disabled={i.disabled} title={i.hint} className={`${menuItem} ${i.danger ? menuDanger : ''}`} onClick={() => { setAnchor(null); i.run() }}>
      <MenuIcon tone={i.danger ? 'danger' : 'muted'}>{i.icon}</MenuIcon> {i.label}
    </button>
  )
  return (
    <>
      <button aria-label={label} title={label} aria-haspopup="menu" aria-expanded={!!anchor} className={`${toolBtn} w-8 justify-center px-0`}
        onClick={(e) => setAnchor(anchor ? null : { rect: e.currentTarget.getBoundingClientRect() })}><MoreHorizontal size={16} aria-hidden /></button>
      {anchor && (
        <FloatingMenu anchor={anchor} below onClose={() => setAnchor(null)} label={label} width={230}>
          {safe.map(line)}
          {danger.length > 0 && safe.length > 0 && <MenuDivider />}
          {danger.map(line)}
        </FloatingMenu>
      )}
    </>
  )
}

/**
 * The top of a service or presentation: its name as a large title you can type into, the details under it (date, event, kind…),
 * a few everyday actions on the right, and ⋯ for the rest. The chevron folds it to one slim line (remembered), leaving more room
 * for the slides.
 */
export function WorkHeader({ title, onTitle, readOnly, placeholder, badge, details, actions, more }: {
  title: string; onTitle: (v: string) => void; readOnly?: boolean; placeholder: string; badge?: ReactNode; details?: ReactNode; actions?: ReactNode; more: MoreItem[]
}) {
  const compact = useUi().compactHeader
  const [draft, setDraft] = useState<string | null>(null)
  // Narrow (a wide list, a big interface scale): the buttons show only their icons, so the title keeps its room.
  const box = useRef<HTMLElement>(null)
  const [narrow, setNarrow] = useState(false)
  useEffect(() => {
    const el = box.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([e]) => setNarrow(e.contentRect.width < 760))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const commit = () => { const v = (draft ?? '').trim(); if (draft !== null && v && v !== title) onTitle(v); setDraft(null) }
  return (
    <header ref={box} data-narrow={narrow || undefined} className={`work-header flex flex-col rounded-2xl border border-line bg-panel/60 transition-[padding] ${compact ? 'gap-0 px-3 py-1.5' : 'gap-2 px-4 py-3'}`}>
      <div className="flex min-w-0 items-center gap-2">
        <input value={draft ?? title} readOnly={readOnly} maxLength={120} aria-label={placeholder} placeholder={placeholder} spellCheck={false}
          onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { setDraft(null); (e.target as HTMLInputElement).blur() } }}
          className={`min-w-[140px] flex-1 truncate rounded-lg border border-transparent bg-transparent px-1.5 font-semibold tracking-tight text-ink outline-none transition-colors hover:border-line focus:border-preview focus:bg-base ${compact ? 'py-0.5 text-base' : 'py-1 text-xl'}`} />
        {badge}
        <div className="flex shrink-0 items-center gap-1.5">
          {actions}
          <MoreMenu items={more} />
          <button aria-label={compact ? 'Show the details' : 'Fold the details to one line'} title={compact ? 'Show the details' : 'Fold to one line for more room'} aria-expanded={!compact}
            onClick={() => updateUi((u) => ({ ...u, compactHeader: !u.compactHeader }), 0)} className={`${toolBtn} w-8 justify-center px-0`}>{compact ? <ChevronDown size={16} aria-hidden /> : <ChevronUp size={16} aria-hidden />}</button>
        </div>
      </div>
      {!compact && details && <div className="header-details flex flex-wrap items-center gap-2 px-1.5 text-xs text-muted">{details}</div>}
    </header>
  )
}

/** A small labelled field in the header's details line (date, event, kind). */
export const detailField = 'h-8 rounded-lg border border-line bg-base/60 px-2.5 text-xs text-ink outline-none transition-colors hover:border-muted focus:border-preview'
