import { BookOpen, ChevronsRight, Film, Image as ImageIcon, ListOrdered, Music, Presentation, Type, X } from 'lucide-react'
import { SlideFrame, Stage } from '../components/OutputView'
import { FoldRailButton, LiveControls, LiveMonitor } from './Monitors'
import { WebControls } from './WebControls'
import { clearAllLive } from './liveActions'
import { openMode } from './navigation'
import { useOperator } from './store'
import type { PlaylistItem } from '@shared/types'

const label = 'flex items-center gap-2 text-[12px] font-bold uppercase tracking-wider text-muted'

const ITEM_ICON: Record<PlaylistItem['type'], typeof Music> = { song: Music, slide: Type, media: ImageIcon, presentation: Presentation, bible: BookOpen }

/** Scripture's right side: what is live (with its controls), the next slide, and the service order. */
export function ScriptureRail() {
  const { live, settings, extraSlides, goLiveSlide, playlist, selectItem } = useOperator()
  const { outputWidth: w, outputHeight: h } = settings
  const onAir = !!live.current || live.black
  const i = live.current ? extraSlides.findIndex((s) => s.id === live.current!.id) : -1
  const next = i >= 0 ? extraSlides[i + 1] : undefined
  return (
    <div className="flex min-h-0 flex-col overflow-auto border-l border-line bg-panel">
      <div className={`flex items-center gap-2 px-4 py-3 ${onAir ? 'bg-live/10' : ''}`}>
        <FoldRailButton />
        <span className={`h-2.5 w-2.5 rounded-full ${onAir ? 'bg-live' : 'bg-muted/50'}`} aria-hidden />
        <span className={`text-sm font-bold tracking-wide ${onAir ? 'text-live' : 'text-muted'}`}>{live.rehearsal ? 'REHEARSAL' : onAir ? 'LIVE' : 'NOTHING LIVE'}</span>
        <button disabled={!onAir} onClick={clearAllLive} className="ml-auto flex items-center gap-1.5 rounded-lg bg-live px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-35"><X size={16} aria-hidden /> End Live</button>
      </div>
      <div className="px-3">
        <LiveMonitor />
        <div className="flex flex-col gap-3 py-3"><LiveControls /><WebControls /></div>
      </div>
      <section aria-label="Up next" className="border-t border-line px-4 py-3">
        <h3 className={label}><ChevronsRight size={14} aria-hidden className="text-preview" /> Up next</h3>
        <div className="mt-2.5 overflow-hidden rounded-lg border border-line">
          {next ? (
            <button className="block w-full text-left" title="Send this slide now" onClick={() => goLiveSlide(next)}>
              <Stage w={w} h={h}><SlideFrame text={next.text} background={next.background} format={next.format} media={next.media ?? null} elements={next.elements} w={w} h={h} /></Stage>
              <span className="block truncate bg-raised px-2 py-1 text-xs text-muted">{next.label}</span>
            </button>
          ) : <div className="grid aspect-video place-items-center bg-base px-4 text-center text-xs text-muted">{live.current ? 'Nothing after this slide. Click a verse to send it.' : 'Click a verse to send it.'}</div>}
        </div>
      </section>
      {playlist && (
        <section aria-label="Service flow" className="border-t border-line px-4 py-3">
          <h3 className={label}><ListOrdered size={14} aria-hidden className="text-preview" /> Service flow</h3>
          <ul className="mt-2 flex flex-col gap-0.5">
            {playlist.items.map((it) => {
              const Icon = it.type === 'media' && /video/i.test(it.subtitle) ? Film : ITEM_ICON[it.type]
              const on = playlist.activeItemId === it.id
              return (
                <li key={it.id}>
                  <button title={`Open “${it.title}” in the playlist`} onClick={() => void openMode('playlists').then(() => selectItem(it.id))}
                    className={`flex w-full items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-sm ${on ? 'border-preview bg-preview/10 text-preview' : 'border-transparent text-muted hover:bg-raised hover:text-ink'}`}>
                    <Icon size={15} aria-hidden className={on ? 'text-preview' : 'text-preview/80'} />
                    <span className="min-w-0 flex-1 truncate">{it.title}</span>
                  </button>
                </li>
              )
            })}
            {playlist.items.length === 0 && <li className="text-xs text-muted">This service has no items yet.</li>}
          </ul>
        </section>
      )}
    </div>
  )
}
