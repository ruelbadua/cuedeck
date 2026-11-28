import { useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { ArrowLeft, ArrowRight, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Globe, MousePointer2, Pause, Play, RotateCw, Volume2, VolumeX, X } from 'lucide-react'
import { WEB_KEYS, type WebControlCommand, type WebKey, type WebSnapshot } from '@shared/webControl'
import { webLabel } from '@shared/web'
import { useOperator } from './store'

const tool = 'grid h-9 w-9 place-items-center rounded-lg border border-line bg-raised text-ink hover:border-muted disabled:opacity-40'
const KEY_MAP: Record<string, WebKey> = { ' ': 'Space', Spacebar: 'Space' }

/**
 * Controls for a web page that is live (Canva, Google Slides, Figma, YouTube…): sound, reload, back and forward, previous and next
 * (the arrow keys most presentation sites use), scrolling, play and pause, and "Control" to click, scroll and type on the page itself,
 * watching a live picture of what the audience sees. Everything acts on the audience screens; the operator keeps the keyboard.
 */
export function WebControls() {
  const live = useOperator((s) => s.live)
  const web = live.current?.elements?.find((e) => e.kind === 'web')
  const [muted, setMuted] = useState(false)
  const [control, setControl] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const send = useCallback(async (c: WebControlCommand) => {
    try {
      const r = await window.api.web.control(c)
      setMsg(r.ok ? null : r.message ?? 'That did not reach the page.')
    } catch (e) { setMsg((e as Error).message) }
  }, [])
  useEffect(() => { setMuted(false) }, [web?.text])
  if (!web || live.black) return null
  return (
    <section aria-label="Web page controls" className="flex flex-col gap-2 rounded-xl border border-line bg-panel p-2">
      <div className="flex items-center gap-1.5 text-xs text-muted"><Globe size={13} aria-hidden className="text-preview" /><span className="min-w-0 flex-1 truncate">Web page: <b className="text-ink">{webLabel(web.text)}</b></span></div>
      <div className="flex flex-wrap gap-1.5" role="toolbar" aria-label="Control the live web page">
        <button className={`${tool} ${muted ? '' : 'border-preview text-preview'}`} aria-pressed={!muted} aria-label={muted ? 'Turn the page sound on' : 'Mute the page'} title={muted ? 'Sound off: click to turn it on' : 'Sound on: click to mute'}
          onClick={() => { const m = !muted; setMuted(m); void send({ type: 'mute', muted: m }) }}>{muted ? <VolumeX size={16} /> : <Volume2 size={16} />}</button>
        <button className={tool} aria-label="Reload the page" title="Reload the page" onClick={() => void send({ type: 'reload' })}><RotateCw size={16} /></button>
        <button className={tool} aria-label="Page back" title="Back (the page's own history)" onClick={() => void send({ type: 'back' })}><ArrowLeft size={16} /></button>
        <button className={tool} aria-label="Page forward" title="Forward" onClick={() => void send({ type: 'forward' })}><ArrowRight size={16} /></button>
        <button className={tool} aria-label="Previous on the page" title="Previous (Left arrow on the page: previous slide in Canva, Google Slides, Figma)" onClick={() => void send({ type: 'key', key: 'ArrowLeft' })}><ChevronLeft size={18} /></button>
        <button className={tool} aria-label="Next on the page" title="Next (Right arrow on the page)" onClick={() => void send({ type: 'key', key: 'ArrowRight' })}><ChevronRight size={18} /></button>
        <button className={tool} aria-label="Scroll up" title="Scroll up" onClick={() => void send({ type: 'wheel', x: 0.5, y: 0.5, dy: -500 })}><ChevronUp size={16} /></button>
        <button className={tool} aria-label="Scroll down" title="Scroll down" onClick={() => void send({ type: 'wheel', x: 0.5, y: 0.5, dy: 500 })}><ChevronDown size={16} /></button>
        <button className={tool} aria-label="Play the video on the page" title="Play the video or audio on the page" onClick={() => void send({ type: 'media', action: 'play' })}><Play size={15} /></button>
        <button className={tool} aria-label="Pause the video on the page" title="Pause it" onClick={() => void send({ type: 'media', action: 'pause' })}><Pause size={15} /></button>
        <button className={`${tool} ${control ? 'border-preview bg-preview/15 text-preview' : ''}`} aria-pressed={control} aria-label="Control the page with the mouse and keyboard" title="Control: click, scroll and type on the page, watching what the audience sees"
          onClick={() => setControl(!control)}><MousePointer2 size={16} /></button>
      </div>
      {msg && <p role="status" className="text-xs text-warn">{msg}</p>}
      {control && <WebControlPad send={send} onClose={() => setControl(false)} />}
    </section>
  )
}

/**
 * A live picture of the page as the audience sees it. Click, scroll and type on it, and it happens on the audience screen. No pointer
 * ever shows there: after each click the page is told the mouse has left, so hover bars and tooltips disappear too (hold Alt while
 * clicking to keep pointing, for menus that open on hover). `large` is the big version in the slide view.
 */
export function WebControlPad({ send, onClose, large = false }: { send: (c: WebControlCommand) => Promise<void>; onClose: () => void; large?: boolean }) {
  const [snap, setSnap] = useState<WebSnapshot | null>(null)
  const [waiting, setWaiting] = useState(true)
  const pad = useRef<HTMLDivElement>(null)
  const busy = useRef(false)
  const refresh = useCallback(async () => {
    if (busy.current) return
    busy.current = true
    try { setSnap(await window.api.web.snapshot(large)) } catch { setSnap(null) } finally { busy.current = false; setWaiting(false) }
  }, [large])
  useEffect(() => {
    void refresh()
    const t = setInterval(() => void refresh(), large ? 200 : 300)
    pad.current?.focus()
    return () => clearInterval(t)
  }, [refresh])
  const at = (e: { clientX: number; clientY: number }) => {
    const r = pad.current!.querySelector('img')!.getBoundingClientRect()
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) }
  }
  const key = (e: ReactKeyboardEvent) => {
    const k = (KEY_MAP[e.key] ?? e.key) as WebKey
    if (e.key === 'Escape' && e.shiftKey) { onClose(); return }
    if (!(WEB_KEYS as readonly string[]).includes(k)) return
    e.preventDefault(); e.stopPropagation() // these keys go to the page, not to the app's own shortcuts
    void send({ type: 'key', key: k }).then(refresh)
  }
  return (
    <div className="flex flex-col gap-1.5">
      <div ref={pad} tabIndex={0} role="application" aria-label="The live web page: click, scroll and use the arrow keys to control it" onKeyDown={key}
        className="relative overflow-hidden rounded-lg border-2 border-preview bg-black outline-none focus-visible:ring-2 focus-visible:ring-preview">
        {snap ? (
          <img src={snap.image} alt="The live web page" draggable={false} className="block w-full cursor-pointer select-none"
            onClick={(e) => { pad.current?.focus(); void send({ type: 'click', ...at(e), ...(e.altKey ? { keepHover: true } : {}) }).then(refresh) }}
            onWheel={(e) => void send({ type: 'wheel', ...at(e), dy: Math.max(-1200, Math.min(1200, e.deltaY * 2)) })} />
        ) : <div className="grid aspect-video place-items-center p-4 text-center text-xs text-muted">{waiting ? 'Looking for the page…' : 'The audience screen is not showing a web page right now.'}</div>}
      </div>
      <p className="flex items-center gap-1 text-[11px] leading-snug text-muted">
        <span className="min-w-0 flex-1">{large
          ? 'You are controlling the audience screen: this is what they see. Click, scroll and use the arrow keys, Space, Page Up/Down; no mouse pointer shows there. Hold Alt while clicking to keep pointing (menus that open on hover).'
          : 'Click, scroll and use the arrow keys, Space, Page Up/Down here: it all happens on the audience screen, without a mouse pointer.'}</span>
        <button aria-label="Stop controlling the page" title="Stop controlling" className="rounded p-1 hover:bg-raised hover:text-ink" onClick={onClose}><X size={13} /></button>
      </p>
    </div>
  )
}
