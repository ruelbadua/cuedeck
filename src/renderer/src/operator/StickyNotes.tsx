import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { Check, GripHorizontal, Minus, Pin, PinOff, Plus, StickyNote as NoteIcon, Trash2 } from 'lucide-react'
import { MAX_NOTES, NOTE_COLORS, type NoteColor, type StickyNote } from '@shared/uiPrefs'
import { confirmAsk } from './confirm'
import { readUi, updateUi, useUi } from './uiPrefs'

/** Paper colours: the note, its header strip and the ink. Soft enough to sit on a dark window without glaring. */
export const NOTE_PAPER: Record<NoteColor, { bg: string; strip: string; ink: string; dot: string }> = {
  yellow: { bg: '#fff4a8', strip: '#f7e36b', ink: '#3d3410', dot: '#f2d43d' },
  pink: { bg: '#ffd6e3', strip: '#ffb8cf', ink: '#4a1d2c', dot: '#ff8fb3' },
  mint: { bg: '#c9f5dd', strip: '#a5ebc5', ink: '#173a28', dot: '#5fd39a' },
  sky: { bg: '#cfe8ff', strip: '#a9d3ff', ink: '#13304d', dot: '#5aa9f5' },
  lilac: { bg: '#e6dcff', strip: '#d2c2ff', ink: '#2c2050', dot: '#a58bff' },
  peach: { bg: '#ffe0c7', strip: '#ffc9a1', ink: '#4a2a12', dot: '#ff9f5a' }
}

const newId = (): string => `n${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`
/** A slight, steady tilt per note (from its id), like paper stuck on a screen. Straightens when you work on it. */
const tilt = (id: string): number => ((id.split('').reduce((a, c) => a + c.charCodeAt(0), 0) % 7) - 3) * 0.45

/** Adds a note near the middle-right of the window, a little offset from the last one, and shows the notes. */
export function addNote(color?: NoteColor): void {
  updateUi((u) => {
    if (u.notes.length >= MAX_NOTES) return u
    const n = u.notes.length
    const c = color ?? NOTE_COLORS[n % NOTE_COLORS.length]
    const note: StickyNote = { id: newId(), text: '', color: c, x: Math.min(80, 58 + (n % 5) * 3), y: Math.min(70, 18 + (n % 5) * 4), w: 260, h: 220, minimized: false, pinned: false, updatedAt: new Date().toISOString() }
    return { ...u, notesShown: true, notes: [...u.notes, note] }
  }, 0)
}

const patchNote = (id: string, p: Partial<StickyNote>, delay = 600) => updateUi((u) => ({ ...u, notes: u.notes.map((n) => (n.id === id ? { ...n, ...p } : n)) }), delay)

function ago(iso: string): string {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000)
  if (!Number.isFinite(s)) return ''
  if (s < 45) return 'just now'
  if (s < 3600) return `${Math.round(s / 60)} min ago`
  if (s < 86400) return `${Math.round(s / 3600)} h ago`
  return new Date(iso).toLocaleDateString()
}

function Note({ note, top, onFront }: { note: StickyNote; top: boolean; onFront: () => void }) {
  const paper = NOTE_PAPER[note.color]
  const [text, setText] = useState(note.text)
  const [saved, setSaved] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null)
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)
  const [colors, setColors] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const ta = useRef<HTMLTextAreaElement>(null)
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => { if (document.activeElement !== ta.current) setText(note.text) }, [note.text])
  useEffect(() => { if (!note.text && !note.minimized) ta.current?.focus() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  // Typing is saved by itself a moment after you stop.
  const type = (v: string) => {
    setText(v); setSaved('saving')
    patchNote(note.id, { text: v, updatedAt: new Date().toISOString() })
    if (savedTimer.current) clearTimeout(savedTimer.current)
    savedTimer.current = setTimeout(() => { setSaved('saved'); savedTimer.current = setTimeout(() => setSaved('idle'), 1800) }, 700)
  }
  const x = pos?.x ?? note.x, y = pos?.y ?? note.y
  const w = size?.w ?? note.w, h = size?.h ?? note.h
  const drag = (e: ReactPointerEvent<HTMLElement>) => {
    if ((e.target as Element).closest('button') || note.pinned) return
    e.preventDefault(); onFront()
    const el = e.currentTarget
    el.setPointerCapture(e.pointerId)
    const sx = e.clientX, sy = e.clientY, ox = (note.x / 100) * window.innerWidth, oy = (note.y / 100) * window.innerHeight
    let last = { x: note.x, y: note.y }
    const move = (m: PointerEvent) => {
      const nx = Math.min(window.innerWidth - 60, Math.max(0, ox + m.clientX - sx)), ny = Math.min(window.innerHeight - 40, Math.max(0, oy + m.clientY - sy))
      last = { x: (nx / window.innerWidth) * 100, y: (ny / window.innerHeight) * 100 }
      setPos(last)
    }
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); patchNote(note.id, last, 0); setPos(null) }
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up)
  }
  const resize = (e: ReactPointerEvent<HTMLElement>) => {
    e.preventDefault(); e.stopPropagation()
    const el = e.currentTarget
    el.setPointerCapture(e.pointerId)
    const sx = e.clientX, sy = e.clientY
    let last = { w: note.w, h: note.h }
    const move = (m: PointerEvent) => { last = { w: Math.min(600, Math.max(180, note.w + m.clientX - sx)), h: Math.min(700, Math.max(140, note.h + m.clientY - sy)) }; setSize(last) }
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); patchNote(note.id, last, 0); setSize(null) }
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up)
  }
  const nudge = (e: ReactKeyboardEvent) => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
    if (!d || note.pinned) return
    e.preventDefault()
    patchNote(note.id, { x: Math.min(95, Math.max(0, note.x + d[0])), y: Math.min(95, Math.max(0, note.y + d[1])) }, 300)
  }
  const remove = async () => {
    if (text.trim() && !(await confirmAsk('Delete this note? Its text cannot be brought back.', { danger: true, ok: 'Delete', title: 'Delete note' }))) return
    setLeaving(true)
    setTimeout(() => updateUi((u) => ({ ...u, notes: u.notes.filter((n) => n.id !== note.id) }), 0), 220)
  }
  const style = { left: `${x}%`, top: `${y}%`, zIndex: top ? 44 : 43, ['--tilt' as string]: `${tilt(note.id)}deg` }

  if (note.minimized) {
    return (
      <button className="sticky-note fixed flex max-w-[220px] items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold shadow-lg" style={{ ...style, background: paper.bg, color: paper.ink }}
        onClick={() => patchNote(note.id, { minimized: false }, 0)} title="Open the note" aria-label={`Open note: ${text.split('\n')[0] || 'empty'}`}>
        <NoteIcon size={14} aria-hidden /> <span className="truncate">{text.split('\n')[0] || 'Empty note'}</span>
      </button>
    )
  }
  return (
    <section role="dialog" aria-label={`Sticky note${text ? `: ${text.split('\n')[0].slice(0, 40)}` : ''}`} onPointerDown={onFront}
      className={`sticky-note fixed flex flex-col overflow-hidden rounded-2xl ${leaving ? 'note-leave' : ''} ${pos || size ? '' : 'transition-[left,top]'}`}
      style={{ ...style, width: w, height: h, background: paper.bg, color: paper.ink, boxShadow: '0 18px 38px -14px rgb(0 0 0 / .55), 0 2px 6px rgb(0 0 0 / .18)' }}>
      <span aria-hidden className="pointer-events-none absolute left-1/2 top-0 h-4 w-16 -translate-x-1/2 -translate-y-1.5 rotate-[-2deg] rounded-sm bg-white/45 shadow-sm" />
      <header onPointerDown={drag} onKeyDown={nudge} tabIndex={0} aria-label="Move the note (drag, or arrow keys)"
        className={`flex shrink-0 items-center gap-1 px-2 pb-1 pt-2 outline-none ${note.pinned ? '' : 'cursor-grab active:cursor-grabbing'}`} style={{ background: paper.strip }}>
        <GripHorizontal size={15} aria-hidden className="opacity-50" />
        <span className="min-w-0 flex-1 truncate text-[11px] font-semibold opacity-70">{saved === 'saving' ? 'Saving…' : saved === 'saved' ? <span className="inline-flex items-center gap-1"><Check size={12} aria-hidden /> Saved</span> : `Edited ${ago(note.updatedAt)}`}</span>
        <div className="relative">
          <button className="grid h-6 w-6 place-items-center rounded-full hover:bg-black/10" aria-label="Note colour" aria-expanded={colors} onClick={() => setColors(!colors)}><span className="h-3.5 w-3.5 rounded-full ring-2 ring-white/70" style={{ background: paper.dot }} /></button>
          {colors && (
            <div className="pop-in absolute right-0 top-7 z-10 flex gap-1 rounded-full bg-white/90 p-1.5 shadow-lg" onMouseLeave={() => setColors(false)}>
              {NOTE_COLORS.map((c) => <button key={c} aria-label={`Make the note ${c}`} onClick={() => { patchNote(note.id, { color: c }, 0); setColors(false) }} className={`h-5 w-5 rounded-full transition-transform hover:scale-110 ${c === note.color ? 'ring-2 ring-black/40' : ''}`} style={{ background: NOTE_PAPER[c].dot }} />)}
            </div>
          )}
        </div>
        <button className="grid h-6 w-6 place-items-center rounded-full hover:bg-black/10" aria-label="New note" title="New note" onClick={() => addNote()}><Plus size={14} /></button>
        <button className="grid h-6 w-6 place-items-center rounded-full hover:bg-black/10" aria-pressed={note.pinned} aria-label={note.pinned ? 'Unpin (let it move)' : 'Pin in place'} title={note.pinned ? 'Unpin' : 'Pin in place'} onClick={() => patchNote(note.id, { pinned: !note.pinned }, 0)}>{note.pinned ? <PinOff size={13} /> : <Pin size={13} />}</button>
        <button className="grid h-6 w-6 place-items-center rounded-full hover:bg-black/10" aria-label="Fold the note" title="Fold to a small tab" onClick={() => patchNote(note.id, { minimized: true }, 0)}><Minus size={14} /></button>
        <button className="grid h-6 w-6 place-items-center rounded-full hover:bg-black/15" aria-label="Delete the note" title="Delete" onClick={() => void remove()}><Trash2 size={13} /></button>
      </header>
      <textarea ref={ta} value={text} onChange={(e) => type(e.target.value)} maxLength={5000} placeholder="Write a note… (saved by itself)" aria-label="Note text" spellCheck
        className="min-h-0 flex-1 resize-none bg-transparent px-3 py-2 text-[15px] leading-relaxed outline-none placeholder:opacity-50" style={{ color: paper.ink, fontFamily: '"Segoe Print", "Bradley Hand", "Comic Sans MS", "Segoe UI", system-ui, sans-serif' }} />
      <footer className="flex shrink-0 items-center justify-between px-3 pb-1.5 text-[10px] opacity-50"><span>{text.length ? `${text.trim().split(/\s+/).filter(Boolean).length} words` : ''}</span></footer>
      <span onPointerDown={resize} aria-hidden title="Drag to resize" className="absolute bottom-0 right-0 h-4 w-4 cursor-nwse-resize" style={{ background: `linear-gradient(135deg, transparent 50%, ${paper.strip} 50%)` }} />
    </section>
  )
}

/** All sticky notes, floating over the app. They are saved with the layout, so they are there after a restart. */
export function StickyNotes() {
  const ui = useUi()
  const [front, setFront] = useState<string | null>(null)
  if (!ui.notesShown) return null
  return <>{ui.notes.map((n) => <Note key={n.id} note={n} top={front === n.id} onFront={() => setFront(n.id)} />)}</>
}

/** The top bar's Notes button: shows or hides the notes (and makes the first one). */
export function NotesButton({ compact }: { compact: boolean }) {
  const ui = useUi()
  const n = ui.notes.length
  const click = () => {
    if (n === 0) { addNote(); return }
    updateUi((u) => ({ ...u, notesShown: !u.notesShown, notes: u.notesShown ? u.notes : u.notes.map((x) => ({ ...x, minimized: false })) }), 0)
  }
  return (
    <span className="relative flex shrink-0">
      <button onClick={click} aria-pressed={n > 0 && ui.notesShown} aria-label={n === 0 ? 'New sticky note' : ui.notesShown ? `Hide sticky notes (${n})` : `Show sticky notes (${n})`}
        title={n === 0 ? 'Sticky note: jot down reminders for the service' : ui.notesShown ? 'Hide the sticky notes' : 'Show the sticky notes'}
        className={`flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium ${n > 0 && ui.notesShown ? 'border-warn/60 bg-warn/15 text-warn' : 'border-line text-muted hover:border-muted hover:text-ink'}`}>
        <NoteIcon size={15} aria-hidden />{!compact && <span>Notes</span>}{n > 0 && <span className="grid h-4 min-w-4 place-items-center rounded-full bg-warn px-1 text-[10px] font-bold text-black">{n}</span>}
      </button>
      {n > 0 && ui.notesShown && readUi().notes.length < MAX_NOTES && (
        <button onClick={() => addNote()} aria-label="New sticky note" title="New note" className="ml-1 grid h-8 w-8 place-items-center rounded-full border border-line text-muted hover:border-muted hover:text-ink"><Plus size={14} /></button>
      )}
      {n > 0 && !ui.notesShown && <span className="sr-only">{n} hidden notes</span>}
    </span>
  )
}
