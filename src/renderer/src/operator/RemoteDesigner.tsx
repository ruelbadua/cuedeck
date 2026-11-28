import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Eye, EyeOff, RotateCcw, RotateCw, Smartphone } from 'lucide-react'
import { DEFAULT_REMOTE_DESIGN, fullDesign, REMOTE_SECTIONS, type RemoteDesign } from '@shared/remoteDesign'
import type { NetworkInfo } from '@shared/remote'
import { Chips, ColorInput, ed, EditorShell, Slider } from './EditorShell'
import { QrImage } from './StreamViews'
import { useOperator } from './store'

/** Common phone and tablet screens, in CSS pixels (what a web page sees on that device). */
const DEVICES = [
  { id: 'iphone', label: 'iPhone 15', w: 393, h: 852 },
  { id: 'iphone-se', label: 'iPhone SE', w: 375, h: 667 },
  { id: 'pixel', label: 'Android (Pixel 8)', w: 412, h: 915 },
  { id: 'small', label: 'Small Android', w: 360, h: 740 },
  { id: 'ipad', label: 'iPad', w: 820, h: 1180 }
] as const

/**
 * The phone remote's look: colours, sizes, its title and which sections show in which order, with the real page drawn in a phone
 * frame beside it (filled with what is live now, so it looks like a phone during a service). Scan the code to try it on a real phone.
 */
export function RemoteDesigner() {
  const { settings, saveSetting, setDialog } = useOperator()
  const d = fullDesign(settings.remoteDesign)
  const set = (p: Partial<RemoteDesign>) => void saveSetting('remoteDesign', { ...d, ...p })
  const [device, setDevice] = useState<(typeof DEVICES)[number]['id']>('iphone')
  const [landscape, setLandscape] = useState(false)
  const [screen, setScreen] = useState<'app' | 'login'>('app')
  const [info, setInfo] = useState<NetworkInfo | null>(null)
  const [rev, setRev] = useState(0)
  const area = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState({ w: 600, h: 700 })
  useEffect(() => { void window.api.network.info().then(setInfo).catch(() => setInfo(null)) }, [])
  // Draw the page again shortly after a change has been saved.
  useEffect(() => { const t = setTimeout(() => setRev((r) => r + 1), 250); return () => clearTimeout(t) }, [settings.remoteDesign])
  // …and every few seconds, so the slide on the phone follows what is live.
  useEffect(() => { const t = setInterval(() => setRev((r) => r + 1), 5000); return () => clearInterval(t) }, [])
  useEffect(() => {
    const el = area.current
    if (!el) return
    const ro = new ResizeObserver(() => setRoom({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const dev = DEVICES.find((x) => x.id === device)!
  const w = landscape ? dev.h : dev.w, h = landscape ? dev.w : dev.h
  const bezel = 14
  const scale = Math.min(1, (room.w - 40) / (w + bezel * 2), (room.h - 40) / (h + bezel * 2))
  const move = (i: number, dir: -1 | 1) => {
    const s = [...d.sections]; const j = i + dir
    if (j < 0 || j >= s.length) return
    ;[s[i], s[j]] = [s[j], s[i]]
    set({ sections: s })
  }
  const url = info?.remoteUrls[0]
  return (
    <EditorShell title="Phone remote design" icon={<Smartphone size={17} />} onClose={() => setDialog(null)}
      footer={<><span className="text-xs text-muted">The preview is the real remote page with what is live now. Its buttons do nothing.</span><button className={`${ed.primary} ml-auto`} onClick={() => setDialog(null)}>Done</button></>}>
      <section aria-label="Remote design" className="flex w-[420px] shrink-0 flex-col gap-5 overflow-y-auto border-r border-line bg-panel p-5">
        <div className="flex flex-col gap-2"><h3 className={ed.section}>Look</h3>
          <Chips label="Theme" value={d.theme} onChange={(v) => set({ theme: v })} options={[{ id: 'dark', label: 'Dark' }, { id: 'midnight', label: 'Midnight' }, { id: 'light', label: 'Light' }]} />
          <ColorInput label="Main buttons (Next, Connect, Send)" value={d.accent} onChange={(v) => set({ accent: v })} />
          <Chips label="Button size" value={d.buttonSize} onChange={(v) => set({ buttonSize: v })} options={[{ id: 'compact', label: 'Compact' }, { id: 'normal', label: 'Normal' }, { id: 'large', label: 'Large' }]} />
          <Slider label="Text size" value={d.textSize} min={80} max={140} step={5} unit="%" onChange={(v) => set({ textSize: v })} />
          <label className={ed.label}>Title on the sign-in screen
            <input className={ed.field} maxLength={60} value={d.title} placeholder={settings.churchName || 'CueDeck'} onChange={(e) => set({ title: e.target.value.replace(/[<>]/g, '') })} />
          </label>
        </div>
        <div className="flex flex-col gap-2"><h3 className={ed.section}>Sections, top to bottom</h3>
          <ul className="flex flex-col gap-1">
            {d.sections.map((s, i) => {
              const meta = REMOTE_SECTIONS.find((x) => x.id === s.id)!
              return (
                <li key={s.id} className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 ${s.show ? 'border-line bg-base' : 'border-dashed border-line opacity-60'}`}>
                  <button className="rounded p-1 text-muted hover:text-ink" aria-label={s.show ? `Hide ${meta.label}` : `Show ${meta.label}`} title={s.show ? 'Shown: click to hide' : 'Hidden: click to show'}
                    onClick={() => set({ sections: d.sections.map((x) => (x.id === s.id ? { ...x, show: !x.show } : x)) })}>{s.show ? <Eye size={15} /> : <EyeOff size={15} />}</button>
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm text-ink">{meta.label}</span><span className="block truncate text-[11px] text-muted">{meta.hint}</span></span>
                  <button className="rounded p-1 text-muted hover:text-ink disabled:opacity-30" disabled={i === 0} aria-label={`Move ${meta.label} up`} onClick={() => move(i, -1)}><ArrowUp size={14} /></button>
                  <button className="rounded p-1 text-muted hover:text-ink disabled:opacity-30" disabled={i === d.sections.length - 1} aria-label={`Move ${meta.label} down`} onClick={() => move(i, 1)}><ArrowDown size={14} /></button>
                </li>
              )
            })}
          </ul>
          <button className={ed.btn} onClick={() => void saveSetting('remoteDesign', DEFAULT_REMOTE_DESIGN)}><RotateCcw size={13} /> Back to the standard design</button>
        </div>
        <div className="flex flex-col gap-2"><h3 className={ed.section}>On a real phone</h3>
          {!settings.network.remoteEnabled ? <p className="text-xs text-muted">Turn on the phone remote under Settings → Network (or More → Macros, audio, streaming → Network) to try it on a phone.</p>
            : url ? (
              <div className="flex items-start gap-3">
                <QrImage text={url} />
                <p className="text-xs text-muted">Scan with the phone’s camera (on the same Wi-Fi), or open <b className="break-all text-ink">{url}</b>. It asks for the PIN shown in Network settings. Changes here show on the phone the next time it loads the page.</p>
              </div>
            ) : <p className="text-xs text-muted">The remote is on, but this computer has no network address right now.</p>}
        </div>
      </section>
      <section aria-label="Phone preview" className="flex min-w-0 flex-1 flex-col">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
          <select aria-label="Device" value={device} onChange={(e) => setDevice(e.target.value as typeof device)} className={ed.field}>
            {DEVICES.map((x) => <option key={x.id} value={x.id}>{x.label} ({x.w}×{x.h})</option>)}
          </select>
          <button className={ed.btn} aria-pressed={landscape} onClick={() => setLandscape(!landscape)}><RotateCw size={13} /> {landscape ? 'Landscape' : 'Portrait'}</button>
          <Chips label="Screen" value={screen} onChange={(v) => setScreen(v)} options={[{ id: 'app', label: 'Remote' }, { id: 'login', label: 'Sign-in' }]} />
          <span className="ml-auto text-xs text-muted">{Math.round(scale * 100)}% of real size</span>
        </div>
        <div ref={area} className="grid min-h-0 flex-1 place-items-center overflow-hidden bg-base p-5">
          <div style={{ width: (w + bezel * 2) * scale, height: (h + bezel * 2) * scale }}>
            <div style={{ width: w + bezel * 2, height: h + bezel * 2, transform: `scale(${scale})`, transformOrigin: '0 0', padding: bezel, borderRadius: 46, background: '#0a0a0c', boxShadow: '0 0 0 2px #2b2f38, 0 30px 80px rgba(0,0,0,.6)' }}>
              <iframe key={`${rev}:${screen}`} title="Phone remote preview" src={`remote-preview://phone/?screen=${screen}&r=${rev}`}
                style={{ width: w, height: h, border: 0, borderRadius: 34, background: '#000', display: 'block' }} />
            </div>
          </div>
        </div>
      </section>
    </EditorShell>
  )
}
