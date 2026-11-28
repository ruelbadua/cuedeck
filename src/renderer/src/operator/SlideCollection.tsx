import { FloatingMenu, MenuDivider, MenuIcon, MenuLabel, menuItem } from './FloatingMenu'
import { useOperator } from './store'
import { WebSlidePreview } from './WebSlidePreview'
import { useMemo, useState, type DragEvent, type ReactNode } from 'react'
import { Check, ChevronDown, ChevronRight, ListPlus, GripVertical, ImageIcon, LayoutGrid, List, Lock, LockOpen, Move, Pencil, Play, RotateCcw, Rows3, Square } from 'lucide-react'
import { planDrop, sectionsOf, type Arranged, type Dragged, type DropTarget } from '@shared/organize'
import { colorVar, isSlideColor, type SlideColor } from '@shared/slideColors'
import type { Slide } from '@shared/types'
import { mediaUrl, SlideFrame, Stage } from '../components/OutputView'
import { VideoPreview } from './Monitors'
import { useMedia } from './mediaStore'
import { dropMark, useReorder } from './dnd'
import { ColorSwatches } from './SlideEditor'
import { usePresentations, type ViewMode } from './presentationStore'

export interface CollectionSlide extends Slide { name: string; group: string; hint?: ReactNode; autoColor?: SlideColor | null }

interface Props {
  slides: CollectionSlide[]
  w: number
  h: number
  previewId: string | null // the slide shown in the Preview monitor
  liveId: string | null // the slide on the audience screen
  picked: ReadonlySet<string> // slides chosen for a group action (Ctrl/Cmd+click, or Shift+click for a range)
  onPreview: (id: string, e: { ctrl: boolean; shift: boolean }) => void
  onGoLive: (id: string) => void
  /** Present when slides can be rearranged: the dragged slide and the position it was dropped on; `group` is the group at that position. */
  onMove?: (id: string, toIndex: number, group: string) => void
  /** Present when slides have groups that can be rearranged by dragging (Group view): into, out of and between groups, and whole groups. */
  onArrange?: (next: Arranged<string>) => void
  /** Edit Content for one slide (pencil, picture button, or right-click). `focus` opens the background part first. */
  onEdit?: (id: string, focus: 'content' | 'background') => void
  /** Change a slide's colour label (null = automatic). Absent when the slide has no colour of its own (Scripture, media). */
  onColor?: (id: string, color: SlideColor | null) => void
  /** Right-click → Send to playlist: put this slide (or the picked slides, when it is one of them) in an existing playlist. */
  onSendToPlaylist?: (id: string, playlistId: number) => void
  canColor?: (id: string) => boolean
  /** Shown in Reorder mode when these slides cannot be moved (one slide, a text slide…). */
  reorderNote?: string
  /** Present when the slides have an order of their own here (a song arranged for this service): puts the original order back. */
  onResetOrder?: () => void
  emptyText: string
}

/** The four ways to see slides. They all show the same slides, the same selection and the same Live marker, so switching never loses your place. */
export const VIEW_MODES: { id: ViewMode; label: string; icon: typeof List; hint: string }[] = [
  { id: 'tile', label: 'Tile', icon: Square, hint: 'Large slides, two across' },
  { id: 'grid', label: 'Grid', icon: LayoutGrid, hint: 'Many slides at once' },
  { id: 'group', label: 'Group', icon: Rows3, hint: 'Slides under their group names' },
  { id: 'list', label: 'List', icon: List, hint: 'One line each, with the words' }
]

/** Cards per row in Grid and Group view (0 = as many as fit). Written out in full so Tailwind generates the classes. */
const COLS: Record<number, string> = {
  0: 'grid-cols-[repeat(auto-fill,minmax(220px,1fr))]', 3: 'grid-cols-3', 4: 'grid-cols-4', 5: 'grid-cols-5', 6: 'grid-cols-6'
}

/** The lock: Reorder mode on or off. Off (locked) by default, so slides cannot be moved by accident during a service. */
export function ReorderLock() {
  const on = usePresentations((s) => s.reorderMode)
  const set = usePresentations((s) => s.setReorderMode)
  return (
    <button aria-pressed={on} aria-label={on ? 'Reorder mode on: click to lock the slides' : 'Slides locked: click to reorder them'}
      title={on ? 'Reorder mode is on: drag slides to move them. Click to lock.' : 'Unlock to drag slides into a new order'} onClick={() => set(!on)}
      className={`grid h-8 w-8 place-items-center rounded-lg border ${on ? 'border-preview bg-preview/15 text-preview' : 'border-line bg-raised text-muted hover:text-ink'}`}>
      {on ? <LockOpen size={16} /> : <Lock size={16} />}
    </button>
  )
}

export function ViewSwitch() {
  const mode = usePresentations((s) => s.viewMode)
  const set = usePresentations((s) => s.setViewMode)
  const cols = usePresentations((s) => s.cardsPerRow)
  const setCols = usePresentations((s) => s.setCardsPerRow)
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
      {(mode === 'grid' || mode === 'group') && (
        <div role="radiogroup" aria-label="Slides per row" className="flex overflow-hidden rounded-lg border border-line">
          {[0, 3, 4, 5, 6].map((n) => (
            <button key={n} role="radio" aria-checked={cols === n} title={n ? `${n} slides per row` : 'As many as fit'} onClick={() => setCols(n)}
              className={`min-w-8 px-2 py-1.5 text-xs ${cols === n ? 'bg-preview font-semibold text-onaccent' : 'bg-raised text-muted hover:text-ink'}`}>{n || 'Auto'}</button>
          ))}
        </div>
      )}
      <div role="radiogroup" aria-label="View" className="flex overflow-hidden rounded-lg border border-line">
        {VIEW_MODES.map((v) => (
          <button key={v.id} role="radio" aria-checked={mode === v.id} title={`${v.label}: ${v.hint}`} onClick={() => set(v.id)}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs ${mode === v.id ? 'bg-preview font-semibold text-onaccent' : 'bg-raised text-muted hover:text-ink'}`}>
            <v.icon size={14} aria-hidden /> <span className="hidden xl:inline">{v.label}</span>
          </button>
        ))}
      </div>
      <ReorderLock />
    </div>
  )
}

/** A slide's colour: its own label, else the automatic one (a song section's). */
const colorOf = (s: CollectionSlide): SlideColor | null => (isSlideColor(s.color) ? s.color : s.autoColor ?? null)

/** The playlists to send slides to, newest service first, then templates. */
function SendToPlaylist({ onPick, count }: { onPick: (playlistId: number) => void; count: number }) {
  const playlists = useOperator((st) => st.playlists)
  const [open, setOpen] = useState(false)
  const list = [...playlists].sort((a, b) => Number(a.isTemplate) - Number(b.isTemplate) || (b.serviceDate ?? '').localeCompare(a.serviceDate ?? ''))
  const item = 'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-ink hover:bg-raised'
  return (
    <>
      <button role="menuitem" aria-expanded={open} className={menuItem} onClick={() => setOpen(!open)}>
        <MenuIcon><ListPlus size={14} aria-hidden /></MenuIcon> <span className="flex-1">Send {count > 1 ? `${count} slides` : 'to playlist'}{count > 1 ? ' to playlist' : ''}</span><ChevronRight size={13} aria-hidden className={`transition-transform ${open ? 'rotate-90' : ''}`} />
      </button>
      {open && (
        <div className="ml-6 max-h-48 overflow-y-auto border-l border-line pl-1.5">
          {list.length === 0 && <p className="px-3 py-2 text-xs text-muted">No playlists yet.</p>}
          {list.map((pl) => (
            <button key={pl.id} role="menuitem" className={`${item} py-1.5`} onClick={() => onPick(pl.id)}>
              <span className="min-w-0 flex-1 truncate">{pl.name}</span><span className="shrink-0 text-[11px] text-muted">{pl.isTemplate ? 'template' : pl.serviceDate ?? ''}</span>
            </button>
          ))}
        </div>
      )}
    </>
  )
}

/** Right-click menu on a slide card. */
function CardMenu({ at, slide, p, onClose }: { at: { x: number; y: number }; slide: CollectionSlide; p: Props; onClose: () => void }) {
  const colorable = !!p.onColor && (p.canColor?.(slide.id) ?? true)
  return (
    <FloatingMenu anchor={at} onClose={onClose} label={`Slide ${slide.name}`} width={290}>
      <MenuLabel>{slide.name || 'Slide'}</MenuLabel>
      {p.onEdit && <button role="menuitem" className={menuItem} onClick={() => { onClose(); p.onEdit!(slide.id, 'content') }}><MenuIcon><Pencil size={14} aria-hidden /></MenuIcon> Edit content…</button>}
      {p.onEdit && <button role="menuitem" className={menuItem} onClick={() => { onClose(); p.onEdit!(slide.id, 'background') }}><MenuIcon><ImageIcon size={14} aria-hidden /></MenuIcon> Change background…</button>}
      <button role="menuitem" className={menuItem} onClick={() => { onClose(); p.onGoLive(slide.id) }}><MenuIcon><Play size={14} aria-hidden /></MenuIcon> Go Live</button>
      {p.onSendToPlaylist && <SendToPlaylist onPick={(pid) => { onClose(); p.onSendToPlaylist!(slide.id, pid) }} count={p.picked.has(slide.id) && p.picked.size > 1 ? p.picked.size : 1} />}
      {colorable && (
        <>
          <MenuDivider />
          <div className="px-2.5 pb-1.5 pt-0.5">
            <div className="mb-1.5 text-xs text-muted">Colour label</div>
            <ColorSwatches value={isSlideColor(slide.color) ? slide.color : null} auto={slide.autoColor ?? null} onChange={(c) => { onClose(); p.onColor!(slide.id, c) }} />
          </div>
        </>
      )}
    </FloatingMenu>
  )
}

export function SlideCollection(p: Props) {
  const lang = useOperator((st) => st.settings.secondLanguage)
  const mode = usePresentations((s) => s.viewMode)
  const reorderMode = usePresentations((s) => s.reorderMode)
  const livePreviews = useOperator((st) => st.settings.livePreviews !== false)
  const playback = useMedia((st) => st.playback)
  const [hovered, setHovered] = useState<string | null>(null)
  /** A card's picture. Motion loops move on every card; a video plays on the card being previewed or pointed at (each playing video costs real work). */
  const visual = (s: CollectionSlide, active: boolean) => {
    const play = livePreviews && active
    const vid = s.action?.asset
    if (vid) {
      return (
        <Stage w={p.w} h={p.h}>
          <div style={{ position: 'relative', width: p.w, height: p.h, background: '#000' }}>
            {vid.kind === 'video'
              ? (play ? <VideoPreview assetId={vid.id} follow={playback} /> : <img src={mediaUrl('thumb', vid.id)} alt="" draggable={false} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />)
              : <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: '#cbd5e1', fontSize: p.h / 12 }}>♪ {vid.title}</div>}
          </div>
        </Stage>
      )
    }
    return <Stage w={p.w} h={p.h}><SlideFrame text={s.text} background={s.background} format={s.format} media={s.media ?? null} elements={s.elements} w={p.w} h={p.h} alt={lang.show ? s.alt : undefined} altStyle={lang} play={play} motion={livePreviews} /></Stage>
  }
  const setReorderMode = usePresentations((s) => s.setReorderMode)
  const cols = usePresentations((s) => s.cardsPerRow)
  const [folded, setFolded] = useState<Record<string, boolean>>({})
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null)
  const index = useMemo(() => new Map(p.slides.map((s, i) => [s.id, i])), [p.slides])
  const { drag, over, rowProps } = useReorder<string>((id, to) => p.onMove?.(id, to, p.slides[to]?.group ?? ''))
  const click = (id: string, e: React.MouseEvent) => p.onPreview(id, { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey })
  const context = (id: string) => (e: React.MouseEvent) => { e.preventDefault(); setMenu({ id, x: e.clientX, y: e.clientY }) }

  // Group view: drag into, out of and between groups, and whole groups (the same rules as the service order).
  const [gDrag, setGDrag] = useState<Dragged<string> | null>(null)
  const [gOver, setGOver] = useState<string | null>(null)
  const sections = useMemo(() => sectionsOf(p.slides, (s) => s.group), [p.slides])
  const display = useMemo(() => sections.flatMap((s) => s.items).map((s) => ({ id: s.id, group: s.group })), [sections])
  const gDrop = (target: DropTarget<string>) => (e: DragEvent) => {
    e.preventDefault(); e.stopPropagation()
    const d = gDrag
    setGDrag(null); setGOver(null)
    if (!d || !p.onArrange) return
    const r = planDrop(display, d, target)
    if (r) p.onArrange(r)
  }
  const gOverAt = (key: string) => (e: DragEvent) => { if (!gDrag) return; e.preventDefault(); e.stopPropagation(); if (gOver !== key) setGOver(key) }
  const arranging = mode === 'group' && !!p.onArrange

  const card = (s: CollectionSlide, i: number, kind: 'tile' | 'grid' | 'list') => {
    const isLive = s.id === p.liveId, isPrev = s.id === p.previewId, isPicked = p.picked.has(s.id)
    const color = colorOf(s)
    const ring = isLive ? 'border-live shadow-[0_0_0_1px_rgb(var(--live))]' : isPrev ? 'border-preview' : isPicked ? 'border-preview/60 border-dashed' : 'border-line hover:border-muted'
    const badges = (
      <>
        {isLive && <span className="rounded bg-live px-1.5 py-0.5 text-[10px] font-bold text-white">LIVE</span>}
        {isPrev && !isLive && <span className="rounded bg-preview px-1.5 py-0.5 text-[10px] font-bold text-onaccent">PREVIEW</span>}
        {isPicked && <span className="grid h-4 w-4 place-items-center rounded-full bg-preview text-onaccent" title="Picked for a group action"><Check size={11} aria-hidden /></span>}
      </>
    )
    const dnd = arranging
      ? { draggable: true, onDragStart: (e: DragEvent) => { setGDrag({ kind: 'item', id: s.id }); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', s.id) }, onDragEnd: () => { setGDrag(null); setGOver(null) }, onDragOver: gOverAt(`s:${s.id}`), onDrop: gDrop({ kind: 'before', id: s.id }) }
      : rowProps(s.id, i, !!p.onMove)
    const marked = arranging ? (gOver === `s:${s.id}` ? 'shadow-[inset_3px_0_0_0_rgb(var(--accent-rgb))]' : '') : dropMark(over, i, drag)
    const dragging = arranging ? gDrag?.kind === 'item' && gDrag.id === s.id : drag === s.id
    const common = { ...dnd, onContextMenu: context(s.id), onMouseEnter: () => setHovered(s.id), onMouseLeave: () => setHovered((h) => (h === s.id ? null : h)), className: `${marked} ${dragging ? 'opacity-40' : ''} rounded-lg` }
    if (kind === 'list') {
      return (
        <li key={s.id} {...common}>
          <button onClick={(e) => click(s.id, e)} onDoubleClick={() => p.onGoLive(s.id)} aria-pressed={isPrev} aria-label={`${i + 1}. ${s.name}${isLive ? ', live' : ''}`}
            className={`relative flex w-full items-center gap-3 overflow-hidden rounded-lg border-2 bg-panel p-1.5 pl-3 text-left ${ring}`}>
            <span aria-hidden className="absolute inset-y-0 left-0 w-1.5" style={{ background: color ? colorVar(color) : 'transparent' }} />
            {(p.onMove || arranging) && <GripVertical size={15} aria-hidden className="shrink-0 cursor-grab text-muted" />}
            <span className="w-6 shrink-0 text-right text-xs text-muted">{i + 1}</span>
            <span className="block w-[120px] shrink-0 overflow-hidden rounded border border-line">{visual(s, isPrev || hovered === s.id)}</span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 text-sm font-medium text-ink"><span className="truncate">{s.name}</span>{s.hint}</span>
              <span className="line-clamp-2 text-xs text-muted">{s.text || 'No text'}</span>
            </span>
            {s.group && <span className="shrink-0 rounded-full border border-line px-2 py-0.5 text-[10px] text-muted">{s.group}</span>}
            <span className="flex shrink-0 items-center gap-1">{badges}</span>
            {p.onEdit && <span role="button" tabIndex={0} aria-label={`Edit content of ${s.name}`} title="Edit content" onClick={(e) => { e.stopPropagation(); p.onEdit!(s.id, 'content') }} className="shrink-0 rounded p-1.5 text-muted hover:bg-raised hover:text-ink"><Pencil size={14} /></span>}
          </button>
        </li>
      )
    }
    return (
      <li key={s.id} {...common}>
        <div className={`group/card relative overflow-hidden rounded-lg border-2 bg-panel transition-colors ${ring}`}>
          <button onClick={(e) => click(s.id, e)} onDoubleClick={() => p.onGoLive(s.id)} aria-pressed={isPrev} aria-label={`${i + 1}. ${s.name}${isLive ? ', live' : ''}`} className="block w-full text-left">
            {visual(s, isPrev || hovered === s.id)}
            {/* The number top left, the section in its colour top right, and the colour along the bottom, as on the reference design. */}
            <span className="absolute left-1.5 top-1.5 grid h-6 min-w-6 place-items-center rounded-md bg-black/75 px-1.5 text-xs font-bold text-white">{i + 1}</span>
            {s.name && <span className="absolute right-1.5 top-1.5 max-w-[65%] truncate rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white shadow"
              style={{ background: color ? colorVar(color) : 'rgb(0 0 0 / .65)', textShadow: '0 1px 2px rgb(0 0 0 / .45)' }}>{s.name}</span>}
            <span className="absolute bottom-[5px] left-1.5 flex items-center gap-1">{badges}{s.hint && <span className="rounded bg-black/60 px-1 text-white">{s.hint}</span>}</span>
            <span aria-hidden className="block h-[5px] w-full" style={{ background: color ? colorVar(color) : 'rgb(var(--c-line))' }} />
            {kind === 'tile' && s.text && <span className="line-clamp-2 border-t border-line px-2 py-1.5 text-xs text-muted">{s.text}</span>}
          </button>
          {p.onEdit && (
            <span className="absolute bottom-3 right-1.5 flex gap-1 opacity-0 transition-opacity focus-within:opacity-100 group-hover/card:opacity-100">
              <button aria-label={`Edit content of ${s.name || `slide ${i + 1}`}`} title="Edit content" onClick={() => p.onEdit!(s.id, 'content')} className="grid h-7 w-7 place-items-center rounded-md bg-black/70 text-white hover:bg-black/90"><Pencil size={14} /></button>
              <button aria-label={`Change the background of ${s.name || `slide ${i + 1}`}`} title="Change background" onClick={() => p.onEdit!(s.id, 'background')} className="grid h-7 w-7 place-items-center rounded-md bg-black/70 text-white hover:bg-black/90"><ImageIcon size={14} /></button>
            </span>
          )}
        </div>
      </li>
    )
  }

  const menuSlide = menu ? p.slides.find((s) => s.id === menu.id) : undefined
  const menuEl = menu && menuSlide ? <CardMenu at={menu} slide={menuSlide} p={p} onClose={() => setMenu(null)} /> : null
  if (p.slides.length === 0) return <p className="rounded-lg border border-dashed border-line p-4 text-sm text-muted">{p.emptyText}</p>
  const movable = !!p.onMove || arranging
  const webSlide = p.slides.find((s) => s.id === p.previewId && s.elements?.some((e) => e.kind === 'web'))
  const webPreview = webSlide && !reorderMode ? <WebSlidePreview key={webSlide.id} slide={webSlide} w={p.w} h={p.h} /> : null
  const banner0 = reorderMode ? (
    <div className="mb-3 flex items-center gap-2 rounded-lg border border-preview/60 bg-preview/10 px-3 py-2.5 text-sm">
      <Move size={17} aria-hidden className="shrink-0 text-preview" />
      <span className="font-semibold text-preview">Reorder mode ON</span>
      <span className="min-w-0 truncate text-xs text-muted">{movable ? (mode === 'group' ? 'Drag slides into, out of and between groups, or drag a group heading.' : 'Drag a slide onto another to move it there.') : p.reorderNote ?? 'These slides cannot be moved.'}</span>
      {p.onResetOrder && <button className="ml-auto flex shrink-0 items-center gap-1 rounded-md border border-line px-2 py-1 text-xs text-ink hover:border-muted" onClick={p.onResetOrder}><RotateCcw size={12} aria-hidden /> Original order</button>}
      <button className={`${p.onResetOrder ? '' : 'ml-auto'} shrink-0 rounded-md bg-preview px-2.5 py-1 text-xs font-semibold text-onaccent`} onClick={() => setReorderMode(false)}>Done</button>
    </div>
  ) : null
  const banner = <>{banner0}{webPreview}</>
  // Slide cards never shrink below their size: when space is short the list scrolls, and the monitors above shrink instead.
  const gridCls = mode === 'tile' ? 'grid grid-cols-[repeat(auto-fill,minmax(320px,1fr))] gap-4' : `grid ${COLS[cols] ?? COLS[0]} gap-3`
  if (mode === 'list') return <>{banner}{menuEl}<ul className="flex flex-col gap-1.5" aria-label="Slides">{p.slides.map((s, i) => card(s, i, 'list'))}</ul></>
  if (mode === 'group') {
    const hasGroups = sections.some((s) => s.name)
    return (
      <div className="flex flex-col gap-4" aria-label="Slides by group">
        {banner}{menuEl}
        {sections.map((sec) => (sec.items.length === 0 ? null : (
          <section key={sec.name || '(none)'} aria-label={sec.name || 'Ungrouped slides'}>
            {(sec.name || hasGroups) && (
              <div draggable={arranging && !!sec.name} onDragStart={(e) => { setGDrag({ kind: 'group', name: sec.name }); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', sec.name) }} onDragEnd={() => { setGDrag(null); setGOver(null) }}
                onDragOver={sec.name ? gOverAt(`g:${sec.name}`) : undefined} onDrop={sec.name ? gDrop({ kind: 'into', name: sec.name }) : undefined}
                className={`mb-2 flex items-center gap-2 rounded-md border-b border-line pb-1.5 ${gOver === `g:${sec.name}` ? 'bg-preview/20 ring-1 ring-preview' : ''} ${gDrag?.kind === 'group' && gDrag.name === sec.name ? 'opacity-40' : ''}`}>
                <button onClick={() => setFolded((f) => ({ ...f, [sec.name]: !f[sec.name] }))} aria-expanded={!folded[sec.name]}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left text-xs font-semibold uppercase tracking-wider text-muted hover:text-ink">
                  <ChevronDown size={13} aria-hidden className={`transition-transform ${folded[sec.name] ? '-rotate-90' : ''}`} />
                  {arranging && sec.name && <GripVertical size={13} aria-hidden className="cursor-grab" />}
                  {sec.name || 'No group'}
                  <span className="font-normal normal-case tracking-normal">{sec.items.length} slide{sec.items.length === 1 ? '' : 's'}</span>
                  {/* Folded: the slides' colours stay visible. */}
                  {folded[sec.name] && <span aria-label="Colours in this group" className="flex gap-0.5">{sec.items.map((s) => colorOf(s)).filter(Boolean).slice(0, 16).map((c, k) => <span key={k} className="h-2 w-4 rounded-sm" style={{ background: colorVar(c!) }} />)}</span>}
                </button>
              </div>
            )}
            {!folded[sec.name] && <ul className={gridCls}>{sec.items.map((s) => card(s, index.get(s.id) ?? 0, 'grid'))}</ul>}
          </section>
        )))}
        {arranging && gDrag && (
          <div onDragOver={gOverAt('end')} onDrop={gDrop({ kind: 'end' })}
            className={`rounded-md border border-dashed px-3 py-3 text-center text-xs ${gOver === 'end' ? 'border-preview bg-preview/10 text-preview' : 'border-line text-muted'}`}>
            {gDrag.kind === 'group' ? 'Drop here to move the group to the end' : 'Drop here: end of the presentation, out of any group'}
          </div>
        )}
      </div>
    )
  }
  return <>{banner}{menuEl}<ul className={gridCls} aria-label="Slides">{p.slides.map((s, i) => card(s, i, mode === 'tile' ? 'tile' : 'grid'))}</ul></>
}

/** Ids picked by Ctrl/Cmd+click (toggle) or Shift+click (range) on top of the previewed slide. Plain clicks clear the picks. */
export function nextPicks(picked: ReadonlySet<string>, order: string[], anchor: string | null, id: string, e: { ctrl: boolean; shift: boolean }): Set<string> {
  if (e.shift && anchor && order.includes(anchor)) {
    const a = order.indexOf(anchor), b = order.indexOf(id)
    return new Set(order.slice(Math.min(a, b), Math.max(a, b) + 1))
  }
  if (e.ctrl) { const n = new Set(picked); if (n.has(id)) n.delete(id); else n.add(id); return n }
  return new Set()
}
