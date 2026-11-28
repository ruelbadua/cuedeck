import { useCallback, useEffect, useState } from 'react'
import { Cast, Globe, MousePointer2, RotateCw, Volume2, VolumeX } from 'lucide-react'
import type { WebControlCommand } from '@shared/webControl'
import { useOperator } from './store'
import { WebControlPad } from './WebControls'
import type { Slide } from '@shared/types'
import { webLabel } from '@shared/web'
import { SlideFrame, Stage } from '../components/OutputView'

/**
 * The selected web slide, live and usable, in the slide view: scroll it, click through a Canva or Google Slides deck, start a
 * video, before (or while) it is on screen. This is the operator's own copy of the page; the audience screen has its own (use the
 * controls under Live to steer that one). Sound is off unless turned on here, and plays on this computer's speakers.
 */
export function WebSlidePreview({ slide, w, h }: { slide: Slide; w: number; h: number }) {
  const web = slide.elements?.find((e) => e.kind === 'web')
  const liveUrl = useOperator((s) => (s.live.black ? null : s.live.current?.elements?.find((e) => e.kind === 'web')?.text ?? null))
  const isLive = !!web && liveUrl === web.text
  const [steer, setSteer] = useState(false) // control the audience screen's page from here
  const [msg, setMsg] = useState<string | null>(null)
  useEffect(() => { if (!isLive) setSteer(false) }, [isLive])
  const send = useCallback(async (c: WebControlCommand) => {
    try { const r = await window.api.web.control(c); setMsg(r.ok ? null : r.message ?? 'That did not reach the page.') } catch (e) { setMsg((e as Error).message) }
  }, [])
  const [interact, setInteract] = useState(true)
  const [sound, setSound] = useState(false)
  const [rev, setRev] = useState(0)
  useEffect(() => () => { void window.api.web?.previewSound(false).catch(() => undefined) }, [])
  useEffect(() => { void window.api.web?.previewSound(sound).catch(() => undefined) }, [sound, rev])
  if (!web) return null
  const tool = 'grid h-9 w-9 place-items-center rounded-lg border shadow-card'
  return (
    <section aria-label="Web page preview" className="mb-4 flex flex-col items-center gap-2">
      {steer ? (
        <div className="w-full max-w-[880px]"><WebControlPad send={send} onClose={() => setSteer(false)} large /></div>
      ) : (
        <div className="relative w-full max-w-[880px] overflow-hidden rounded-xl border border-line">
          <Stage w={w} h={h} key={rev}>
            <SlideFrame text={slide.text} background={slide.background} format={slide.format} media={slide.media ?? null} elements={slide.elements} w={w} h={h} still={false} />
          </Stage>
          {/* While Interact is off, a clear layer keeps clicks from reaching the page (so a click just selects, as on other slides). */}
          {!interact && <div aria-hidden className="absolute inset-0 cursor-default" />}
        </div>
      )}
      {msg && steer && <p role="status" className="text-xs text-warn">{msg}</p>}
      <div className="flex items-center gap-2" role="toolbar" aria-label="Web page preview controls">
        <span className="mr-1 flex items-center gap-1.5 text-xs text-muted"><Globe size={13} aria-hidden className="text-preview" />{webLabel(web.text)}</span>
        {!steer && <button className={`${tool} ${sound ? 'border-preview bg-preview text-onaccent' : 'border-line bg-raised text-ink'}`} aria-pressed={sound} aria-label={sound ? 'Turn the preview sound off' : 'Turn the preview sound on'}
          title={sound ? 'Preview sound on (this computer’s speakers)' : 'Preview sound off'} onClick={() => setSound(!sound)}>{sound ? <Volume2 size={16} /> : <VolumeX size={16} />}</button>}
        {!steer && <button className={`${tool} border-line bg-raised text-ink`} aria-label="Reload the preview" title="Reload the page in the preview" onClick={() => setRev((r) => r + 1)}><RotateCw size={16} /></button>}
        <button className={`flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm shadow-card disabled:opacity-45 ${steer ? 'border-live bg-live text-white' : 'border-line bg-raised text-ink'}`} aria-pressed={steer} disabled={!isLive}
          title={isLive ? (steer ? 'Back to this computer’s own copy of the page' : 'Control the page on the audience screen from here, without a mouse pointer showing there') : 'Put this web page live first, then control it from here'}
          onClick={() => setSteer(!steer)}><Cast size={15} /> {steer ? 'Controlling the audience screen' : 'Control the audience screen'}</button>
        {!steer && <button className={`${tool} ${interact ? 'border-preview bg-preview text-onaccent' : 'border-line bg-raised text-ink'}`} aria-pressed={interact} aria-label="Use the page with the mouse"
          title={interact ? 'Interact on: click, scroll and type on the page' : 'Interact off: the page is a picture'} onClick={() => setInteract(!interact)}><MousePointer2 size={16} /></button>}
      </div>
    </section>
  )
}
