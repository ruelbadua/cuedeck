import { useEffect, useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, Camera, Play, Plus, Square, Trash2 } from 'lucide-react'
import { TRANSITIONS } from '@shared/animation'
import { CAMERA_LAYOUTS, type CameraLayout, type CameraTarget } from '@shared/camera'
import { cueKey, describeAction, isLook, isMacro, isMacroAction, type AudioOp, type Look, type Macro, type MacroAction, type Toggle } from '@shared/macros'
import { allLayouts } from '@shared/stage'
import type { TransitionType } from '@shared/types'
import { AudioTab } from './AudioViews'
import { CameraTab } from './CameraViews'
import { btn, field, uid } from './controlUi'
import { useControl } from './controlStore'
import { NetworkTab, StreamTab } from './StreamViews'
import { useOverlays } from './overlayStore'
import { useOperator } from './store'
import { confirmAsk } from './confirm'
import { allTimers } from '@shared/overlays'


type Tab = 'macros' | 'looks' | 'audio' | 'camera' | 'stream' | 'network'
const TABS: { id: Tab; label: string }[] = [
  { id: 'macros', label: 'Macros' }, { id: 'looks', label: 'Looks' }, { id: 'audio', label: 'Audio' }, { id: 'camera', label: 'Camera' }, { id: 'stream', label: 'Streaming' }, { id: 'network', label: 'Phone and OBS' }
]

export function ControlBody() {
  const [tab, setTab] = useState<Tab>('macros')
  return (
    <section aria-label="Show control" className="flex flex-col gap-3">
      <div role="tablist" className="flex gap-1 border-b border-line">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
            className={`px-4 py-2 text-sm ${tab === t.id ? 'border-b-2 border-preview text-ink' : 'text-muted hover:text-ink'}`}>{t.label}</button>
        ))}
      </div>
      {tab === 'macros' && <MacrosTab />}
      {tab === 'looks' && <LooksTab />}
      {tab === 'audio' && <AudioTab />}
      {tab === 'camera' && <CameraTab />}
      {tab === 'stream' && <StreamTab />}
      {tab === 'network' && <NetworkTab />}
    </section>
  )
}

export function ControlProperties() {
  return (
    <aside className="flex flex-col gap-3 border-l border-line bg-panel p-4 text-sm text-muted" aria-label="Help">
      <h2 className="font-semibold text-ink">Show control</h2>
      <p><b className="text-ink">Macros</b> run several things at once (black the screen, start a timer, play music). Attach one to a slide and it runs when that slide goes live.</p>
      <p><b className="text-ink">Looks</b> are saved arrangements of props, stage layout and transition.</p>
      <p><b className="text-ink">Audio</b> plays background music in playlists with fade-out.</p>
      <p><b className="text-ink">Camera</b> shows a camera or capture card with the slides: in a corner, side by side, full screen, or with the words over it.</p>
      <p><b className="text-ink">Streaming</b> sends the audience output to YouTube, Facebook, Resi, any RTMP service or an SRT receiver, and to up to three more places at the same time.</p>
      <p><b className="text-ink">Phone and OBS</b> turns on the phone remote and the browser-source addresses for OBS and vMix.</p>
    </aside>
  )
}

// ---------------------------------------------------------------- Macros

const ACTION_KINDS = [
  ['black', 'Black screen'], ['freeze', 'Freeze output'], ['clear', 'Clear'], ['timer', 'Timer'], ['message', 'Message'], ['prop', 'Prop'],
  ['hideOverlays', 'Hide all messages and props'], ['look', 'Apply a look'], ['audio', 'Audio'], ['stage', 'Stage layout'], ['transition', 'Transition'], ['stream', 'Streaming'], ['record', 'Recording'], ['camera', 'Camera'], ['cameraSource', 'Switch camera'], ['cameraPosition', 'Camera position'], ['delay', 'Wait']
] as const
type Kind = (typeof ACTION_KINDS)[number][0]

function ActionAdder({ onAdd }: { onAdd: (a: MacroAction) => void }) {
  const settings = useOperator((s) => s.settings)
  const [kind, setKind] = useState<Kind>('black')
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const [n, setN] = useState(1)
  const layouts = allLayouts(settings.stageLayouts)
  const choose = (k: Kind): void => { setKind(k); setA(''); setB('') }

  const build = (): MacroAction | null => {
    switch (kind) {
      case 'black': case 'freeze': return { type: kind, state: (a || 'on') as Toggle }
      case 'clear': return { type: 'clear', what: (a || 'text') as 'text' | 'background' | 'all' }
      case 'timer': return b ? { type: 'timer', op: (a || 'start') as 'start' | 'pause' | 'reset', timerId: b } : null
      case 'message': return b ? { type: 'message', op: (a || 'show') as 'show' | 'hide', messageId: b } : null
      case 'prop': return b ? { type: 'prop', op: (a || 'show') as 'show' | 'hide' | 'toggle', propId: b } : null
      case 'hideOverlays': return { type: 'hideOverlays' }
      case 'look': return b ? { type: 'look', lookId: b } : null
      case 'audio': {
        const op = (a || 'resume') as AudioOp
        return op === 'playPlaylist' ? (b ? { type: 'audio', op, playlistId: b } : null) : { type: 'audio', op }
      }
      case 'stage': return b ? { type: 'stage', layoutId: b } : null
      case 'transition': return { type: 'transition', transition: (a || 'dissolve') as TransitionType, ms: null }
      case 'stream': return { type: 'stream', op: (a || 'start') as 'start' | 'stop' }
      case 'record': return { type: 'record', op: (a || 'start') as 'start' | 'stop' }
      case 'camera': return { type: 'camera', target: (b || 'stream') as CameraTarget, layout: (a || 'pip') as CameraLayout }
      case 'cameraSource': return b ? { type: 'cameraSource', sourceId: b } : null
      case 'cameraPosition': return b ? { type: 'cameraPosition', slot: Number(b) } : null
      case 'delay': return { type: 'delay', ms: Math.round(n * 1000) }
    }
  }
  const action = build()
  const ok = action !== null && isMacroAction(action)
  const sel = (value: string, set: (v: string) => void, options: [string, string][], label: string, placeholder?: string) => (
    <select aria-label={label} value={value} onChange={(e) => set(e.target.value)} className={field}>
      {placeholder && <option value="">{placeholder}</option>}
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  )
  return (
    <div className="flex flex-wrap items-center gap-2 rounded border border-line p-2">
      {sel(kind, (v) => choose(v as Kind), ACTION_KINDS.map(([k, l]) => [k, l]), 'What to do')}
      {(kind === 'black' || kind === 'freeze') && sel(a || 'on', setA, [['on', 'on'], ['off', 'off'], ['toggle', 'toggle']], 'State')}
      {kind === 'clear' && sel(a || 'text', setA, [['text', 'text'], ['background', 'background'], ['all', 'everything']], 'What to clear')}
      {kind === 'timer' && <>{sel(a || 'start', setA, [['start', 'start'], ['pause', 'pause'], ['reset', 'reset']], 'Timer action')}{sel(b, setB, allTimers(settings).map((t) => [t.id, t.name]), 'Timer', 'Choose a timer…')}</>}
      {kind === 'message' && <>{sel(a || 'show', setA, [['show', 'show'], ['hide', 'hide']], 'Message action')}{sel(b, setB, settings.messages.map((m) => [m.id, m.name]), 'Message', 'Choose a message…')}</>}
      {kind === 'prop' && <>{sel(a || 'show', setA, [['show', 'show'], ['hide', 'hide'], ['toggle', 'toggle']], 'Prop action')}{sel(b, setB, settings.props.map((p) => [p.id, p.name]), 'Prop', 'Choose a prop…')}</>}
      {kind === 'look' && sel(b, setB, settings.looks.map((l) => [l.id, l.name]), 'Look', 'Choose a look…')}
      {kind === 'audio' && <>{sel(a || 'resume', setA, [['resume', 'play / resume'], ['pause', 'pause'], ['stop', 'stop'], ['fadeOut', 'fade out'], ['next', 'next track'], ['previous', 'previous track'], ['playPlaylist', 'play a playlist']], 'Audio action')}
        {(a || 'resume') === 'playPlaylist' && sel(b, setB, settings.audioPlaylists.map((p) => [p.id, p.name]), 'Playlist', 'Choose a playlist…')}</>}
      {kind === 'stage' && sel(b, setB, layouts.map((l) => [l.id, l.name]), 'Stage layout', 'Choose a layout…')}
      {kind === 'transition' && sel(a || 'dissolve', setA, TRANSITIONS.map((t) => [t.type, t.short]), 'Transition')}
      {kind === 'stream' && sel(a || 'start', setA, [['start', 'start streaming'], ['stop', 'stop streaming']], 'Streaming action')}
      {kind === 'camera' && <>{sel(b || 'stream', setB, [['stream', 'on the stream'], ['screen', 'on the projector'], ['both', 'on both']], 'Where')}{sel(a || 'pip', setA, CAMERA_LAYOUTS.map((l) => [l.layout, l.label]), 'Camera layout')}</>}
      {kind === 'cameraSource' && sel(b, setB, (settings.camera.sources ?? []).map((c) => [c.id, c.name]), 'Camera', (settings.camera.sources ?? []).length ? 'Choose a camera…' : 'Name cameras in the Camera tab first')}
      {kind === 'cameraPosition' && sel(b, setB, (settings.camera.ptz?.presets ?? []).map((p) => [String(p.slot), p.name]), 'Camera position', (settings.camera.ptz?.presets ?? []).length ? 'Choose a position…' : 'Save positions in the Camera tab first')}
      {kind === 'record' && sel(a || 'start', setA, [['start', 'start recording'], ['stop', 'stop recording']], 'Recording action')}
      {kind === 'delay' && <label className="flex items-center gap-1 text-xs text-muted">seconds <input type="number" min={0} max={60} step={0.5} value={n} onChange={(e) => setN(Math.min(60, Math.max(0, Number(e.target.value) || 0)))} className={`${field} w-20`} /></label>}
      <button className={btn} disabled={!ok} onClick={() => { if (action) onAdd(action) }}><Plus size={14} /> Add step</button>
    </div>
  )
}

function MacrosTab() {
  const settings = useOperator((s) => s.settings)
  const save = useOperator((s) => s.saveSetting)
  const setNotice = useOperator((s) => s.setNotice)
  const [selected, setSelected] = useState<string | null>(null)
  const macros = settings.macros
  const m = macros.find((x) => x.id === selected) ?? null
  const names = useMemo(() => ({
    timers: Object.fromEntries(allTimers(settings).map((t) => [t.id, t.name])), messages: Object.fromEntries(settings.messages.map((x) => [x.id, x.name])),
    props: Object.fromEntries(settings.props.map((p) => [p.id, p.name])), looks: Object.fromEntries(settings.looks.map((l) => [l.id, l.name])),
    playlists: Object.fromEntries(settings.audioPlaylists.map((p) => [p.id, p.name])), layouts: Object.fromEntries(allLayouts(settings.stageLayouts).map((l) => [l.id, l.name])),
    cameras: Object.fromEntries((settings.camera.sources ?? []).map((c) => [c.id, c.name])),
    positions: Object.fromEntries((settings.camera.ptz?.presets ?? []).map((p) => [String(p.slot), p.name]))
  }), [settings.camera.sources, settings.camera.ptz, settings.timers, settings.countdown, settings.messages, settings.props, settings.looks, settings.audioPlaylists, settings.stageLayouts])

  const commit = (next: Macro[]): void => { void save('macros', next) }
  const patch = (p: Partial<Macro>): void => { if (m) commit(macros.map((x) => (x.id === m.id ? { ...x, ...p } : x))) }
  const run = (id: string): void => {
    window.api.macros.run(id).then((r) => { if (r.warnings.length > 0) setNotice(r.warnings[0]) }).catch((e: Error) => setNotice(e.message))
  }
  const add = (): void => {
    const next: Macro = { id: uid('macro'), name: `Macro ${macros.length + 1}`, color: '#3b82f6', actions: [] }
    if (isMacro(next)) { commit([...macros, next]); setSelected(next.id) }
  }
  const move = (i: number, d: -1 | 1): void => {
    if (!m) return
    const a = [...m.actions]; const j = i + d
    if (j < 0 || j >= a.length) return
    ;[a[i], a[j]] = [a[j], a[i]]
    patch({ actions: a })
  }
  return (
    <div className="grid grid-cols-[220px_1fr] gap-4">
      <div className="flex flex-col gap-2">
        <button className={btn} onClick={add}><Plus size={14} /> New macro</button>
        {macros.length === 0 && <p className="text-xs text-muted">No macros yet. A macro is a button that does several things in order.</p>}
        {macros.map((x) => (
          <div key={x.id} className="flex items-center gap-1">
            <button className={`${btn} min-w-0 flex-1 justify-start ${x.id === selected ? 'border-preview' : ''}`} style={{ borderLeft: `6px solid ${x.color}` }} onClick={() => setSelected(x.id)}><span className="truncate">{x.name}</span></button>
            <button className={btn} aria-label={`Run ${x.name}`} title="Run now" onClick={() => run(x.id)}><Play size={14} /></button>
          </div>
        ))}
        <button className={btn} onClick={() => void window.api.macros.cancel()} title="Stop steps that are still waiting to happen"><Square size={14} /> Cancel waiting steps</button>
      </div>
      {!m ? <p className="text-sm text-muted">Choose a macro to edit it, or create a new one.</p> : (
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <input aria-label="Macro name" value={m.name} maxLength={60} onChange={(e) => patch({ name: e.target.value })} className={`${field} min-w-0 flex-1`} />
            <input aria-label="Colour" type="color" value={m.color} onChange={(e) => patch({ color: e.target.value })} className="h-9 w-12 rounded border border-line bg-base" />
            <button className={btn} onClick={() => run(m.id)}><Play size={14} /> Run</button>
            <button className={`${btn} hover:border-live`} onClick={async () => {
              const used = Object.values(settings.slideCues).filter((id) => id === m.id).length
              if (!await confirmAsk(used ? `Delete “${m.name}”? ${used} slide cue${used === 1 ? '' : 's'} use it and will stop running.` : `Delete “${m.name}”?`)) return
              commit(macros.filter((x) => x.id !== m.id)); setSelected(null)
              if (used) void save('slideCues', Object.fromEntries(Object.entries(settings.slideCues).filter(([, id]) => id !== m.id)))
            }}><Trash2 size={14} /> Delete</button>
          </div>
          <ol className="flex flex-col gap-1">
            {m.actions.length === 0 && <li className="text-xs text-muted">No steps yet. Add the first one below.</li>}
            {m.actions.map((a, i) => (
              <li key={i} className="flex items-center gap-2 rounded border border-line bg-raised px-2 py-1.5 text-sm">
                <span className="w-5 text-xs text-muted">{i + 1}</span>
                <span className="min-w-0 flex-1 truncate">{describeAction(a, names)}</span>
                <button className="p-1 text-muted hover:text-ink" aria-label="Move up" onClick={() => move(i, -1)}><ArrowUp size={14} /></button>
                <button className="p-1 text-muted hover:text-ink" aria-label="Move down" onClick={() => move(i, 1)}><ArrowDown size={14} /></button>
                <button className="p-1 text-muted hover:text-live" aria-label="Remove step" onClick={() => patch({ actions: m.actions.filter((_, j) => j !== i) })}><Trash2 size={14} /></button>
              </li>
            ))}
          </ol>
          <ActionAdder onAdd={(a) => { if (m.actions.length >= 30) { setNotice('A macro can have up to 30 steps.'); return } patch({ actions: [...m.actions, a] }) }} />
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- Looks

function LooksTab() {
  const settings = useOperator((s) => s.settings)
  const save = useOperator((s) => s.saveSetting)
  const setNotice = useOperator((s) => s.setNotice)
  const overlay = useOverlays((s) => s.state)
  const [selected, setSelected] = useState<string | null>(null)
  const looks = settings.looks
  const look = looks.find((l) => l.id === selected) ?? null
  const layouts = allLayouts(settings.stageLayouts)
  const commit = (next: Look[]): void => { void save('looks', next) }
  const patch = (p: Partial<Look>): void => { if (look) commit(looks.map((l) => (l.id === look.id ? { ...l, ...p } : l))) }
  const apply = (id: string): void => {
    window.api.macros.applyLook(id).then((r) => { if (r.warnings.length > 0) setNotice(r.warnings[0]) }).catch((e: Error) => setNotice(e.message))
  }
  const add = (): void => {
    // A new look starts from what is on screen right now, so "set it up, then save it" works.
    const next: Look = { id: uid('look'), name: `Look ${looks.length + 1}`, props: [...overlay.props], hideMessages: false, stageLayoutId: settings.stageLayoutId, transition: settings.transitionType, transitionMs: settings.transitionMs }
    if (isLook(next)) { commit([...looks, next]); setSelected(next.id) }
  }
  return (
    <div className="grid grid-cols-[220px_1fr] gap-4">
      <div className="flex flex-col gap-2">
        <button className={btn} onClick={add}><Camera size={14} /> Save the current screen as a look</button>
        {looks.length === 0 && <p className="text-xs text-muted">A look remembers which props are showing, the stage layout and the transition.</p>}
        {looks.map((l) => (
          <div key={l.id} className="flex items-center gap-1">
            <button className={`${btn} min-w-0 flex-1 justify-start ${l.id === selected ? 'border-preview' : ''}`} onClick={() => setSelected(l.id)}><span className="truncate">{l.name}</span></button>
            <button className={btn} aria-label={`Apply ${l.name}`} title="Apply now" onClick={() => apply(l.id)}><Play size={14} /></button>
          </div>
        ))}
      </div>
      {!look ? <p className="text-sm text-muted">Choose a look to edit it.</p> : (
        <div className="flex flex-col gap-3 text-sm">
          <div className="flex items-center gap-2">
            <input aria-label="Look name" value={look.name} maxLength={60} onChange={(e) => patch({ name: e.target.value })} className={`${field} min-w-0 flex-1`} />
            <button className={btn} onClick={() => apply(look.id)}><Play size={14} /> Apply</button>
            <button className={`${btn} hover:border-live`} onClick={async () => {
              if (!await confirmAsk(`Delete “${look.name}”?`)) return
              commit(looks.filter((l) => l.id !== look.id)); setSelected(null)
            }}><Trash2 size={14} /> Delete</button>
          </div>
          <fieldset className="flex flex-col gap-1 rounded border border-line p-3">
            <legend className="px-1 text-xs text-muted">Props showing in this look</legend>
            {settings.props.length === 0 && <p className="text-xs text-muted">No props yet. Create them under Timers, messages, stage.</p>}
            {settings.props.map((p) => (
              <label key={p.id} className="flex items-center gap-2"><input type="checkbox" checked={look.props.includes(p.id)}
                onChange={(e) => patch({ props: e.target.checked ? [...look.props, p.id] : look.props.filter((x) => x !== p.id) })} /> {p.name}</label>
            ))}
            <label className="mt-1 flex items-center gap-2"><input type="checkbox" checked={look.hideMessages} onChange={(e) => patch({ hideMessages: e.target.checked })} /> Hide all messages</label>
          </fieldset>
          <label className="flex flex-col gap-1">Stage layout
            <select className={field} value={look.stageLayoutId ?? ''} onChange={(e) => patch({ stageLayoutId: e.target.value || null })}>
              <option value="">Leave as it is</option>
              {layouts.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">Transition
              <select className={field} value={look.transition ?? ''} onChange={(e) => patch({ transition: (e.target.value || null) as TransitionType | null })}>
                <option value="">Leave as it is</option>
                {TRANSITIONS.map((t) => <option key={t.type} value={t.type}>{t.label}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1">Transition length (ms)
              <input type="number" min={0} max={5000} step={50} className={field} value={look.transitionMs ?? ''} placeholder="Leave as it is"
                onChange={(e) => patch({ transitionMs: e.target.value === '' ? null : Math.min(5000, Math.max(0, Math.round(Number(e.target.value)))) })} />
            </label>
          </div>
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- Per-slide cue (shown in Properties)

/** "When this slide goes live, run this macro." */
export function CueControl() {
  const slideId = useOperator((s) => s.selectedId)
  const macros = useOperator((s) => s.settings.macros)
  const cues = useOperator((s) => s.settings.slideCues)
  const save = useOperator((s) => s.saveSetting)
  if (!slideId || macros.length === 0) return null
  const key = cueKey(slideId)
  const current = cues[key] ?? ''
  const missing = current !== '' && !macros.some((m) => m.id === current)
  return (
    <label className="flex flex-col gap-1 text-xs text-muted">Cue: run a macro when this slide goes live
      <select className={field} value={current} onChange={(e) => {
        const next = { ...cues }
        if (e.target.value) next[key] = e.target.value; else delete next[key]
        void save('slideCues', next)
      }}>
        <option value="">None</option>
        {missing && <option value={current}>(deleted macro)</option>}
        {macros.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
      </select>
    </label>
  )
}

/** Macro buttons for quick use during the service. */
export function MacroStrip() {
  const macros = useOperator((s) => s.settings.macros)
  const setNotice = useOperator((s) => s.setNotice)
  if (macros.length === 0) return null
  const run = (id: string): void => {
    window.api.macros.run(id).then((r) => { if (r.warnings.length > 0) setNotice(r.warnings[0]) }).catch((e: Error) => setNotice(e.message))
  }
  return (
    <div className="flex flex-wrap items-center gap-2 px-4 py-1.5 text-xs" aria-label="Macros">
      <span className="text-muted">Macros</span>
      {macros.map((m) => (
        <button key={m.id} className="rounded border border-line bg-raised px-2.5 py-1 hover:border-muted" style={{ borderLeft: `5px solid ${m.color}` }} onClick={() => run(m.id)}>{m.name}</button>
      ))}
    </div>
  )
}

export const useControlInit = (): void => { const init = useControl((s) => s.init); useEffect(() => { void init() }, [init]) }
