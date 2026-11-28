import { useEffect, useMemo, useState } from 'react'
import { describeCue, type CountdownCue } from '@shared/countdownItem'
import { Hourglass, Target, Clock, Eye, EyeOff, Sparkles, Palette, Blend, Image as ImageIcon, Video, ListPlus } from 'lucide-react'
import { COUNTDOWN_FX, countdownBackground, GRADIENT_PRESETS } from '@shared/countdownFx'
import { allowCameraAccess, listCameras, type CameraDevice } from '../lib/camera'
import { motionLoop } from '@shared/motionLoops'
import { MotionLoopDialog, MotionThumb } from './BackgroundPicker'
import { countdownTimer, COUNTDOWN_PROP, COUNTDOWN_TIMER, runtimeOf } from '@shared/overlays'
import { FontPicker } from './FontPicker'
import type { CountdownGradient, CountdownScreen } from '@shared/types'
import { Stage } from '../components/OutputView'
import { CountdownView } from '../components/CountdownView'
import { useNow } from '../components/OverlayLayer'
import { Chips, ColorInput, ed, EditorShell, Slider } from './EditorShell'
import { ArtGenerator } from './ObjectControls'
import { useMedia } from './mediaStore'
import { useOverlays } from './overlayStore'
import { useOperator } from './store'
import { TimerButtons } from './TimerButtons'

type Tab = 'timer' | 'text' | 'design' | 'background'
type Tab2 = Tab | 'animation'
const TABS: { id: Tab2; label: string }[] = [{ id: 'timer', label: 'Timer' }, { id: 'text', label: 'Text' }, { id: 'animation', label: 'Animation' }, { id: 'design', label: 'Design' }, { id: 'background', label: 'Background' }]
const PRESETS = [60, 180, 300, 600, 900, 1800]

/** Puts this countdown (its length or target time, and its caption) into a service as an item, the open one or any other. */
function AddToService({ cd }: { cd: CountdownScreen }) {
  const playlists = useOperator((s) => s.playlists)
  const open = useOperator((s) => s.playlist)
  const services = useMemo(() => playlists.filter((p) => !p.isTemplate), [playlists])
  const [target, setTarget] = useState<number | ''>('')
  useEffect(() => { void useOperator.getState().loadPlaylists() }, [])
  const chosen = target === '' ? open?.id ?? services[0]?.id : target
  const cue: CountdownCue = { mode: cd.mode === 'toTime' ? 'toTime' : 'duration', durationSec: cd.durationSec, toTime: cd.toTime, caption: cd.caption.slice(0, 120) }
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-base/60 p-3" aria-label="Add this countdown to a service">
      <ListPlus size={16} aria-hidden className="text-muted" />
      <span className="text-sm text-ink">Add to a service</span>
      <select aria-label="Service to add the countdown to" className={`${ed.field} min-w-0 flex-1`} value={chosen ?? ''} onChange={(e) => setTarget(Number(e.target.value))}>
        {services.length === 0 && <option value="">No services yet</option>}
        {services.map((p) => <option key={p.id} value={p.id}>{p.name}{p.id === open?.id ? ' (open)' : ''}</option>)}
      </select>
      <button className={ed.primary} disabled={!chosen} onClick={() => { if (chosen) void useOperator.getState().addCountdownItem(cue, chosen) }}>Add {describeCue(cue).toLowerCase()}</button>
    </div>
  )
}

/** The full-screen countdown: choose how it counts, what it says, how it looks and where it shows, then send it live. */
export function CountdownEditor() {
  const { settings, saveSetting, setDialog } = useOperator()
  const { state, cmd } = useOverlays()
  const library = useMedia((s) => s.library)
  const openPicker = useMedia((s) => s.openPicker)
  const now = useNow(250)
  const [tab, setTab] = useState<Tab2>('timer')
  const [motionOpen, setMotionOpen] = useState(false)
  const cd = settings.countdown
  const set = (p: Partial<CountdownScreen>) => void saveSetting('countdown', { ...cd, ...p })
  const rt = runtimeOf(state, COUNTDOWN_TIMER)
  const live = state.props.includes(COUNTDOWN_PROP)
  const min = Math.floor(cd.durationSec / 60), sec = cd.durationSec % 60
  const bg = cd.bgAssetId !== null ? library.find((a) => a.id === cd.bgAssetId) : undefined
  const loop = cd.bgMotion ? motionLoop(cd.bgMotion) : undefined
  const anim = cd.animation ?? 'none'
  const { outputWidth: w, outputHeight: h } = settings
  const goLive = async () => {
    await cmd({ type: 'timerReset', id: COUNTDOWN_TIMER })
    await cmd({ type: 'timerStart', id: COUNTDOWN_TIMER })
    await cmd({ type: 'showProp', id: COUNTDOWN_PROP })
    useOperator.getState().ensureAudience()
  }
  return (
    <EditorShell title="Countdown" icon={<Hourglass size={17} />} onClose={() => setDialog(null)}
      footer={<><span className="text-xs text-muted">{live ? 'The countdown is on screen now.' : 'Not on screen. Go Live shows it.'}</span><button className={`${ed.primary} ml-auto`} onClick={() => setDialog(null)}>Done</button></>}>
      <section aria-label="Countdown settings" className="flex w-[480px] shrink-0 flex-col border-r border-line bg-panel">
        <div role="tablist" className="flex border-b border-line">
          {TABS.map((t) => <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className={`flex-1 px-3 py-3 text-sm ${tab === t.id ? 'border-b-2 border-preview font-semibold text-ink' : 'text-muted hover:text-ink'}`}>{t.label}</button>)}
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-auto p-5">
          {tab === 'timer' && (
            <>
              <div className="flex flex-col gap-2"><h3 className={ed.section}>Timer mode</h3>
                <div role="radiogroup" aria-label="Timer mode" className="grid grid-cols-3 gap-1 rounded-xl bg-base p-1">
                  {([['duration', 'Duration', Hourglass], ['toTime', 'Target time', Target], ['clock', 'Current time', Clock]] as const).map(([id, label, Icon]) => (
                    <button key={id} role="radio" aria-checked={cd.mode === id} onClick={() => set({ mode: id })} className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm ${cd.mode === id ? 'bg-preview font-semibold text-onaccent' : 'text-muted hover:text-ink'}`}><Icon size={15} aria-hidden /> {label}</button>
                  ))}
                </div>
                <p className="text-xs text-muted">{cd.mode === 'duration' ? 'Counts down a set length of time.' : cd.mode === 'toTime' ? 'Counts down to the next time it is this o’clock. No starting needed.' : 'Shows the time of day.'}</p>
              </div>
              {cd.mode === 'duration' && (
                <div className="flex flex-col gap-2"><h3 className={ed.section}>Duration</h3>
                  <div className="flex items-center gap-3">
                    <input type="number" aria-label="Minutes" min={0} max={1439} value={min} onChange={(e) => set({ durationSec: Math.max(1, Math.min(86399, Number(e.target.value) * 60 + sec)) })} className={`${ed.field} w-24 text-center text-xl`} /><span className="text-xs text-muted">min</span><span className="text-muted">:</span>
                    <input type="number" aria-label="Seconds" min={0} max={59} value={sec} onChange={(e) => set({ durationSec: Math.max(1, Math.min(86399, min * 60 + Math.min(59, Number(e.target.value)))) })} className={`${ed.field} w-24 text-center text-xl`} /><span className="text-xs text-muted">sec</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">{PRESETS.map((p) => <button key={p} aria-pressed={cd.durationSec === p} onClick={() => set({ durationSec: p })} className={`rounded-lg px-2.5 py-1 text-xs ${cd.durationSec === p ? 'bg-preview font-semibold text-onaccent' : 'bg-raised text-muted hover:text-ink'}`}>{p / 60}m</button>)}</div>
                  <label className="mt-1 flex items-start gap-3 rounded-lg border border-line bg-base p-3 text-xs text-muted">
                    <input type="checkbox" checked={cd.overrun === 'continue'} onChange={(e) => set({ overrun: e.target.checked ? 'continue' : 'stop' })} className="mt-0.5" />
                    <span><b className="block text-sm text-ink">Continue past 0:00 (overtime)</b>When the timer reaches zero, keep counting below zero so the speaker can see how far they have gone over.</span>
                  </label>
                </div>
              )}
              {cd.mode === 'toTime' && (
                <label className={ed.label}>Counts down to<input type="time" aria-label="Target time" value={cd.toTime} onChange={(e) => e.target.value && set({ toTime: e.target.value })} className={`${ed.field} w-40 text-xl`} /></label>
              )}
              <div className="flex flex-col gap-2"><h3 className={ed.section}>Show on</h3>
                <Chips label="Show on" value={cd.showOn} onChange={(v) => set({ showOn: v })} options={[{ id: 'both', label: 'Both' }, { id: 'audience', label: 'Main output' }, { id: 'stage', label: 'Stage display' }]} />
              </div>
            </>
          )}
          {tab === 'text' && (
            <>
              <label className={ed.label}>Caption (above the time)<input className={ed.field} value={cd.caption} maxLength={200} onChange={(e) => set({ caption: e.target.value })} /></label>
              <label className={ed.label}>When it reaches zero, show<input className={ed.field} value={cd.endText} maxLength={100} onChange={(e) => set({ endText: e.target.value })} /></label>
              <Slider label="Caption size" value={cd.captionScale} min={40} max={250} step={5} unit="%" onChange={(v) => set({ captionScale: v })} />
              <Slider label="Time size" value={cd.timeScale} min={40} max={400} step={5} unit="%" onChange={(v) => set({ timeScale: v })} />
            </>
          )}
          {tab === 'animation' && (
            <>
              <div className="flex flex-col gap-2"><h3 className={ed.section}>How the time moves</h3>
                <div role="radiogroup" aria-label="Countdown animation" className="grid grid-cols-2 gap-2">
                  {COUNTDOWN_FX.map((f) => (
                    <button key={f.id} role="radio" aria-checked={anim === f.id} onClick={() => set({ animation: f.id })}
                      className={`flex flex-col items-start gap-0.5 rounded-xl border p-3 text-left ${anim === f.id ? 'border-preview bg-preview/10' : 'border-line bg-base hover:border-muted'}`}>
                      <span className={`flex items-center gap-1.5 text-sm font-semibold ${anim === f.id ? 'text-ink' : 'text-ink/90'}`}>{f.id !== 'none' && <Sparkles size={13} aria-hidden className="text-preview" />}{f.name}</span>
                      <span className="text-[11px] leading-snug text-muted">{f.hint}</span>
                    </button>
                  ))}
                </div>
                <p className="text-xs text-muted">The preview on the right plays the animation you choose.</p>
              </div>
              <label className="flex items-start gap-3 rounded-lg border border-line bg-base p-3 text-xs text-muted">
                <input type="checkbox" checked={!!cd.finalAlert} onChange={(e) => set({ finalAlert: e.target.checked })} className="mt-0.5" />
                <span><b className="block text-sm text-ink">Hurry in the last 10 seconds</b>The time turns red and beats faster for the final ten seconds.</span>
              </label>
            </>
          )}
          {tab === 'design' && (
            <>
              <div className={ed.label}>Font<FontPicker value={cd.fontFamily} onChange={(f) => set({ fontFamily: f })} /></div>
              <ColorInput label="Text color" value={cd.color} onChange={(v) => set({ color: v })} />
              <label className="flex items-center gap-2 text-xs text-muted"><input type="checkbox" checked={cd.bold} onChange={(e) => set({ bold: e.target.checked })} /> Bold</label>
              <label className="flex items-center gap-2 text-xs text-muted"><input type="checkbox" checked={cd.shadow} onChange={(e) => set({ shadow: e.target.checked })} /> Soft shadow behind the text</label>
            </>
          )}
          {tab === 'background' && <CountdownBackgroundTab cd={cd} set={set} aspect={w / h} picked={bg ? bg.name : null} loopName={loop?.name ?? null} openMotion={() => setMotionOpen(true)}
            pickMedia={() => openPicker({ title: 'Choose a countdown background', types: ['image', 'video'], onPick: (a) => set({ bgAssetId: a.id, bgKind: a.type === 'video' ? 'video' : 'image', bgMotion: null, bgCamera: null }) })} />}
          {motionOpen && <MotionLoopDialog current={cd.bgMotion ?? null} onClose={() => setMotionOpen(false)} onPick={(id) => set({ bgMotion: id, bgAssetId: null, bgCamera: null, bgDim: cd.bgAssetId === null && !cd.bgMotion ? 20 : cd.bgDim })} />}
        </div>
      </section>
      <section aria-label="Countdown preview" className="flex min-w-0 flex-1 flex-col gap-3 p-5">
        <h3 className={ed.section}>Countdown preview</h3>
        <div className="overflow-hidden rounded-xl border border-line">
          <Stage w={w} h={h}>
            <CountdownView cd={cd} overlay={state} now={now} w={w} h={h} frozenMs={cd.mode === 'duration' && rt.status === 'stopped' ? cd.durationSec * 1000 : undefined} />
          </Stage>
        </div>
        <div className="flex gap-2">
          <button className={`${ed.primary} flex-1 py-3 text-sm`} onClick={() => void (live ? cmd({ type: 'hideProp', id: COUNTDOWN_PROP }) : goLive())}>{live ? <><EyeOff size={16} /> Hide from screens</> : <><Eye size={16} /> Go Live</>}</button>
          {cd.mode === 'duration' && (
            <>
              <TimerButtons timer={countdownTimer(cd)} labels />
            </>
          )}
        </div>
        <p className="text-xs text-muted">Black screen covers the countdown on the audience screen. Rehearsal keeps it off the audience screen.</p>
        {cd.mode !== 'clock' && <AddToService cd={cd} />}
      </section>
    </EditorShell>
  )
}

type BgKind = 'color' | 'gradient' | 'media' | 'motion' | 'camera'

/**
 * The countdown's background: one colour, a gradient (ready-made blends or your own two or three colours, straight or round,
 * still or slowly drifting), a picture or video, a motion loop, or a live camera.
 */
function CountdownBackgroundTab({ cd, set, aspect, picked, loopName, openMotion, pickMedia }: {
  cd: CountdownScreen; set: (p: Partial<CountdownScreen>) => void; aspect: number; picked: string | null; loopName: string | null; openMotion: () => void; pickMedia: () => void
}) {
  const kind: BgKind = cd.bgCamera ? 'camera' : cd.bgMotion ? 'motion' : cd.bgAssetId !== null ? 'media' : cd.bgColor2 ? 'gradient' : 'color'
  const g: CountdownGradient = cd.bgGradient ?? { type: 'linear', angle: 135, color3: null, animate: false }
  const [cams, setCams] = useState<CameraDevice[] | null>(null)
  useEffect(() => { if (kind === 'camera' && cams === null) void listCameras().then(async (l) => { if (l.length && l.every((d) => !d.label)) { await allowCameraAccess().catch(() => undefined); l = await listCameras() } setCams(l) }).catch(() => setCams([])) }, [kind, cams])
  const clearPicture = { bgAssetId: null, bgMotion: null, bgCamera: null }
  const choose = (k: BgKind) => {
    if (k === 'color') set({ ...clearPicture, bgColor2: null })
    if (k === 'gradient') set({ ...clearPicture, bgColor2: cd.bgColor2 ?? '#1e3a8a', bgGradient: g })
    if (k === 'media') pickMedia()
    if (k === 'motion') openMotion()
    if (k === 'camera') set({ bgAssetId: null, bgMotion: null, bgCamera: cd.bgCamera ?? { deviceId: '', deviceLabel: '', label: 'Camera', audio: false }, bgDim: cd.bgDim || 20 })
  }
  const kinds: [BgKind, string, typeof Palette][] = [['color', 'Colour', Palette], ['gradient', 'Gradient', Blend], ['media', 'Picture / video', ImageIcon], ['motion', 'Motion loop', Sparkles], ['camera', 'Camera', Video]]
  return (
    <>
      <div role="radiogroup" aria-label="Background type" className="grid grid-cols-5 gap-1 rounded-xl bg-base p-1">
        {kinds.map(([id, label, Icon]) => (
          <button key={id} role="radio" aria-checked={kind === id} onClick={() => choose(id)} title={label}
            className={`flex flex-col items-center gap-1 rounded-lg px-1 py-2 text-[11px] ${kind === id ? 'bg-preview text-onaccent' : 'text-muted hover:bg-raised hover:text-ink'}`}><Icon size={16} aria-hidden />{label}</button>
        ))}
      </div>
      {(kind === 'color' || kind === 'gradient') && <ColorInput label={kind === 'gradient' ? 'First colour' : 'Colour'} value={cd.bgColor} onChange={(v) => set({ bgColor: v })} />}
      {kind === 'gradient' && (
        <>
          <ColorInput label="Second colour" value={cd.bgColor2 ?? '#1e3a8a'} onChange={(v) => set({ bgColor2: v })} />
          <label className="flex items-center gap-2 text-xs text-muted"><input type="checkbox" checked={g.color3 !== null} onChange={(e) => set({ bgGradient: { ...g, color3: e.target.checked ? '#7c3aed' : null } })} /> A third colour</label>
          {g.color3 !== null && <ColorInput label="Third colour" value={g.color3} onChange={(v) => set({ bgGradient: { ...g, color3: v } })} />}
          <Chips label="Blend" value={g.type} options={[{ id: 'linear', label: 'Straight' }, { id: 'radial', label: 'From the centre' }]} onChange={(v) => set({ bgGradient: { ...g, type: v as CountdownGradient['type'] } })} />
          {g.type === 'linear' && <Slider label="Direction" value={g.angle} min={0} max={360} step={15} unit="°" onChange={(v) => set({ bgGradient: { ...g, angle: v } })} />}
          <label className="flex items-center gap-2 text-xs text-muted"><input type="checkbox" checked={g.animate} onChange={(e) => set({ bgGradient: { ...g, animate: e.target.checked } })} /> Let the colours drift slowly</label>
          <h3 className={ed.section}>Ready-made blends</h3>
          <div className="grid grid-cols-5 gap-2">
            {GRADIENT_PRESETS.map((p) => {
              const look = { bgColor: p.colors[0], bgColor2: p.colors[1], bgGradient: { type: p.type ?? 'linear', angle: p.angle ?? 135, color3: p.colors[2], animate: g.animate } }
              return <button key={p.name} title={p.name} aria-label={`Use the ${p.name} blend`} onClick={() => set({ ...clearPicture, ...look })} className="flex flex-col items-center gap-1 text-[10px] text-muted hover:text-ink">
                <span className="aspect-video w-full rounded-md ring-1 ring-line" style={{ background: countdownBackground(look) }} />{p.name}
              </button>
            })}
          </div>
        </>
      )}
      {kind === 'media' && (
        <div className="flex flex-col gap-2 text-xs text-muted">
          <span className="truncate text-sm text-ink">{picked ?? 'File removed from the library'}</span>
          <div className="flex gap-2"><button className={ed.btn} onClick={pickMedia}>Choose another…</button><button className={ed.btn} onClick={() => set(clearPicture)}>Remove</button></div>
        </div>
      )}
      {kind === 'motion' && (
        <div className="flex flex-col gap-2 text-xs text-muted">
          <div className="flex min-w-0 items-center gap-2.5">{cd.bgMotion && <MotionThumb id={cd.bgMotion} animate className="aspect-video w-20 shrink-0 rounded-md" />}<span className="truncate text-sm text-ink">{loopName ?? 'Motion loop'}</span></div>
          <div className="flex gap-2"><button className={ed.btn} onClick={openMotion}>Choose another…</button><button className={ed.btn} onClick={() => set(clearPicture)}>Remove</button></div>
        </div>
      )}
      {kind === 'camera' && cd.bgCamera && (
        <div className="flex flex-col gap-2 text-xs text-muted">
          <label className="flex flex-col gap-1">Camera
            <select className="rounded border border-line bg-base px-2 py-1.5 text-sm text-ink" value={cd.bgCamera.deviceId} onChange={(e) => { const d = cams?.find((c) => c.deviceId === e.target.value); set({ bgCamera: { ...cd.bgCamera!, deviceId: e.target.value, deviceLabel: d?.label ?? '', label: d?.label || 'Camera' } }) }}>
              <option value="">The camera chosen in Settings</option>
              {cams?.map((c, i) => <option key={c.deviceId} value={c.deviceId}>{c.label || `Camera ${i + 1}`}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={!!cd.bgCamera.mirror} onChange={(e) => set({ bgCamera: { ...cd.bgCamera!, mirror: e.target.checked } })} /> Mirror the picture</label>
          <p>The camera shows on the audience and stage screens behind the time. The preview here shows a placeholder.</p>
        </div>
      )}
      {kind !== 'color' && kind !== 'gradient' && <Slider label="Darken" value={cd.bgDim} min={0} max={80} step={5} unit="%" onChange={(v) => set({ bgDim: v })} />}
      <h3 className={ed.section}>Make a background</h3>
      <ArtGenerator aspect={aspect} onUse={(id) => set({ bgAssetId: id, bgKind: 'image', bgMotion: null, bgCamera: null })} />
    </>
  )
}
