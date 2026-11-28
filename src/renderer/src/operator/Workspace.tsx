import { useRef, useState } from 'react'
import { useUi } from './uiPrefs'
import { Plus, Radio, Eye } from 'lucide-react'
import { LiveMonitor, PreviewMonitor, SlidePager } from './Monitors'
import { useT } from './useT'
import { SlideFrame, Stage } from '../components/OutputView'
import { MediaBody } from './MediaViews'
import { ThemeBody } from './ThemeViews'
import { ShowSetupBody } from './ShowSetup'
import { ControlBody } from './ControlViews'
import { PlaylistBody } from './PlaylistBody'
import { BibleBody } from './ScriptureBrowser'
import { PresentationBody } from './PresentationViews'
import { SongBody } from './SongEditor'
import { useOperator } from './store'
import { WebControls } from './WebControls'

function ScratchSlides() {
  const { slides, selectedId, select, live, settings, addSlide, goLive } = useOperator()
  const [text, setText] = useState('')
  const [bg, setBg] = useState('#1b2a4a')
  const { outputWidth: w, outputHeight: h } = settings
  return (
    <section aria-label="Scratch slides" className="min-h-0">
      <h2 className="mb-2 text-sm font-semibold">Scratch slides <span className="font-normal text-muted">— quick test slides, separate from your songs</span></h2>
      {slides.length === 0 && <p className="mb-3 text-sm text-muted">No scratch slides yet. Type some text below and choose Add slide.</p>}
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-3">
        {slides.map((s, i) => {
          const isLive = live.current?.id === s.id
          return (
            <li key={s.id}>
              <button onClick={() => select(s.id)} onDoubleClick={() => { select(s.id); goLive() }} aria-pressed={s.id === selectedId}
                className={`block w-full rounded border-2 text-left ${isLive ? 'border-live' : s.id === selectedId ? 'border-preview' : 'border-line hover:border-muted'}`}>
                <Stage w={w} h={h}><SlideFrame text={s.text} background={s.background} w={w} h={h} /></Stage>
                <div className="flex items-center justify-between bg-panel px-2 py-1 text-xs">
                  <span className="text-muted">Slide {i + 1}</span>
                  {isLive && <span className="font-bold text-live">LIVE</span>}
                </div>
              </button>
            </li>
          )
        })}
      </ul>
      <div className="mt-4 flex items-start gap-3 rounded border border-line bg-panel p-3">
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={5000} placeholder="Slide text"
          aria-label="New slide text" className="flex-1 resize-none rounded border border-line bg-base p-2 text-sm" />
        <input type="color" value={bg} onChange={(e) => setBg(e.target.value)} aria-label="Background color" className="h-9 w-12 cursor-pointer rounded border border-line bg-base" />
        <button disabled={!text.trim()} onClick={() => { addSlide(text, bg); setText('') }}
          className="flex items-center gap-1.5 rounded bg-preview px-3 py-2 text-sm font-semibold text-onaccent"><Plus size={15} /> Add slide</button>
      </div>
    </section>
  )
}

export function Workspace() {
  const t = useT()
  const { mode, live, settings } = useOperator()
  const { outputWidth: w, outputHeight: h } = settings
  // Scripture uses the whole area: its right rail shows what is live, and a click sends a verse straight out.
  const pagerMode = mode === 'playlists' || mode === 'presentations' || mode === 'songs' || mode === 'scratch'
  const area = useRef<HTMLDivElement>(null)
  const hiddenParts = useUi().hidden
  const showPager = pagerMode && !hiddenParts.includes('pager')
  if (mode === 'bible') return <main className="flex min-h-0 flex-col overflow-hidden"><BibleBody /></main>
  const onAir = !!live.current || live.black || !!live.frozen
  // With the monitors on top, they shrink with the window's height (never below 110px tall) and stay pinned while the slides scroll.
  const monitor = { width: `min(100%, calc(clamp(110px, 30vh, 380px) * ${w / h}))`, justifySelf: 'center' } as const
  const docked = settings.monitorDock !== 'top'
  return (
    <div ref={area} className="relative flex min-h-0 flex-col">
    <main className={`flex min-h-0 flex-1 flex-col gap-4 overflow-auto p-4 ${showPager ? 'pb-20' : ''}`} data-tour={docked ? 'preview' : undefined}>
      {!docked && (
        <div className="sticky top-0 z-10 -mx-4 -mt-4 grid grid-cols-2 gap-4 bg-base px-4 pb-2 pt-4">
          <section aria-label="Preview" data-tour="preview" style={monitor}>
            <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-preview"><Eye size={13} aria-hidden /> {t('pane.preview')}</div>
            <PreviewMonitor />
          </section>
          <section aria-label="Live output" style={monitor}>
            <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-live"><Radio size={13} aria-hidden /> {live.rehearsal ? t('pane.rehearsal') : onAir ? t('pane.live') : t('pane.nothing')}</div>
            <LiveMonitor />
            <div className="mt-2"><WebControls /></div>
          </section>
        </div>
      )}
      {/* Where slides can be paged through, the content keeps its full height (the middle column scrolls) and the pager stays on the
          bottom edge. Letting the content shrink instead put the pager in the middle, over content spilling out under it. */}
      <div className={pagerMode ? 'flex shrink-0 flex-col' : 'contents'}>
      {mode === 'scratch' ? <ScratchSlides /> : mode === 'playlists' ? <PlaylistBody /> : mode === 'media' ? <MediaBody /> : mode === 'show' ? <ShowSetupBody /> : mode === 'control' ? <ControlBody /> : mode === 'presentations' ? <PresentationBody /> : mode === 'themes' ? <ThemeBody /> : mode === 'recent' ? (
        <p className="text-sm text-muted">Choose a song or playlist from Recently used to open it.</p>
      ) : <SongBody />}
      </div>
    </main>
    {showPager && <SlidePager area={area} place={mode === 'presentations' ? 'presentation' : mode === 'playlists' ? 'service' : 'songs'} />}
    </div>
  )
}
