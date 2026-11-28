import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronUp, Radio } from 'lucide-react'
import type { ViewerChatState } from '@shared/viewerChat'
import { MAX_QUICK_TEXT } from '@shared/chat'
import { useOverlays } from './overlayStore'
import { useOperator } from './store'

const chip = 'rounded border px-2 py-0.5 text-xs border-line bg-raised hover:border-muted'
const time = (at: number): string => new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
const BADGE = { youtube: { label: 'YouTube', cls: 'bg-[#ff0033] text-white' }, twitch: { label: 'Twitch', cls: 'bg-[#9146ff] text-white' } } as const
const STATE = { off: 'off', connecting: 'connecting…', live: 'reading', error: 'problem' } as const

/** Messages from people watching online (YouTube, Twitch). Read only; one click puts a question or prayer request on a screen. */
export function ViewerChatBar() {
  const on = useOperator((s) => s.settings.viewerChat?.on)
  const quick = useOverlays((s) => s.quick)
  const [chat, setChat] = useState<ViewerChatState>({ messages: [], sources: [] })
  const [open, setOpen] = useState(false)
  const [seen, setSeen] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    void window.api.viewerChat.state().then((s) => { if (s) setChat(s) }).catch(() => undefined)
    return window.api.viewerChat.onUpdate(setChat)
  }, [])
  useEffect(() => { const el = listRef.current; if (el && open) el.scrollTop = el.scrollHeight }, [chat.messages.length, open])
  useEffect(() => { if (open) setSeen(chat.messages.length) }, [open, chat.messages.length])
  if (!on) return null
  const unread = Math.max(0, chat.messages.length - seen)
  const last = chat.messages[chat.messages.length - 1]
  const active = chat.sources.filter((s) => s.state !== 'off')
  return (
    <section aria-label="Viewer chat" className="border-t border-line bg-panel">
      <div className="flex items-center gap-3 px-4 py-1 text-xs text-muted">
        <button aria-expanded={open} onClick={() => setOpen(!open)} className="flex items-center gap-1 rounded px-1.5 py-1 text-ink hover:bg-raised">
          {open ? <ChevronDown size={14} /> : <ChevronUp size={14} />} <Radio size={13} aria-hidden /> Viewer chat
          {unread > 0 && !open && <span className="ml-1 rounded-full bg-live px-1.5 text-[10px] font-bold text-white" role="status" aria-label={`${unread} new`}>{unread}</span>}
        </button>
        {active.map((s) => <span key={s.platform} className={s.state === 'error' ? 'text-warn' : ''} title={s.message ?? undefined}>{BADGE[s.platform].label}: {STATE[s.state]}{s.state === 'error' && s.message ? ` — ${s.message}` : ''}</span>)}
        {!open && last && <span className="min-w-0 truncate">{last.author}: {last.text}</span>}
      </div>
      {open && (
        <div className="flex flex-col gap-2 px-4 pb-2 text-xs">
          <div ref={listRef} className="flex max-h-48 flex-col gap-1 overflow-auto rounded border border-line bg-base p-2" role="log" aria-live="polite">
            {chat.messages.length === 0 && <p className="text-muted">No messages yet. Messages from the live chat appear here while the stream is on.</p>}
            {chat.messages.map((m) => (
              <div key={m.id} className="flex items-start gap-2">
                <span className="w-16 shrink-0 whitespace-nowrap text-muted tabular-nums">{time(m.at)}</span>
                <span className={`shrink-0 rounded px-1 text-[10px] font-bold ${BADGE[m.platform].cls}`}>{BADGE[m.platform].label}</span>
                <span className="w-28 shrink-0 truncate font-semibold text-ink" style={m.color ? { color: m.color } : undefined} title={m.author}>{m.author}</span>
                <span className="min-w-0 flex-1 break-words text-ink">{m.text}</span>
                <span className="flex shrink-0 gap-1">
                  <button className={chip} title="Show this over the audience screen (it hides itself)" onClick={() => void quick({ text: `${m.author}: ${m.text}`.slice(0, MAX_QUICK_TEXT), target: 'audience' })}>To audience</button>
                  <button className={chip} title="Show this on the stage display" onClick={() => void quick({ text: `${m.author}: ${m.text}`.slice(0, MAX_QUICK_TEXT), target: 'stage' })}>To stage</button>
                </span>
              </div>
            ))}
          </div>
          <div className="flex justify-end"><button className={chip} disabled={chat.messages.length === 0} onClick={() => void window.api.viewerChat.clear()}>Clear</button></div>
        </div>
      )}
    </section>
  )
}

/** Messages the main process has for the operator (a scheduled stream started, for example), shown as toasts. */
export function useAppMessages(): void {
  useEffect(() => window.api.app.onMessage((m) => {
    const op = useOperator.getState()
    if (m.kind === 'notice') op.setNotice(m.text); else op.showInfo(m.text)
  }), [])
}
