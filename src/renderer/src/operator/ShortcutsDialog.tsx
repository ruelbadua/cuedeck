import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { ACTIONS, eventToCombo, resolveBindings, validateShortcutOverrides, type ActionId } from '@shared/shortcuts'
import { Modal } from './Panels'
import { useOperator } from './store'

export function ShortcutsDialog() {
  const { settings, saveSetting, setDialog } = useOperator()
  const overrides = settings.shortcuts
  const bindings = resolveBindings(overrides)
  const [capturing, setCapturing] = useState<ActionId | null>(null)
  const [error, setError] = useState<string | null>(null)

  const apply = (id: ActionId, keys: string[]) => {
    const next = { ...overrides, [id]: keys }
    const check = validateShortcutOverrides(next)
    if (!check.ok) { setError(check.error); return }
    setError(null)
    void saveSetting('shortcuts', next)
  }

  useEffect(() => {
    if (!capturing) return
    // Capture phase: this runs before the dialog's own Escape handler, so Esc cancels the capture instead of closing the dialog.
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape') { setCapturing(null); return }
      const combo = eventToCombo(e)
      if (!combo) return
      apply(capturing, [...bindings[capturing], combo])
      setCapturing(null)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [capturing, overrides])

  return (
    <Modal title="Customize keyboard shortcuts" width={640}>
      <div className="flex flex-col gap-3 text-xs text-muted">
        <p>Choose Add key, then press the combination you want. Esc cancels. Escape, Tab, F5, F11 and F12 are reserved. Actions that can disrupt a service need Ctrl or Alt. Shortcuts never fire while you type in a text box.</p>
        <ul className="max-h-[360px] overflow-auto rounded border border-line">
          {ACTIONS.map((a) => (
            <li key={a.id} className="flex items-center gap-3 border-b border-line px-3 py-2 last:border-b-0">
              <span className="w-56 shrink-0 text-sm text-ink">{a.label}{a.dangerous ? <span className="ml-1 text-warn" title="Needs Ctrl or Alt">⚠</span> : null}</span>
              <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                {bindings[a.id].map((k) => (
                  <span key={k} className="flex items-center gap-1 rounded border border-line bg-base px-1.5 py-0.5 text-ink">
                    <kbd>{k}</kbd>
                    <button aria-label={`Remove ${k} from ${a.label}`} className="text-muted hover:text-live" onClick={() => apply(a.id, bindings[a.id].filter((x) => x !== k))}><X size={12} /></button>
                  </span>
                ))}
                {bindings[a.id].length === 0 && <span>Not assigned</span>}
              </span>
              <button disabled={bindings[a.id].length >= 4}
                className={`shrink-0 rounded border px-2 py-1 ${capturing === a.id ? 'border-preview text-preview' : 'border-line hover:border-muted'}`}
                onClick={() => { setError(null); setCapturing(capturing === a.id ? null : a.id) }}>
                {capturing === a.id ? 'Press a key…' : 'Add key'}
              </button>
            </li>
          ))}
        </ul>
        {error && <p role="alert" className="text-live">{error}</p>}
        <div className="flex justify-between">
          <button className="rounded border border-line bg-raised px-3 py-2 hover:border-muted" onClick={() => { setError(null); void saveSetting('shortcuts', {}) }}>Reset all to defaults</button>
          <button className="rounded bg-preview px-4 py-2 font-semibold text-onaccent" onClick={() => setDialog(null)}>Done</button>
        </div>
      </div>
    </Modal>
  )
}
