import { useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Copy, Plus, Send, Trash2, Tv, X } from 'lucide-react'
import { allTimers, DEFAULT_MESSAGE } from '@shared/overlays'
import { allLayouts, BUILTIN_LAYOUTS, layoutById, SAMPLE_FEED, FRAME_CAPTIONS, STAGE_KIND_LABELS } from '@shared/stage'
import type { MessageDef, StageElement, StageElementKind, StageLayout } from '@shared/types'
import { useNow } from '../components/OverlayLayer'
import { StageSurface } from '../stage/StageView'
import { ColorInput, ed, EditorShell, Slider } from './EditorShell'
import { useOverlays } from './overlayStore'
import { ScreenPanel } from './ScreenPanel'
import { useOperator } from './store'
import { confirmAsk } from './confirm'

const uid = (p: string) => `${p}-${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`
const KINDS = Object.keys(STAGE_KIND_LABELS) as StageElementKind[]
const CUSTOM_ID = 'stage:custom'
const TIMER_KIND: Record<string, string> = { countdown: 'countdown', countup: 'elapsed time', toTime: 'countdown to time', clock: 'time of day' }
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

interface Drag { id: string; mode: 'move' | 'resize'; sx: number; sy: number; x: number; y: number; w: number; h: number }

/**
 * The stage (confidence monitor) designer: arrange what your band or speaker sees, send them a message, and keep quick messages
 * ready. Built-in layouts are copied before they are edited, so they are never lost.
 */
export function StageEditor() {
  const { settings, saveSetting, setDialog } = useOperator()
  const { state, cmd } = useOverlays()
  const now = useNow(500)
  const [selId, setSelId] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [size, setSize] = useState(100)
  const area = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const layout = layoutById(settings.stageLayouts, settings.stageLayoutId)
  const builtin = layout.id.startsWith('builtin:')
  const el = layout.elements.find((e) => e.id === selId) ?? null
  const mine = settings.stageLayouts
  const saveLayouts = (next: StageLayout[]) => void saveSetting('stageLayouts', next)
  const patchLayout = (p: Partial<StageLayout>) => saveLayouts(mine.map((l) => (l.id === layout.id ? { ...l, ...p } : l)))
  const patchEl = (id: string, p: Partial<StageElement>) => patchLayout({ elements: layout.elements.map((e) => (e.id === id ? { ...e, ...p } : e)) })
  const copyOf = (name: string): StageLayout => ({ ...layout, id: uid('layout'), name, elements: layout.elements.map((e) => ({ ...e, id: uid('e') })) })
  const duplicate = () => { const c = copyOf(builtin ? `${layout.name} (mine)` : `${layout.name} copy`); saveLayouts([...mine, c]); void saveSetting('stageLayoutId', c.id); setSelId(null) }
  const add = (kind: StageElementKind) => {
    const n: StageElement = { id: uid('e'), kind, x: 10, y: 10, w: kind === 'current' || kind === 'chords' || kind === 'notes' ? 60 : 30, h: kind === 'current' || kind === 'chords' || kind === 'notes' ? 40 : 12, fontScale: 100, color: '#ffffff', align: kind === 'current' ? 'center' : 'left', bold: kind === 'current', timerId: null, showLabel: false }
    patchLayout({ elements: [...layout.elements, n] }); setSelId(n.id)
  }
  const liveNow = useOperator((st) => st.live)
  const stageMsgs = settings.messages.filter((m) => m.target !== 'audience')
  const shown = (id: string) => state.messages.some((m) => m.key === id && (m.hideAt === null || now < m.hideAt))
  const sendCustom = () => {
    const t = text.trim()
    if (!t) return
    const m: MessageDef = { id: CUSTOM_ID, name: 'Custom stage message', text: t.slice(0, 200), ...DEFAULT_MESSAGE, target: 'stage', fontScale: size }
    void cmd({ type: 'showMessage', message: m })
  }
  const saveMsgs = (next: MessageDef[]) => void saveSetting('messages', next)

  const start = (e: React.PointerEvent, x: StageElement, mode: Drag['mode']) => {
    e.stopPropagation(); setSelId(x.id)
    if (builtin) return
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    drag.current = { id: x.id, mode, sx: e.clientX, sy: e.clientY, x: x.x, y: x.y, w: x.w, h: x.h }
  }
  const move = (e: React.PointerEvent) => {
    const d = drag.current, box = area.current
    if (!d || !box) return
    const r = box.getBoundingClientRect()
    const dx = ((e.clientX - d.sx) / r.width) * 100, dy = ((e.clientY - d.sy) / r.height) * 100
    if (d.mode === 'move') patchEl(d.id, { x: clamp(Math.round((d.x + dx) * 2) / 2, 0, 100 - d.w), y: clamp(Math.round((d.y + dy) * 2) / 2, 0, 100 - d.h) })
    else patchEl(d.id, { w: clamp(Math.round((d.w + dx) * 2) / 2, 3, 100 - d.x), h: clamp(Math.round((d.h + dy) * 2) / 2, 3, 100 - d.y) })
  }
  const end = () => { drag.current = null }

  return (
    <EditorShell title="Stage display" icon={<Tv size={17} />} onClose={() => setDialog(null)}
      footer={<><span className="text-xs text-muted">Layout: <b className="text-ink">{layout.name}</b>{builtin ? ' (built in, read only)' : ''}</span><button className={`${ed.primary} ml-auto`} onClick={() => setDialog(null)}>Done</button></>}>
      {/* left: messages and layouts */}
      <aside aria-label="Messages and layouts" className="flex w-[340px] shrink-0 flex-col gap-5 overflow-auto border-r border-line bg-panel p-4">
        <section className="flex flex-col gap-2">
          <h3 className={ed.section}>Custom text message</h3>
          <textarea aria-label="Custom text message" value={text} maxLength={200} rows={3} onChange={(e) => setText(e.target.value)} placeholder="Enter text to show on stage (for example “Next song”, “Prayer time”, “Wrap up”)" className={`${ed.field} resize-none`} />
          <Slider label="Message size" value={size} min={60} max={200} step={10} unit="%" onChange={setSize} />
          <div className="flex items-center gap-2">
            <button className={`${ed.primary} flex-1`} disabled={!text.trim()} onClick={sendCustom}><Send size={14} /> Send to Stage Display</button>
            <button className={ed.btn} disabled={!shown(CUSTOM_ID)} onClick={() => { void cmd({ type: 'hideMessage', id: CUSTOM_ID }); setText('') }}>Clear</button>
            <span className="text-xs tabular-nums text-muted">{text.length}/200</span>
          </div>
          <p className="text-xs text-muted">Only the stage display shows this. The audience never sees it.</p>
        </section>
        <section className="flex flex-col gap-2">
          <h3 className={ed.section}>Quick messages</h3>
          <div className="flex flex-wrap gap-1.5">
            {stageMsgs.map((m) => (
              <span key={m.id} className="flex items-center overflow-hidden rounded-lg border border-line bg-raised text-xs">
                <button aria-pressed={shown(m.id)} onClick={() => void cmd(shown(m.id) ? { type: 'hideMessage', id: m.id } : { type: 'showMessage', message: m })} className={`px-2.5 py-1.5 ${shown(m.id) ? 'bg-preview font-semibold text-onaccent' : 'text-ink hover:bg-base'}`}>{m.text.slice(0, 28) || m.name}</button>
                <button aria-label={`Remove ${m.name}`} onClick={() => { void cmd({ type: 'hideMessage', id: m.id }); saveMsgs(settings.messages.filter((x) => x.id !== m.id)) }} className="px-1.5 text-muted hover:text-live"><X size={12} /></button>
              </span>
            ))}
            {stageMsgs.length === 0 && <p className="text-xs text-muted">No quick messages yet.</p>}
          </div>
          <div className="flex gap-1.5">
            {['Next song', 'Prayer time', 'Wrap up', 'Slow down', 'Break'].filter((t) => !stageMsgs.some((m) => m.text === t)).slice(0, 3).map((t) => (
              <button key={t} className={ed.btn} disabled={settings.messages.length >= 50} onClick={() => saveMsgs([...settings.messages, { id: uid('msg'), name: `Stage: ${t}`, text: t, ...DEFAULT_MESSAGE, target: 'stage', autoHideSec: 15, fontScale: 120 }])}><Plus size={12} /> {t}</button>
            ))}
          </div>
        </section>
        <section className="flex flex-col gap-2">
          <h3 className={ed.section}>Stage layout</h3>
          <ul aria-label="Stage layouts" className="flex flex-col gap-1">
            {allLayouts(mine).map((l) => (
              <li key={l.id}>
                <button aria-current={l.id === layout.id} onClick={() => { void saveSetting('stageLayoutId', l.id); setSelId(null) }}
                  className={`flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs ${l.id === layout.id ? 'border-preview bg-preview/10 text-ink' : 'border-line bg-raised text-muted hover:text-ink'}`}>
                  <span className="min-w-0 flex-1 truncate">{l.name}</span>{l.id.startsWith('builtin:') && <span className="text-[10px] uppercase tracking-wide">built in</span>}
                </button>
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <button className={ed.btn} disabled={allLayouts(mine).length >= 40} onClick={duplicate}><Copy size={13} /> {builtin ? 'Edit a copy' : 'Duplicate'}</button>
            {!builtin && <button className={`${ed.btn} hover:border-live`} onClick={async () => { if (await confirmAsk(`Delete the layout “${layout.name}”?`)) { saveLayouts(mine.filter((l) => l.id !== layout.id)); void saveSetting('stageLayoutId', BUILTIN_LAYOUTS[0].id); setSelId(null) } }}><Trash2 size={13} /> Delete</button>}
          </div>
        </section>
      </aside>

      {/* centre: the layout */}
      <main className="flex min-w-0 flex-1 flex-col gap-3 overflow-auto p-4">
        <div className="flex flex-wrap items-center gap-1.5" role="toolbar" aria-label="Add to the layout">
          <span className={ed.section}>Add</span>
          {KINDS.map((k) => <button key={k} disabled={builtin} onClick={() => add(k)} className={ed.btn} title={STAGE_KIND_LABELS[k]}><Plus size={12} /> {STAGE_KIND_LABELS[k].replace(/ \(.*\)/, '').replace('Presenter notes', 'Notes').replace('Song or presentation title', 'Title').replace('Video or audio time left', 'Video time')}</button>)}
        </div>
        {builtin && <p className="rounded-lg border border-line bg-panel p-2.5 text-xs text-muted">This is a built-in layout. <button className="text-preview underline" onClick={duplicate}>Make an editable copy</button> to move, resize and restyle what appears.</p>}
        <div ref={area} aria-label="Stage layout canvas" className="relative aspect-video w-full select-none overflow-hidden rounded-xl border border-line" onPointerDown={() => setSelId(null)}>
          <StageSurface feed={SAMPLE_FEED} layout={layout} overlay={state} settings={settings} now={now} media={{ asset: { id: 0, kind: 'video', title: 'Video' }, positionMs: 45000, durationMs: 210000, status: 'playing' }} live={liveNow} />
          {layout.elements.map((x) => {
            const sel = x.id === selId
            return (
              <div key={x.id} role="button" tabIndex={0} aria-label={`${STAGE_KIND_LABELS[x.kind]} box`} aria-pressed={sel} onPointerDown={(e) => start(e, x, 'move')} onPointerMove={move} onPointerUp={end}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') setSelId(x.id)
                  if (e.key === 'Delete' && !builtin && sel) { patchLayout({ elements: layout.elements.filter((y) => y.id !== x.id) }); setSelId(null) }
                  // Arrow keys nudge the box (Shift: 5 at a time); with Alt they change its size.
                  const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
                  if (d && sel && !builtin) {
                    e.preventDefault()
                    const st = e.shiftKey ? 5 : 0.5
                    if (e.altKey) patchEl(x.id, { w: clamp(x.w + d[0] * st, 3, 100 - x.x), h: clamp(x.h + d[1] * st, 3, 100 - x.y) })
                    else patchEl(x.id, { x: clamp(x.x + d[0] * st, 0, 100 - x.w), y: clamp(x.y + d[1] * st, 0, 100 - x.h) })
                  }
                }}
                style={{ position: 'absolute', left: `${x.x}%`, top: `${x.y}%`, width: `${x.w}%`, height: `${x.h}%`, cursor: builtin ? 'pointer' : 'move', outline: sel ? '2px solid #3aa6ff' : '1px dashed rgba(255,255,255,0.28)', touchAction: 'none' }}>
                {sel && <span className="pointer-events-none absolute -top-5 left-0 rounded bg-[#3aa6ff] px-1.5 py-0.5 text-[10px] font-semibold text-black">{STAGE_KIND_LABELS[x.kind].split(' (')[0]}</span>}
                {sel && !builtin && <div aria-label="Resize" onPointerDown={(e) => start(e, x, 'resize')} onPointerMove={move} onPointerUp={end} style={{ position: 'absolute', right: -6, bottom: -6, width: 12, height: 12, background: '#3aa6ff', cursor: 'nwse-resize', borderRadius: 2 }} />}
              </div>
            )
          })}
        </div>
        <p className="text-xs text-muted">The preview uses sample lyrics. Drag a box to move it and its blue corner to resize it; with a box picked, the arrow keys nudge it (Shift for bigger steps, Alt to resize). The real stage shows what is live.</p>
        <ScreenPanel kind="stage" />
      </main>

      {/* right: inspector */}
      <aside aria-label="Inspector" className="flex w-[300px] shrink-0 flex-col gap-4 overflow-auto border-l border-line bg-panel p-4">
        {el ? (
          <fieldset disabled={builtin} className="flex flex-col gap-3">
            <h3 className="text-sm font-semibold text-ink">{STAGE_KIND_LABELS[el.kind]}</h3>
            <Slider label="Text size" value={el.fontScale} min={30} max={400} step={10} unit="%" onChange={(v) => patchEl(el.id, { fontScale: v })} />
            <ColorInput label="Color" value={el.color} onChange={(v) => patchEl(el.id, { color: v })} />
            <label className={ed.label}>Align<select className={ed.field} value={el.align} onChange={(e) => patchEl(el.id, { align: e.target.value as StageElement['align'] })}><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select></label>
            <label className="flex items-center gap-2 text-xs text-muted"><input type="checkbox" checked={el.bold} onChange={(e) => patchEl(el.id, { bold: e.target.checked })} /> Bold</label>
            <div className="flex flex-col gap-2 rounded-lg border border-line p-2.5">
              <label className="flex items-center gap-2 text-xs text-muted"><input type="checkbox" checked={!!el.frame} onChange={(e) => patchEl(el.id, { frame: e.target.checked, frameColor: el.frameColor ?? '#d8dce4' })} /> Frame with a caption</label>
              {el.frame && (
                <>
                  <ColorInput label="Frame and caption colour" value={el.frameColor ?? '#d8dce4'} onChange={(v) => patchEl(el.id, { frameColor: v })} />
                  <label className={ed.label}>Caption<input className={ed.field} maxLength={40} value={el.caption ?? ''} placeholder={FRAME_CAPTIONS[el.kind]} onChange={(e) => patchEl(el.id, { caption: e.target.value.replace(/[<>]/g, '') })} /></label>
                </>
              )}
            </div>
            {['next', 'nextItem', 'notes', 'videoTime'].includes(el.kind) && <label className="flex items-center gap-2 text-xs text-muted"><input type="checkbox" checked={el.showLabel} onChange={(e) => patchEl(el.id, { showLabel: e.target.checked })} /> Show a small label</label>}
            {el.kind === 'timer' && (
              <label className={ed.label}>Which timer
                <select className={ed.field} value={el.timerId ?? ''} onChange={(e) => patchEl(el.id, { timerId: e.target.value || null })}>
                  <option value="">First timer</option>{allTimers(settings).map((t) => <option key={t.id} value={t.id}>{t.name} ({TIMER_KIND[t.kind]})</option>)}
                </select>
                {settings.timers.length === 0 && <span>No timers yet. Make one in the Countdown workspace.</span>}
              </label>
            )}
            <div className="grid grid-cols-4 gap-2">
              {(['x', 'y', 'w', 'h'] as const).map((k) => <label key={k} className={ed.label}>{k === 'x' ? 'Left' : k === 'y' ? 'Top' : k === 'w' ? 'Wide' : 'High'}<input type="number" aria-label={k} min={0} max={100} step={0.5} value={el[k]} onChange={(e) => patchEl(el.id, { [k]: clamp(Number(e.target.value), k === 'w' || k === 'h' ? 3 : 0, 100) })} className={ed.field} /></label>)}
            </div>
            <div className="flex gap-2">
              <button className={ed.btn} onClick={() => { const i = layout.elements.findIndex((e) => e.id === el.id); if (i < layout.elements.length - 1) { const n = [...layout.elements]; [n[i], n[i + 1]] = [n[i + 1], n[i]]; patchLayout({ elements: n }) } }}><ArrowUp size={13} /> Forward</button>
              <button className={ed.btn} onClick={() => { const i = layout.elements.findIndex((e) => e.id === el.id); if (i > 0) { const n = [...layout.elements]; [n[i], n[i - 1]] = [n[i - 1], n[i]]; patchLayout({ elements: n }) } }}><ArrowDown size={13} /> Back</button>
              <button className={`${ed.btn} hover:border-live`} onClick={() => { patchLayout({ elements: layout.elements.filter((e) => e.id !== el.id) }); setSelId(null) }}><Trash2 size={13} /></button>
            </div>
          </fieldset>
        ) : <p className="text-xs text-muted">Click a box on the layout to change its size, color and position.</p>}
        <fieldset disabled={builtin} className="flex flex-col gap-3 border-t border-line pt-4">
          <h3 className={ed.section}>Layout</h3>
          <label className={ed.label}>Name<input key={layout.id} className={ed.field} defaultValue={layout.name} maxLength={60} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== layout.name) patchLayout({ name: v }) }} /></label>
          <ColorInput label="Background" value={layout.background} onChange={(v) => patchLayout({ background: v })} />
          <label className="flex items-start gap-2 text-xs text-muted"><input type="checkbox" className="mt-0.5" checked={layout.highContrast} onChange={(e) => patchLayout({ highContrast: e.target.checked })} /><span><b className="block text-sm text-ink">High contrast</b>White text on black, with yellow for what is next.</span></label>
          <label className="flex items-start gap-2 text-xs text-muted"><input type="checkbox" className="mt-0.5" checked={!!layout.autoFill} onChange={(e) => patchLayout({ autoFill: e.target.checked })} /><span><b className="block text-sm text-ink">Auto-fit text</b>Lyrics grow or shrink to fill their box, so a long slide stays readable and a short one stays big.</span></label>
        </fieldset>
      </aside>
    </EditorShell>
  )
}
