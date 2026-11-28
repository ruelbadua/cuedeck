import { SermonNotesDialog } from './SermonNotes'
import { PptIcon } from '../components/PptIcon'
import { useUi } from './uiPrefs'
import { trashNote } from '@shared/organize'
import { ChordChartDialog } from './ChordChartDialog'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { moveId } from '@shared/organize'
import { usePresentations } from './presentationStore'
import { AddContentBar } from './AddContentBar'
import { SlideCollection, ViewSwitch, type CollectionSlide } from './SlideCollection'
import { ArrowDown, ArrowUp, BookOpen, Copy, Film, Image as ImageIcon, Infinity as InfinityIcon, Guitar, Headphones, Layers, LayoutTemplate, ListPlus, Minus, Music, Pause, Pencil, Music4, BookOpenText, Play, Plus, Printer, Repeat, RotateCcw, Square, Trash2, Type, Video, Volume2, VolumeX, CalendarDays, Tag, Hourglass } from 'lucide-react'
import { mediaUrl } from '../components/OutputView'
import { usePreviewSound, VideoPreview } from './Monitors'
import { useMedia } from './mediaStore'
import { autoSlideColor, colorVar, itemColor } from '@shared/slideColors'
import { GroupedList, menuItem, type ListEntry } from './GroupedList'
import { MenuIcon } from './FloatingMenu'
import { detailField, toolBtn, WorkHeader } from './WorkHeader'
import { ItemTimingFields } from './ServiceTiming'
import { fmtMinutes, totalPlannedSec } from '@shared/serviceTiming'
import { canColor, openEditor, setServiceSlideColor } from './SlideEditor'
import type { SlideColor } from '@shared/slideColors'
import { BackgroundPicker } from './BackgroundPicker'
import { selectedItemOf, useOperator } from './store'
import { parseKey, semitonesBetween, transposeKeyFlats } from '@shared/chords'
import type { PlaylistItem } from '@shared/types'
import { confirmAsk } from './confirm'
import { CountdownItemDetails } from './CountdownItem'
import { setItemsBackgroundAsk } from './bulkBackground'

const field = 'rounded border border-line bg-base px-2 py-1.5 text-sm text-ink'
const btn = 'flex items-center justify-center gap-1.5 rounded border border-line bg-raised px-2 py-2 text-xs hover:border-muted'
const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** What happens to the thing itself when an item is taken out of a service. */
function removeNote(item: PlaylistItem): string {
  switch (item.type) {
    case 'song': return 'The song stays in your library.'
    case 'presentation': return 'The presentation stays in your library.'
    case 'media': return 'The file stays in the media library.'
    case 'bible': return 'You can add the passage again from Scripture.'
    default: return 'Its text will be lost.'
  }
}

export function PlaylistBody() {
  const { playlist: p, playlistTrash, updatePlaylistMeta, duplicatePlaylist, deletePlaylist, restorePlaylist, setDialog } = useOperator()
  const [chart, setChart] = useState(false)
  const [notes, setNotes] = useState(false)
  const hiddenParts = useUi().hidden
  if (!p) return <p className="text-sm text-muted">Select a playlist from the list, or choose New playlist to plan a service.</p>
  return (
    <section aria-label="Playlist" className="flex min-h-0 flex-col gap-3">
      <WorkHeader title={p.name} placeholder="Service name" readOnly={playlistTrash} onTitle={(v) => void updatePlaylistMeta({ name: v })}
        badge={p.isTemplate ? <span className="shrink-0 rounded-full border border-preview px-2 py-0.5 text-[10px] font-bold tracking-wider text-preview">TEMPLATE</span> : playlistTrash ? <span className="shrink-0 rounded-full border border-warn px-2 py-0.5 text-[10px] font-bold tracking-wider text-warn">DELETED</span> : undefined}
        details={<>
          {!p.isTemplate && (
            <label className="flex items-center gap-1.5"><CalendarDays size={14} aria-hidden /><span className="sr-only">Service date</span>
              <input type="date" value={p.serviceDate ?? ''} disabled={playlistTrash} className={detailField} onChange={(e) => void updatePlaylistMeta({ serviceDate: e.target.value || null })} />
            </label>
          )}
          <label className="flex min-w-[220px] flex-1 items-center gap-1.5"><Tag size={14} aria-hidden /><span className="sr-only">Event</span>
            <input key={`${p.id}:${p.eventName}`} defaultValue={p.eventName} maxLength={120} disabled={playlistTrash} placeholder="Event (for example Easter Sunday, Youth night)" className={`${detailField} min-w-0 flex-1`}
              onBlur={(e) => { if (e.target.value !== p.eventName) void updatePlaylistMeta({ eventName: e.target.value }) }} />
          </label>
          <span className="tabular-nums">{p.items.length} item{p.items.length === 1 ? '' : 's'}{totalPlannedSec(p.items.map((i) => ({ id: i.id, plannedSec: i.plannedSec ?? null }))) ? ` · planned ${fmtMinutes(totalPlannedSec(p.items.map((i) => ({ id: i.id, plannedSec: i.plannedSec ?? null }))))}` : ''}</span>
        </>}
        actions={playlistTrash ? (
          <button className={toolBtn} onClick={() => void restorePlaylist()}><RotateCcw size={14} aria-hidden /> Restore</button>
        ) : <>
          <button className={toolBtn} disabled={p.items.length === 0} title="Run sheet: the order of service as a PDF for the band and tech team" onClick={() => setDialog('runSheet')}><Printer size={14} aria-hidden /><span className="tool-label">Run sheet</span></button>
          <button className={toolBtn} disabled={!p.items.some((i) => i.type === 'song')} title="Chord charts or lyric sheets for every song of this service, in today's keys" onClick={() => setChart(true)}><Music4 size={14} aria-hidden /><span className="tool-label">Chord charts</span></button>
          <button className={toolBtn} title="Sermon notes: shown a page at a time on the stage display, and printable" onClick={() => setNotes(true)}><BookOpenText size={14} aria-hidden /><span className="tool-label">Sermon notes</span></button>
        </>}
        more={playlistTrash ? [] : [
          { label: 'Duplicate', icon: <Copy size={14} aria-hidden />, run: () => void duplicatePlaylist() },
          p.isTemplate
            ? { label: 'New service from template', icon: <ListPlus size={14} aria-hidden />, run: () => void duplicatePlaylist({ asTemplate: false, name: `${p.name} – ${today()}` }) }
            : { label: 'Save as template', icon: <LayoutTemplate size={14} aria-hidden />, run: () => void duplicatePlaylist({ asTemplate: true, name: `${p.name} (template)` }) },
          { label: 'Run sheet (PDF)…', icon: <Printer size={14} aria-hidden />, run: () => setDialog('runSheet'), disabled: p.items.length === 0 },
          { label: 'Delete service', icon: <Trash2 size={14} aria-hidden />, danger: true, run: async () => { if (await confirmAsk(`Move “${p.name}” to Deleted playlists? You can restore it later. Your songs are not affected.`)) void deletePlaylist() } }
        ]} />
      {chart && <ChordChartDialog kind="playlist" onClose={() => setChart(false)} />}
      {notes && <SermonNotesDialog playlistId={p.id} onClose={() => setNotes(false)} />}
      {!playlistTrash && !hiddenParts.includes('addContent') && <AddContentBar target="service" compact />}
      <ItemSlides />
    </section>
  )
}

const TYPE_ICON = { song: Music, slide: Type, presentation: Layers, bible: BookOpen, media: ImageIcon } as const
/** The icon of a service item in its type colour (green songs, indigo Bible and text, orange video and motion, violet pictures, blue presentations). */
export function ItemIcon({ item, size = 16 }: { item: PlaylistItem; size?: number }) {
  const s = item.slides[0]
  if (item.source === 'camera') return <Video size={size} aria-hidden className="shrink-0" style={{ color: 'var(--ic-red)' }} />
  if (s?.countdown) return <Hourglass size={size} aria-hidden className="shrink-0" style={{ color: 'var(--ic-orange)' }} />
  if (item.source === 'powerpoint') return <PptIcon size={size} className="shrink-0" style={{ color: 'var(--ic-orange)' }} />
  const Icon = item.type === 'media' ? (s?.action ? (s.action.asset.kind === 'audio' ? Volume2 : Film) : ImageIcon) : item.type === 'slide' && s?.media?.kind === 'motion' ? InfinityIcon : TYPE_ICON[item.type]
  return <Icon size={size} aria-hidden className="shrink-0" style={{ color: colorVar(itemColor(item)) }} />
}

/**
 * SERVICE ORDER, in the left column: the running order with numbers, coloured type icons and collapsible groups. Drag an item above
 * another, onto a group (into it), above a group or to the end (out of it), or drag a group heading to move the whole group.
 * Up/Down select, Alt+Up/Down move, Delete removes from the service (never from the library), Ctrl+click picks several.
 */
export function ServiceOrderList() {
  const { playlist: p, playlistTrash, selectedId, selectedItemId, live, selectItem, goLive, moveItem, removeItem, groupItems, arrangeItems } = useOperator()
  if (!p) return <p className="p-4 text-sm text-muted">Choose a service at the top, or switch to Services to plan one.</p>
  const items = p.items
  const sel = selectedItemOf(p, selectedId, selectedItemId)
  const byId = new Map(items.map((i) => [i.id, i]))
  const focusRow = (id: number) => setTimeout(() => document.getElementById(`item-${id}`)?.focus(), 0)
  const entries: ListEntry[] = items.map((i) => ({
    id: i.id, title: i.title || 'Untitled slide', group: i.group,
    subtitle: i.missing ? 'Missing' : i.type === 'song' || i.type === 'presentation' || i.type === 'bible' ? `${i.slides.length} slide${i.slides.length === 1 ? '' : 's'}${i.notes ? ' · note' : ''}` : i.notes ? 'Note' : ''
  }))
  const onKeyDown = async (e: KeyboardEvent) => {
    const idx = items.findIndex((i) => i.id === sel?.id)
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const d = e.key === 'ArrowDown' ? 1 : -1
      if (e.altKey) { if (sel) { void moveItem(sel.id, idx + d); focusRow(sel.id) } }
      else { const next = items[Math.min(items.length - 1, Math.max(0, idx < 0 ? 0 : idx + d))]; if (next) { selectItem(next.id); focusRow(next.id) } }
    } else if (e.key === 'Delete' && sel) {
      e.preventDefault()
      if (await confirmAsk(`Remove “${sel.title}” from this service? ${removeNote(sel)}`)) void removeItem(sel.id)
    }
  }
  const edit = !playlistTrash
  return (
    <GroupedList label="Service order" heading="Service order" count storageKey={`order-${p.id}`} entries={entries} mode="runs" numbered compact
      activeId={sel?.id ?? null} onOpen={(id) => selectItem(id)} onActivate={(id) => { selectItem(id); goLive() }}
      onGroup={edit ? (ids, g) => groupItems(ids, g) : undefined}
      onBackground={edit ? (ids) => setItemsBackgroundAsk(ids) : undefined}
      onArrange={edit ? (next) => arrangeItems(next.order, Object.fromEntries([...next.groups].map(([id, g]) => [String(id), g]))) : undefined}
      onDelete={edit ? (id) => removeItem(id) : undefined} deleteWord="Remove from service"
      rowId={(e) => `item-${e.id}`} onKeyDown={onKeyDown}
      icon={(e) => { const it = byId.get(e.id); return it ? <ItemIcon item={it} /> : null }}
      color={(e) => { const it = byId.get(e.id); return it ? itemColor(it) : null }}
      rowTone={(e) => (live.current?.id.startsWith(`${e.id}:`) ? 'live' : null)}
      badge={(e) => {
        const it = byId.get(e.id)
        if (!it) return null
        if (live.current?.id.startsWith(`${e.id}:`)) return <span className="shrink-0 rounded bg-live px-1.5 py-0.5 text-[10px] font-bold text-white">LIVE</span>
        if (it.missing) return <span className="shrink-0 text-[10px] font-bold text-warn">MISSING</span>
        if (it.inTrash) return <span className="shrink-0 text-[10px] font-bold text-warn">DELETED</span>
        const chips = <>
          {it.hotkey && <kbd className="shrink-0 rounded border border-line bg-base px-1 text-[10px] font-semibold text-muted" title={`Hotkey ${it.hotkey}`}>{it.hotkey}</kbd>}
          {it.plannedSec ? <span className="shrink-0 text-[10px] tabular-nums text-muted" title="Planned time">{Math.round(it.plannedSec / 60)}′</span> : null}
        </>
        if (p.activeItemId === e.id) return <span className="flex shrink-0 items-center gap-1.5">{chips}<span className="text-[10px] text-muted" title="The last item sent live">last</span></span>
        return it.hotkey || it.plannedSec ? <span className="flex shrink-0 items-center gap-1.5">{chips}</span> : null
      }}
      menuExtra={(e, close) => {
        const it = byId.get(e.id)
        return it && it.slides.length > 0 ? (
          <button role="menuitem" className={menuItem} onClick={() => { close(); selectItem(it.id); openEditor({ itemId: it.id, slideId: it.slides[0].id }) }}><MenuIcon><Pencil size={14} aria-hidden /></MenuIcon> Edit content…</button>
        ) : null
      }}
      empty="This service is empty. Use the buttons above the slides to add songs, Scripture, media and more." />
  )
}

const NO_PICKS: ReadonlySet<string> = new Set()
const KEYS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']

/**
 * The key for this service, above the slides: −1 / +1 half step, the key it is played in (and how far it is moved), and the guitar
 * button for "Play in…" and "Original key". Only the band's chords change; the words and the song in the library stay as they are.
 */
function KeyControl({ item }: { item: PlaylistItem | null }) {
  const patchItem = useOperator((s) => s.patchItem)
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  // The key list closes on Esc or a click anywhere else, like the app's other drop-downs.
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', away); window.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', away); window.removeEventListener('keydown', esc) }
  }, [open])
  const ok = !!item && item.type === 'song' && !item.missing
  const base = ok ? item!.baseKey : ''
  const t = ok ? item!.transpose : 0
  const played = base ? transposeKeyFlats(base, t).key : ''
  const minor = !!parseKey(base)?.minor
  const set = (n: number) => { if (ok) patchItem(item!.id, { transpose: norm(n) }) }
  const label = !ok ? 'Key' : `${played || (t ? '' : '—')}${t ? ` ${t > 0 ? '+' : ''}${t}` : ''}`.trim()
  const cell = 'grid h-8 place-items-center px-2.5 text-sm disabled:opacity-40'
  return (
    <div ref={box} className="relative">
    <div className="flex items-center overflow-hidden rounded-lg border border-line bg-raised" role="group" aria-label="Key for this service"
      title={ok ? `Key for this service${base ? ` (saved in ${base})` : ''}. Only the band's chords change.` : 'Choose a song to change its key for this service'}>
      <button aria-label="Key for this service: play in…" aria-expanded={open} disabled={!ok} onClick={() => setOpen(!open)} className={`${cell} border-r border-line text-muted hover:text-ink`}><Guitar size={15} /></button>
      <button aria-label="Down one half step" disabled={!ok} onClick={() => set(t - 1)} className={`${cell} text-ink hover:bg-base`}><Minus size={15} /></button>
      <span aria-live="polite" className={`grid h-8 min-w-[56px] place-items-center px-2 text-sm font-bold ${ok && t ? 'bg-preview text-onaccent' : 'text-ink'}`}>{label}</span>
      <button aria-label="Up one half step" disabled={!ok} onClick={() => set(t + 1)} className={`${cell} text-ink hover:bg-base`}><Plus size={15} /></button>
    </div>
      {open && ok && (
        <div role="dialog" aria-label="Play in" className="absolute left-0 top-full z-50 mt-2 w-64 rounded-xl border border-line bg-panel p-3 shadow-pop">
          <div className="mb-2 text-xs text-muted">{base ? `Saved in ${base}. Play it in:` : 'This song has no key yet, so it moves by half steps.'}</div>
          {base && (
            <div className="grid grid-cols-4 gap-1">
              {KEYS.map((k) => {
                const key = `${k}${minor ? 'm' : ''}`
                const n = semitonesBetween(base, key)
                const on = played === key || (n !== null && norm(n) === t)
                return <button key={k} disabled={n === null} onClick={() => { if (n !== null) set(n); setOpen(false) }} className={`rounded-md px-2 py-1.5 text-sm ${on ? 'bg-preview font-semibold text-onaccent' : 'bg-raised text-ink hover:bg-base'}`}>{key}</button>
              })}
            </div>
          )}
          <button className="mt-2 w-full rounded-md border border-line px-2 py-1.5 text-xs text-ink hover:border-muted disabled:opacity-40" disabled={t === 0} onClick={() => { set(0); setOpen(false) }}>Original key</button>
        </div>
      )}
    </div>
  )
}

const fmt = (ms: number) => { const t = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}` }

/**
 * A video or audio item in the service: a large preview that plays (muted) as soon as it is picked, and the controls for it on the
 * audience screen: play / pause, stop, loop, mute and position. Before it is on the audience screen, Play there sends it.
 */
function MediaItemPanel({ item }: { item: PlaylistItem }) {
  const { goLive, select, settings } = useOperator()
  const playback = useMedia((s) => s.playback)
  const command = useMedia((s) => s.command)
  const [scrub, setScrub] = useState<number | null>(null)
  const previewSound = usePreviewSound((s) => s.on)
  const setPreviewSound = usePreviewSound((s) => s.set)
  const slide = item.slides[0]
  const asset = slide?.action?.asset
  if (!slide || !asset) return null
  const onAir = playback.asset?.id === asset.id
  const pos = scrub ?? (onAir ? playback.positionMs : 0)
  const dur = onAir ? playback.durationMs : 0
  const ctl = (on = false) => `grid h-10 w-10 place-items-center rounded-lg border ${on ? 'border-preview bg-preview text-onaccent' : 'border-line bg-raised text-ink hover:border-muted'} disabled:opacity-35`
  const sendLive = () => { select(slide.id); goLive() }
  const commit = () => { if (scrub !== null) { void command({ type: 'seek', ms: scrub }); setScrub(null) } }
  return (
    <div className="flex flex-col items-center gap-3">
      <div className="w-full max-w-[860px] overflow-hidden rounded-xl border border-line bg-black" style={{ aspectRatio: `${settings.outputWidth} / ${settings.outputHeight}` }}>
        {asset.kind === 'video'
          ? (settings.livePreviews !== false ? <VideoPreview assetId={asset.id} follow={playback} sound={previewSound} /> : <img src={mediaUrl('thumb', asset.id)} alt="" className="h-full w-full object-contain" />)
          : (
            <div className="flex h-full flex-col items-center justify-center gap-4 text-muted">
              <span className="flex items-center gap-2 text-lg"><Volume2 size={22} /> {asset.title}</span>
              {/* Listen before sending it: plays on this computer only. Hidden while the audience screen plays it, so it is never heard twice. */}
              {!onAir && <audio src={mediaUrl('asset', asset.id)} controls preload="metadata" aria-label={`Listen to ${asset.title} on this computer`} className="w-2/3" />}
              <span className="text-xs">{onAir ? 'Playing on the audience screen.' : 'Listen here first; the audience hears nothing until you press Play there.'}</span>
            </div>
          )}
      </div>
      <div className="flex w-full max-w-[860px] flex-wrap items-center gap-2" role="group" aria-label={`Playback of ${asset.title}`}>
        {onAir ? (
          <>
            <button className={ctl()} aria-label={playback.playing ? 'Pause' : 'Play'} title={playback.playing ? 'Pause' : 'Play'} onClick={() => void command({ type: playback.playing ? 'pause' : 'play' })}>{playback.playing ? <Pause size={17} /> : <Play size={17} />}</button>
            <button className={ctl()} aria-label={asset.kind === 'video' ? 'Stop and remove from the screen' : 'Stop'} title="Stop" onClick={() => void command({ type: 'stop' })}><Square size={15} /></button>
          </>
        ) : (
          <button className="flex h-10 items-center gap-2 rounded-lg bg-preview px-4 text-sm font-semibold text-onaccent" onClick={sendLive} title="Show it on the audience screen (Go Live)"><Play size={16} /> Play on the audience screen</button>
        )}
        <button className={ctl(onAir ? playback.loop : false)} disabled={!onAir} aria-pressed={onAir && playback.loop} aria-label="Loop" title="Loop" onClick={() => void command({ type: 'loop', loop: !playback.loop })}><Repeat size={16} /></button>
        <button className={ctl(onAir ? playback.muted : false)} disabled={!onAir} aria-pressed={onAir && playback.muted} aria-label={playback.muted ? 'Unmute' : 'Mute'} title={playback.muted ? 'Unmute' : 'Mute'} onClick={() => void command({ type: 'mute', muted: !playback.muted })}>{onAir && playback.muted ? <VolumeX size={16} /> : <Volume2 size={16} />}</button>
        {asset.kind === 'video' && (
          <button className={ctl(previewSound && !onAir)} disabled={onAir} aria-pressed={previewSound && !onAir} aria-label={previewSound ? 'Preview sound on' : 'Preview sound off'}
            title={onAir ? 'The sound comes from the audience screen while this video is on air' : previewSound ? 'Hearing the preview on this computer. Click to silence it.' : 'Hear the preview on this computer (the audience hears nothing)'}
            onClick={() => setPreviewSound(!previewSound)}><Headphones size={16} /></button>
        )}
        <span className="w-12 text-right text-xs tabular-nums text-muted">{fmt(pos)}</span>
        <input type="range" aria-label="Position" className="min-w-[160px] flex-1" min={0} max={Math.max(1, dur)} step={250} value={Math.min(pos, Math.max(1, dur))} disabled={!onAir || dur === 0}
          onChange={(e) => setScrub(Number(e.target.value))} onPointerUp={commit} onKeyUp={commit} onBlur={commit} />
        <span className="w-12 text-xs tabular-nums text-muted">{dur ? fmt(dur) : item.subtitle.split('·')[1]?.trim() ?? ''}</span>
      </div>
      <p className="text-xs text-muted">{onAir ? (playback.status === 'error' ? `Cannot play: ${playback.error ?? ''}` : 'On the audience screen. The preview above follows it; the sound comes from the audience screen.') : `Preview${previewSound && asset.kind === 'video' ? ' with sound on this computer' : ', without sound (headphones button to hear it)'}. Nothing shows on the audience screen until you press Play there or Go Live.`}</p>
    </div>
  )
}

function ItemSlides() {
  const { playlist: p, selectedId, selectedItemId, select, goLive, live, settings, updateItemNow } = useOperator()
  const reorderMode = usePresentations((s) => s.reorderMode)
  const item = selectedItemOf(p, selectedId, selectedItemId)
  if (!item || item.slides.length === 0) return <div className="flex items-center justify-end gap-2"><KeyControl item={null} /><ViewSwitch /></div>
  const { outputWidth: w, outputHeight: h } = settings
  // Songs take their section's colour, other items their type's, unless a slide has its own label.
  const fallback = itemColor(item)
  if (item.type === 'media' && item.slides[0]?.action) {
    return (
      <div>
        <div className="mb-3 flex items-center gap-2"><h3 className="flex min-w-0 items-center gap-2 text-sm font-semibold"><ItemIcon item={item} /> <span className="truncate">{item.title}</span> <span className="text-xs font-normal text-muted">{item.subtitle}</span></h3></div>
        <MediaItemPanel item={item} />
      </div>
    )
  }
  const reorderable = item.slides.length > 1 && !item.missing && (item.type === 'song' || item.type === 'presentation' || item.type === 'bible')
  const cards: CollectionSlide[] = item.slides.map((s, i) => ({ ...s, name: s.label || `Slide ${i + 1}`, group: '', autoColor: (s.colorAuto as SlideColor | undefined) ?? (item.type === 'song' ? null : item.type === 'media' ? fallback : autoSlideColor({ index: i })) }))
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h3 className="flex min-w-0 items-center gap-2 text-sm font-semibold"><ItemIcon item={item} /> <span className="truncate">{item.title}</span> <span className="hidden text-xs font-normal text-muted 2xl:inline">double-click to go live · right-click or the pencil to edit</span></h3>
        <span className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2"><KeyControl item={item} /><ViewSwitch /></span>
      </div>
      <SlideCollection slides={cards} w={w} h={h} previewId={selectedId} liveId={live.current?.id ?? null} picked={NO_PICKS}
        onPreview={(id) => select(id)} onGoLive={(id) => { select(id); goLive() }} emptyText="This item has no slides."
        onEdit={(id, focus) => { select(id); openEditor({ itemId: item.id, slideId: id, focus }) }}
        onColor={canColor(item) ? (id, c) => void setServiceSlideColor(item, id, c) : undefined} canColor={() => canColor(item)}
        // Reorder mode: arrange this item's slides for this service only (the song or presentation in the library keeps its order).
        onMove={reorderMode && reorderable ? (id, to) => {
          const from = item.slides.findIndex((x) => x.id === id)
          const order = item.slideOrder ?? item.slides.map((_, i) => i)
          if (from < 0 || from === to) return
          void updateItemNow(item.id, { slideOrder: moveId(order, order[from], to) })
        } : undefined}
        onResetOrder={reorderMode && item.slideOrder ? () => void updateItemNow(item.id, { slideOrder: null }) : undefined}
        reorderNote={item.slides.length < 2 ? 'This item has only one slide.' : 'Text slides and media cannot be reordered.'} />
    </div>
  )
}

const norm = (n: number): number => { const m = ((n % 12) + 12) % 12; return m > 6 ? m - 12 : m } // -5..6

/** Play a song in another key for this service only. The saved song is not changed. */
function ServiceKey({ item }: { item: PlaylistItem }) {
  const patchItem = useOperator((s) => s.patchItem)
  const base = item.baseKey
  const minor = !!parseKey(base)?.minor
  const played = base ? transposeKeyFlats(base, item.transpose).key : ''
  const set = (n: number) => patchItem(item.id, { transpose: norm(n) })
  const btnCls = 'rounded border border-line bg-raised px-2.5 py-1.5 text-xs text-ink hover:border-muted disabled:opacity-40'
  return (
    <div className="flex flex-col gap-2 border-t border-line pt-4" role="group" aria-label="Key for this service">
      <h3 className="text-xs font-semibold">Key for this service</h3>
      <p className="text-xs">{base ? `Saved key ${base}. This service: ${played}${item.transpose ? ` (${item.transpose > 0 ? '+' : ''}${item.transpose})` : ''}.` : item.transpose ? `Moved ${item.transpose > 0 ? '+' : ''}${item.transpose} half steps.` : 'No key is set on this song, so you can move it up or down by half steps.'}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        <button className={btnCls} onClick={() => set(item.transpose - 1)} aria-label="Down one half step">−1</button>
        <button className={btnCls} onClick={() => set(item.transpose + 1)} aria-label="Up one half step">+1</button>
        {base && (
          <select aria-label="Play in key" value="" className={`${field} py-1`} onChange={(e) => { const n = semitonesBetween(base, e.target.value); if (n !== null) set(n) }}>
            <option value="">Play in…</option>
            {['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'].map((k) => <option key={k} value={`${k}${minor ? 'm' : ''}`}>{k}{minor ? 'm' : ''}</option>)}
          </select>
        )}
        <button className={btnCls} disabled={item.transpose === 0} onClick={() => set(0)}>Original key</button>
      </div>
      <p className="text-[11px]">Only the chords the band sees change for this item. The lyrics, and the song in your library, stay as they are.</p>
    </div>
  )
}

export function PlaylistItemProperties() {
  const { playlist: p, selectedId, selectedItemId, live, patchItem, moveItem, removeItem, editSongFromItem } = useOperator()
  const shell = 'border-l border-line bg-panel p-4 text-sm text-muted'
  if (!p) return <aside className={shell}>Open a playlist to see item details.</aside>
  const item = selectedItemOf(p, selectedId, selectedItemId)
  if (!item) return <aside className={shell}>Select an item in the service order.</aside>
  const idx = p.items.findIndex((i) => i.id === item.id)
  const c = item.custom
  const dirty = !!c && !!live.current && live.current.id === item.slides[0]?.id && (live.current.text !== c.text || live.current.background !== c.background)
  return (
    <aside className="flex flex-col gap-4 overflow-auto border-l border-line bg-panel p-4" aria-label="Properties">
      <div>
        <h2 className="text-sm font-semibold">{item.title || 'Untitled slide'}</h2>
        <p className="text-xs text-muted">{item.subtitle}</p>
      </div>
      {item.missing && <p role="alert" className="rounded border border-warn bg-warn/15 p-2 text-xs text-warn">{item.type === 'media' ? 'This file is no longer in the media library, so there is nothing to show. Remove it or add the file again.' : 'This song is no longer in the library, so it has no slides. Remove it or add the song again.'}</p>}
      {item.inTrash && <p className="rounded border border-warn bg-warn/15 p-2 text-xs text-warn">{trashNote(item.type)}</p>}
      {item.type === 'media' && item.slides[0]?.action && <p className="rounded border border-line bg-base p-2 text-xs">Go Live starts this {item.slides[0].action.asset.kind} on the audience screen. Use the playback bar to pause, seek or stop.</p>}
      {item.type === 'song' && !item.missing && <ServiceKey item={item} />}
      {c?.countdown && <CountdownItemDetails itemId={item.id} cue={c.countdown} title={c.title} background={c.background} />}
      <ItemTimingFields item={item} />
      <label className="flex flex-col gap-1 text-xs text-muted">Operator notes <span className="text-[11px]">(never shown on the audience screen)</span>
        <textarea value={item.notes} rows={4} maxLength={2000} onChange={(e) => patchItem(item.id, { notes: e.target.value })} className={`${field} resize-none`} />
      </label>
      {c && !c.countdown && (
        <div className="flex flex-col gap-2 border-t border-line pt-4">
          <h3 className="text-xs font-semibold">Slide content</h3>
          {dirty && <p className="rounded border border-warn bg-warn/15 p-2 text-xs text-warn">Edits show on the audience screen only after you press Go Live.</p>}
          <input value={c.title} maxLength={120} aria-label="Slide title" className={field} onChange={(e) => patchItem(item.id, { slide: { ...c, title: e.target.value } })} />
          <textarea value={c.text} rows={5} maxLength={5000} aria-label="Slide text" className={`${field} resize-none`} onChange={(e) => patchItem(item.id, { slide: { ...c, text: e.target.value } })} />
          <label className="flex items-center justify-between text-xs text-muted">Background color
            <input type="color" value={c.background} className="h-8 w-14 cursor-pointer rounded border border-line bg-base" onChange={(e) => patchItem(item.id, { slide: { ...c, background: e.target.value } })} />
          </label>
          <BackgroundPicker value={c.media} onChange={(m) => patchItem(item.id, { slide: { ...c, media: m } })} />
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button className={btn} disabled={idx <= 0} onClick={() => void moveItem(item.id, idx - 1)}><ArrowUp size={14} /> Move earlier</button>
        <button className={btn} disabled={idx >= p.items.length - 1} onClick={() => void moveItem(item.id, idx + 1)}><ArrowDown size={14} /> Move later</button>
        {item.type === 'song' && item.refId !== null && !item.missing && (
          <button className={`${btn} col-span-2`} onClick={() => void editSongFromItem(item.refId as number)}><Pencil size={14} /> Edit song</button>
        )}
        <button className={`${btn} col-span-2 hover:border-live`} onClick={async () => {
          if (await confirmAsk(`Remove “${item.title}” from this service? ${removeNote(item)}`)) void removeItem(item.id)
        }}><Trash2 size={14} /> Remove from service</button>
      </div>
    </aside>
  )
}
