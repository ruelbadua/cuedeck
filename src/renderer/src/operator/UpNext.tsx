import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronUp, FastForward, GripVertical, Play } from 'lucide-react'
import type { Slide } from '@shared/types'
import { SlideFrame, Stage } from '../components/OutputView'
import { dropMark, useReorder } from './dnd'
import { usePresentations } from './presentationStore'
import { computePlayable, useOperator } from './store'

const KEY = 'shepherd.upNextOpen'
const read = (): boolean => { try { return localStorage.getItem(KEY) !== '0' } catch { return true } }

interface Row { key: string | number; slide: Slide; title: string; detail: string }

/**
 * What is coming up. In a service it lists the service items in order; in a song, scratch list or presentation it lists the slides.
 * The slide on air is marked LIVE and the one after it NEXT. Click a row to look at it, use its play button to put it live, and drag
 * (or use the arrows) to change the order where the order can be changed.
 */
export function UpNext() {
  const { mode, slides, song, playlist, extraSlides, selectedId, selectedItemId, live, settings, select, selectItem, goLive, moveItem } = useOperator()
  const pres = usePresentations((s) => s.pres)
  const moveSlideTo = usePresentations((s) => s.moveSlideTo)
  const [open, setOpen] = useState(read)
  const toggle = () => setOpen((o) => { try { localStorage.setItem(KEY, o ? '0' : '1') } catch { /* not remembered */ } return !o })
  const { outputWidth: w, outputHeight: h } = settings
  const playable = useMemo(() => computePlayable(mode, slides, song, playlist, extraSlides), [mode, slides, song, playlist, extraSlides])
  const inService = mode === 'playlists' && !!playlist
  const itemOf = (id: string | null | undefined): number | null => { const n = id && id.includes(':') ? Number(id.split(':')[0]) : NaN; return Number.isInteger(n) ? n : null }

  const rows: Row[] = useMemo(() => {
    if (inService) return playlist!.items.map((i) => ({ key: i.id, slide: playable.find((p) => itemOf(p.id) === i.id) ?? ({ id: `${i.id}:none`, text: i.title, background: '#101820' } as Slide), title: i.title, detail: i.slides.length ? `${i.subtitle || i.type} · ${i.slides.length} slide${i.slides.length === 1 ? '' : 's'}` : i.subtitle || i.type }))
    return playable.map((p, i) => ({ key: p.id, slide: p, title: p.label || `Slide ${i + 1}`, detail: (p.text || '').replace(/\s+/g, ' ').slice(0, 60) }))
  }, [inService, playlist, playable])

  const liveKey: string | number | null = live.current ? (inService ? itemOf(live.current.id) : live.current.id) : null
  const selKey: string | number | null = inService ? (selectedItemId ?? itemOf(selectedId)) : selectedId
  const liveIdx = liveKey === null ? -1 : rows.findIndex((r) => r.key === liveKey)
  const curIdx = liveIdx >= 0 ? liveIdx : rows.findIndex((r) => r.key === selKey)
  const nextIdx = curIdx >= 0 && curIdx + 1 < rows.length ? curIdx + 1 : -1
  const canReorder = inService ? true : mode === 'presentations' && !!pres && !pres.builtin
  const move = (key: string | number, to: number) => { if (inService) void moveItem(key as number, to); else if (mode === 'presentations') moveSlideTo(key as string, to) }
  const { drag, over, rowProps } = useReorder<string | number>(move)

  const nextRef = useRef<HTMLLIElement>(null)
  // Scroll only this list to the next item. scrollIntoView would also scroll the whole right column and push the monitors out of view.
  useEffect(() => {
    const row = nextRef.current
    const list = row?.parentElement
    if (!row || !list) return
    const top = row.offsetTop - list.offsetTop
    if (top < list.scrollTop) list.scrollTop = top
    else if (top + row.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = top + row.offsetHeight - list.clientHeight
  }, [liveIdx, nextIdx, open])

  const jump = (r: Row, goLiveNow: boolean) => {
    if (inService) selectItem(r.key as number); else select(r.slide.id)
    if (goLiveNow) setTimeout(() => goLive(), 0)
  }
  return (
    <section aria-label="Up next" className="flex max-h-[46%] shrink-0 flex-col border-b border-line">
      <button onClick={toggle} aria-expanded={open} className="flex items-center gap-2 px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-muted hover:text-ink">
        <FastForward size={13} aria-hidden className="text-preview" /> Up next
        <span className="font-normal normal-case tracking-normal">{rows.length ? `${rows.length} ${inService ? 'item' : 'slide'}${rows.length === 1 ? '' : 's'}` : ''}</span>
        {open ? <ChevronUp size={14} className="ml-auto" aria-hidden /> : <ChevronDown size={14} className="ml-auto" aria-hidden />}
      </button>
      {open && (
        <ul className="min-h-0 flex-1 overflow-y-auto px-2 pb-2" aria-label={inService ? 'Service items' : 'Slides'}>
          {rows.length === 0 && <li className="px-2 py-3 text-xs text-muted">Nothing to show yet. Add content, or select a song, playlist or presentation.</li>}
          {rows.map((r, i) => {
            const isLive = i === liveIdx, isNext = i === nextIdx, isSel = i === curIdx && !isLive
            return (
              <li key={r.key} ref={isNext ? nextRef : undefined} {...rowProps(r.key, i, canReorder)} className={`group mb-1 rounded-lg ${dropMark(over, i, drag)} ${drag === r.key ? 'opacity-40' : ''}`}>
                <div className={`flex items-center gap-2 rounded-lg border p-1.5 ${isLive ? 'border-live bg-live/10' : isNext ? 'border-preview bg-preview/10' : isSel ? 'border-line bg-raised' : 'border-transparent hover:bg-raised/60'} ${i < liveIdx ? 'opacity-60' : ''}`}>
                  {canReorder && <GripVertical size={13} aria-hidden className="shrink-0 cursor-grab text-muted opacity-0 group-hover:opacity-100" />}
                  <button onClick={() => jump(r, false)} onDoubleClick={() => jump(r, true)} className="flex min-w-0 flex-1 items-center gap-2 text-left" title="Click to look at it. Double-click to put it live." aria-label={`${r.title}${isLive ? ', live' : isNext ? ', next' : ''}`}>
                    <span className="block w-[84px] shrink-0 overflow-hidden rounded border border-line">
                      <Stage w={w} h={h}><SlideFrame text={r.slide.text} background={r.slide.background} format={r.slide.format} media={r.slide.media ?? null} elements={r.slide.elements} w={w} h={h} alt={settings.secondLanguage.show ? r.slide.alt : undefined} altStyle={settings.secondLanguage} /></Stage>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-medium text-ink">{r.title}</span>
                        {isLive && <span className="shrink-0 rounded bg-live px-1 text-[9px] font-bold text-white">LIVE</span>}
                        {isNext && <span className="shrink-0 rounded bg-preview px-1 text-[9px] font-bold text-onaccent">NEXT</span>}
                      </span>
                      <span className="block truncate text-[11px] text-muted">{r.detail}</span>
                    </span>
                  </button>
                  <span className="flex shrink-0 flex-col opacity-0 focus-within:opacity-100 group-hover:opacity-100">
                    {canReorder && <button aria-label={`Move ${r.title} earlier`} disabled={i === 0} onClick={() => move(r.key, i - 1)} className="rounded p-0.5 text-muted hover:text-ink disabled:opacity-30"><ChevronUp size={13} /></button>}
                    {canReorder && <button aria-label={`Move ${r.title} later`} disabled={i === rows.length - 1} onClick={() => move(r.key, i + 1)} className="rounded p-0.5 text-muted hover:text-ink disabled:opacity-30"><ChevronDown size={13} /></button>}
                  </span>
                  <button aria-label={`Go live with ${r.title}`} title="Go live with this" onClick={() => jump(r, true)} className="shrink-0 rounded-full p-1.5 text-muted opacity-0 hover:bg-preview hover:text-onaccent focus:opacity-100 group-hover:opacity-100"><Play size={12} fill="currentColor" /></button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
