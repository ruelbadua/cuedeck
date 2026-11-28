import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronUp, MessageSquare } from 'lucide-react'
import { MAX_CHAT_TEXT } from '@shared/chat'
import { useChat } from './chatStore'
import { useOverlays } from './overlayStore'
import { useOperator } from './store'

const chip = 'rounded border px-2 py-0.5 text-xs border-line bg-raised hover:border-muted'
const time = (at: number): string => new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

/** Messages from phones on the network, and the operator's replies. A phone message can be put on a screen with one click. */
export function ChatBar() {
  const { messages, unread, open, setOpen, send, clear } = useChat()
  const quick = useOverlays((s) => s.quick)
  const remoteOn = useOperator((s) => s.settings.network.remoteEnabled)
  const [text, setText] = useState('')
  const listRef = useRef<HTMLDivElement>(null)
  useEffect(() => { const el = listRef.current; if (el && open) el.scrollTop = el.scrollHeight }, [messages.length, open])
  const last = messages.length ? messages[messages.length - 1] : null
  const submit = (): void => { const t = text.trim(); if (!t) return; void send(t); setText('') }

  return (
    <section aria-label="Chat with phones" className="border-t border-line bg-panel">
      <div className="flex items-center gap-3 px-4 py-1 text-xs text-muted">
        <button aria-expanded={open} onClick={() => setOpen(!open)} className="flex items-center gap-1 rounded px-1.5 py-1 text-ink hover:bg-raised">
          {open ? <ChevronDown size={14} /> : <ChevronUp size={14} />} <MessageSquare size={13} aria-hidden /> Phone chat
          {unread > 0 && <span className="ml-1 rounded-full bg-live px-1.5 text-[10px] font-bold text-white" role="status" aria-label={`${unread} new message${unread === 1 ? '' : 's'}`}>{unread}</span>}
        </button>
        {!remoteOn && <span>Turn on the phone remote in Settings to chat with phones.</span>}
        {remoteOn && !open && last && <span className="truncate">{last.name}: {last.text}</span>}
        {remoteOn && !open && !last && <span>No messages yet.</span>}
      </div>
      {open && (
        <div className="flex flex-col gap-2 px-4 pb-2 text-xs">
          <div ref={listRef} className="flex max-h-40 flex-col gap-1 overflow-auto rounded border border-line bg-base p-2" role="log" aria-live="polite">
            {messages.length === 0 && <p className="text-muted">No messages yet. Phones signed in to the remote can send you a note, and you can reply here.</p>}
            {messages.map((m) => (
              <div key={m.id} className="flex items-start gap-2">
                <span className="w-12 shrink-0 text-muted tabular-nums">{time(m.at)}</span>
                <span className={`w-24 shrink-0 truncate font-semibold ${m.from === 'operator' ? 'text-preview' : 'text-ink'}`} title={m.name}>{m.name}</span>
                <span className="min-w-0 flex-1 break-words text-ink">{m.text}</span>
                {m.from === 'phone' && (
                  <span className="flex shrink-0 gap-1">
                    <button className={chip} title="Show this over the audience screen (it hides itself)" onClick={() => void quick({ text: m.text, target: 'audience' })}>To audience</button>
                    <button className={chip} title="Show this on the stage display" onClick={() => void quick({ text: m.text, target: 'stage' })}>To stage</button>
                  </span>
                )}
              </div>
            ))}
          </div>
          <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); submit() }}>
            <input aria-label="Reply to phones" value={text} maxLength={MAX_CHAT_TEXT} onChange={(e) => setText(e.target.value)} placeholder="Reply to everyone on the remote…"
              className="min-w-0 flex-1 rounded border border-line bg-base px-2 py-1 text-sm text-ink" />
            <button type="submit" className={chip} disabled={!text.trim()}>Send</button>
            <button type="button" className={chip} disabled={messages.length === 0} onClick={() => void clear()}>Clear chat</button>
          </form>
        </div>
      )}
    </section>
  )
}
