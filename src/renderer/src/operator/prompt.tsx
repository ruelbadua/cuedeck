import { useEffect, useRef, useState } from 'react'
import { create } from 'zustand'
import { MAX_GROUP_NAME } from '@shared/organize'
import { Modal } from './Panels'

/**
 * A small "type a name" dialog. Electron has no window.prompt, so every rename and group name in the app asks through here:
 * `const name = await askName({ title: 'Rename', initial: 'Old' })` gives the text, or null when cancelled.
 */
interface Ask { title: string; label: string; initial: string; suggestions: string[]; confirm: string; allowEmpty: boolean; resolve: (v: string | null) => void }
const useAsk = create<{ ask: Ask | null }>(() => ({ ask: null }))

export function askName(o: { title: string; label?: string; initial?: string; suggestions?: string[]; confirm?: string; allowEmpty?: boolean }): Promise<string | null> {
  return new Promise((resolve) => {
    useAsk.getState().ask?.resolve(null) // a second question replaces the first
    useAsk.setState({ ask: { title: o.title, label: o.label ?? 'Name', initial: o.initial ?? '', suggestions: o.suggestions ?? [], confirm: o.confirm ?? 'OK', allowEmpty: o.allowEmpty ?? false, resolve } })
  })
}

export function PromptHost() {
  const ask = useAsk((s) => s.ask)
  const [text, setText] = useState('')
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => { if (ask) { setText(ask.initial); setTimeout(() => input.current?.select(), 0) } }, [ask])
  if (!ask) return null
  const done = (v: string | null) => { useAsk.setState({ ask: null }); ask.resolve(v) }
  const ok = ask.allowEmpty || text.trim().length > 0
  return (
    <Modal title={ask.title} width={420} onClose={() => done(null)}>
      <form className="flex flex-col gap-3 text-xs text-muted" onSubmit={(e) => { e.preventDefault(); if (ok) done(text.trim()) }}>
        <label className="flex flex-col gap-1">{ask.label}
          <input ref={input} autoFocus list="ask-suggestions" value={text} maxLength={MAX_GROUP_NAME + 60} onChange={(e) => setText(e.target.value)}
            className="rounded-lg border border-line bg-base p-2 text-sm text-ink" />
          {ask.suggestions.length > 0 && <datalist id="ask-suggestions">{ask.suggestions.map((s) => <option key={s} value={s} />)}</datalist>}
        </label>
        {ask.suggestions.length > 0 && (
          <div className="flex flex-wrap gap-1.5">{ask.suggestions.map((s) => <button type="button" key={s} onClick={() => setText(s)} className="rounded-full border border-line bg-raised px-2.5 py-1 text-xs text-ink hover:border-preview">{s}</button>)}</div>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" className="rounded-lg border border-line bg-raised px-3 py-2 text-xs text-ink hover:border-muted" onClick={() => done(null)}>Cancel</button>
          <button type="submit" disabled={!ok} className="rounded-lg bg-preview px-4 py-2 text-xs font-semibold text-onaccent disabled:opacity-45">{ask.confirm}</button>
        </div>
      </form>
    </Modal>
  )
}
