import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Copy, Trash2, X } from 'lucide-react'
import { ACTIONS, resolveBindings } from '@shared/shortcuts'
import { useOperator } from './store'
import { SongSlideProperties } from './SongEditor'
import { PlaylistItemProperties } from './PlaylistBody'
import { MediaProperties } from './MediaViews'
import { BibleProperties } from './BibleViews'
import { ShowSetupProperties } from './ShowSetup'
import { ControlProperties, CueControl } from './ControlViews'
import { PresentationProperties } from './PresentationViews'
import { ThemeProperties } from './ThemeViews'
import { confirmAsk } from './confirm'

/** The per-mode panel, with the slide cue underneath for modes that show slides. */
export function Properties() {
  const mode = useOperator((s) => s.mode)
  if (mode === 'songs' || mode === 'scratch' || mode === 'playlists' || mode === 'presentations') {
    return (
      <div className="flex min-h-0 flex-col [&>aside]:min-h-0 [&>aside]:flex-1">
        <ModeProperties />
        <div className="border-l border-t border-line bg-panel p-3"><CueControl /></div>
      </div>
    )
  }
  return <ModeProperties />
}

function ModeProperties() {
  const mode = useOperator((s) => s.mode)
  if (mode === 'control') return <ControlProperties />
  if (mode === 'playlists') return <PlaylistItemProperties />
  if (mode === 'media') return <MediaProperties />
  if (mode === 'bible') return <BibleProperties />
  if (mode === 'show') return <ShowSetupProperties />
  if (mode === 'presentations') return <PresentationProperties />
  if (mode === 'themes') return <ThemeProperties />
  if (mode === 'recent') return <aside className="border-l border-line bg-panel p-4 text-sm text-muted">Open something from Recently used to edit it.</aside>
  return mode === 'songs' ? <SongSlideProperties /> : <ScratchProperties />
}

function ScratchProperties() {
  const { slides, selectedId, live, updateSlide, duplicateSlide, removeSlide } = useOperator()
  const s = slides.find((x) => x.id === selectedId)
  if (!s) return <aside className="border-l border-line bg-panel p-4 text-sm text-muted">Select a slide to edit its text and background.</aside>
  const isLive = live.current?.id === s.id
  const dirty = isLive && (live.current?.text !== s.text || live.current?.background !== s.background)
  return (
    <aside className="flex flex-col gap-4 overflow-auto border-l border-line bg-panel p-4" aria-label="Properties">
      <h2 className="text-sm font-semibold">Slide properties</h2>
      {dirty && <p className="rounded border border-warn bg-warn/15 p-2 text-xs text-warn">Edits show on the audience screen only after you press Go Live.</p>}
      <label className="flex flex-col gap-1 text-xs text-muted">Text
        <textarea value={s.text} rows={6} maxLength={5000} onChange={(e) => updateSlide(s.id, { text: e.target.value })}
          className="resize-none rounded border border-line bg-base p-2 text-sm text-ink" />
      </label>
      <label className="flex items-center justify-between text-xs text-muted">Background color
        <input type="color" value={s.background} onChange={(e) => updateSlide(s.id, { background: e.target.value })}
          className="h-8 w-14 cursor-pointer rounded border border-line bg-base" />
      </label>
      <div className="flex gap-2">
        <button onClick={() => duplicateSlide(s.id)} className="flex flex-1 items-center justify-center gap-1.5 rounded border border-line bg-raised px-2 py-2 text-xs hover:border-muted"><Copy size={14} /> Duplicate</button>
        <button onClick={async () => { if (await confirmAsk('Delete this slide? If it is live, the audience screen is not affected.')) removeSlide(s.id) }}
          className="flex flex-1 items-center justify-center gap-1.5 rounded border border-line bg-raised px-2 py-2 text-xs hover:border-live"><Trash2 size={14} /> Delete</button>
      </div>
    </aside>
  )
}

export function Modal({ title, children, width = 460, onClose }: { title: string; children: ReactNode; width?: number; onClose?: () => void }) {
  const setDialog = useOperator((s) => s.setDialog)
  const close = onClose ?? (() => setDialog(null))
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // Escape closes only the dialog on top (a question asked over a dialog must not close both).
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      const open = document.querySelectorAll('[aria-modal="true"]')
      if (open[open.length - 1] === box.current) close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClose, setDialog])
  // Drawn at the top of the page (a portal), so a dialog opened from inside another dialog sits over it instead of inside its box.
  return createPortal((
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/55 p-4 backdrop-blur-sm" style={{ animation: 'backdrop-in .15s ease both' }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) close() }}>
      {/* The header stays put and the content scrolls, so a long dialog is never cut off on a small window. */}
      <div ref={box} role="dialog" aria-modal="true" aria-label={title} style={{ width, animation: 'dialog-in .18s ease both' }}
        className="flex max-h-[calc(100vh-2rem)] max-w-full flex-col overflow-hidden rounded-xl bg-panel shadow-pop">
        <div className="flex shrink-0 items-center justify-between border-b border-line px-5 py-3.5">
          <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
          <button aria-label="Close" onClick={close} className="rounded-lg p-1.5 text-muted hover:bg-raised hover:text-ink"><X size={16} /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </div>
  ), document.body)
}

const FIXED_KEYS: [string, string][] = [
  ['Up / Down', 'In the service order: select the previous / next item'],
  ['Alt+Up / Alt+Down', 'In the service order: move the selected item'],
  ['Delete', 'In the service order: remove the selected item (asks first)'],
  ['Escape', 'Close a dialog. On the audience screen: leave full screen (nothing else changes)']
]

/** Every shortcut with its current keys, and a way to change them. Shown on the Help panel's Keyboard shortcuts tab. */
export function ShortcutList() {
  const { settings, setDialog } = useOperator()
  const b = resolveBindings(settings.shortcuts)
  const rows: [string, string][] = [['?', 'Open Help (search every feature)'], ...ACTIONS.map((a): [string, string] => [b[a.id].join(' or ') || 'Not assigned', a.label]), ...FIXED_KEYS]
  return (
    <div>
      <dl className="grid grid-cols-[210px_1fr] gap-x-3 gap-y-1.5 text-sm">
        {rows.map(([k, d]) => (<div key={`${k}${d}`} className="contents"><dt className="font-semibold">{k}</dt><dd className="text-muted">{d}</dd></div>))}
      </dl>
      <p className="mt-3 text-xs text-muted">Shortcuts are ignored while you type in a text box. Clicking a slide only previews it; the audience changes only on Go Live or live navigation.</p>
      <div className="mt-3 flex justify-end"><button className="rounded border border-line bg-raised px-3 py-2 text-xs hover:border-muted" onClick={() => setDialog('shortcuts')}>Customize shortcuts…</button></div>
    </div>
  )
}
