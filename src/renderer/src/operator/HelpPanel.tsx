import { useEffect, useMemo, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import { HELP_TOPICS, searchHelp } from '@shared/help'
import { Modal, ShortcutList } from './Panels'
import { BrandLockup } from '../components/Brand'
import { useOperator } from './store'

const btn = 'rounded border border-line bg-raised px-3 py-2 text-xs hover:border-muted'

/** Help: search every feature in plain words, read how it works, take the tour, or see the keyboard shortcuts. Opens with ?. */
export function HelpPanel() {
  const setDialog = useOperator((s) => s.setDialog)
  const [tab, setTab] = useState<'topics' | 'keys'>('topics')
  const [query, setQuery] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => { input.current?.focus() }, [])
  const found = useMemo(() => searchHelp(HELP_TOPICS, query), [query])
  const topic = found.find((t) => t.id === openId) ?? found[0] ?? null
  const tabCls = (on: boolean) => `px-4 py-2 text-sm ${on ? 'border-b-2 border-preview text-ink' : 'text-muted hover:text-ink'}`

  return (
    <Modal title="Help" width={860}>
      <div className="flex max-h-[74vh] flex-col gap-3">
        <div role="tablist" className="flex items-center gap-1 border-b border-line">
          <button role="tab" aria-selected={tab === 'topics'} className={tabCls(tab === 'topics')} onClick={() => setTab('topics')}>Help topics</button>
          <button role="tab" aria-selected={tab === 'keys'} className={tabCls(tab === 'keys')} onClick={() => setTab('keys')}>Keyboard shortcuts</button>
          <button className={`${btn} ml-auto mb-1`} onClick={() => setDialog('tour')}>Take the Getting Started tour</button>
          <span className="mb-1 ml-2 hidden sm:inline-flex" title="CueDeck"><BrandLockup height={22} /></span>
        </div>
        {tab === 'keys' ? <div className="overflow-auto pr-1"><ShortcutList /></div> : (
          <div className="flex min-h-0 flex-1 flex-col gap-3">
            <label className="flex items-center gap-2 rounded border border-line bg-base px-3 py-2 text-sm">
              <Search size={15} aria-hidden className="text-muted" />
              <input ref={input} value={query} onChange={(e) => { setQuery(e.target.value); setOpenId(null) }} placeholder="Search Help: try “chords”, “backup” or “zoom”" aria-label="Search Help"
                className="min-w-0 flex-1 bg-transparent text-ink outline-none" />
              {query && <button className="text-xs text-muted hover:text-ink" onClick={() => setQuery('')}>Clear</button>}
            </label>
            <div className="grid min-h-0 flex-1 grid-cols-[240px_1fr] gap-4">
              <ul className="max-h-[52vh] overflow-auto rounded border border-line" aria-label="Help topics">
                {found.map((t) => (
                  <li key={t.id}>
                    <button onClick={() => setOpenId(t.id)} aria-current={topic?.id === t.id} className={`block w-full border-b border-line px-3 py-2 text-left text-sm last:border-b-0 ${topic?.id === t.id ? 'bg-preview/15 text-ink' : 'text-muted hover:bg-raised hover:text-ink'}`}>{t.title}</button>
                  </li>
                ))}
                {found.length === 0 && <li className="px-3 py-4 text-sm text-muted" role="status">Nothing matches “{query}”. Try a different word, like “song”, “screen” or “phone”.</li>}
              </ul>
              <article className="max-h-[52vh] overflow-auto pr-1 text-sm">
                {topic && (
                  <>
                    <h3 className="mb-2 text-[15px] font-semibold">{topic.title}</h3>
                    {topic.body.map((p, i) => <p key={i} className="mb-2 text-muted">{p}</p>)}
                  </>
                )}
              </article>
            </div>
          </div>
        )}
      </div>
    </Modal>
  )
}
