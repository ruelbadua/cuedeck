import { MOTION_LOOPS } from '@shared/motionLoops'
import { MotionThumb } from './BackgroundPicker'
import { useEffect, useMemo, useState } from 'react'
import { NO_PICKS, keepShown, pickAll, pickClick } from '@shared/multiSelect'
import { AlertTriangle, ArrowUpDown, Check, CheckSquare, Flag, Plus, SkipBack, SkipForward, ChevronRight, Download, Film, Folder, FolderPlus, HardDrive, Image as ImageIcon, LayoutGrid, Library, List, Music, Pause, Play, RotateCcw, Square, Trash2, Upload, UploadCloud, Volume2, VolumeX, Wrench, X } from 'lucide-react'
import { sortAssets, sortEntries, type LocalListing } from '@shared/localFiles'
import { around, parseMarkers, type MediaMarker } from '@shared/markers'
import { askName } from './prompt'
import type { MediaSort } from '@shared/uiPrefs'
import { updateUi, useUi } from './uiPrefs'
import { describeMediaError, formatBytes, formatDuration } from '@shared/media'
import type { MediaAsset, MediaCategory, MediaType, MediaUsage } from '@shared/types'
import { mediaUrl } from '../components/OutputView'
import { MediaThumb } from './BackgroundPicker'
import { Modal } from './Panels'
import { useMedia } from './mediaStore'
import { StockDialog } from './StockView'
import { useOperator } from './store'
import { confirmAsk } from './confirm'

const field = 'rounded border border-line bg-base px-2 py-1.5 text-sm text-ink'
const btn = 'flex items-center justify-center gap-1.5 rounded border border-line bg-raised px-2.5 py-2 text-xs hover:border-muted disabled:opacity-45'

const CHIPS: { label: string; type: MediaType | null; category: MediaCategory | null }[] = [
  { label: 'All', type: null, category: null }, { label: 'Images', type: 'image', category: null }, { label: 'Videos', type: 'video', category: null },
  { label: 'Audio', type: 'audio', category: null }, { label: 'Backgrounds', type: null, category: 'background' }, { label: 'Motion loops', type: 'video', category: 'background' }, { label: 'Logos', type: null, category: 'logo' }
]

/** The built-in motion loops, shown with your own motion backgrounds. Pick one as a background from any background chooser (Motion…). */
function BuiltInLoops() {
  return (
    <section aria-label="Built-in motion loops" className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">Built-in motion loops <span className="font-normal text-muted">· {MOTION_LOOPS.length} · use them from any background chooser with Motion…</span></h3>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2">
        {MOTION_LOOPS.map((l) => (
          <li key={l.id} className="overflow-hidden rounded-lg border border-line">
            <MotionThumb id={l.id} animate className="aspect-video w-full" />
            <div className="bg-raised px-2 py-1 text-xs"><span className="font-semibold text-ink">{l.name}</span> <span className="text-muted">{l.mood}</span></div>
          </li>
        ))}
      </ul>
      <h3 className="mt-2 text-sm font-semibold">Your motion backgrounds</h3>
    </section>
  )
}

const SORTS: { id: MediaSort; label: string }[] = [{ id: 'newest', label: 'Newest first' }, { id: 'oldest', label: 'Oldest first' }, { id: 'type', label: 'By type' }, { id: 'name', label: 'Name A–Z' }]
const TYPE_ICON = { image: ImageIcon, video: Film, audio: Music, folder: Folder } as const
const fmtDate = (ms: number) => new Date(ms).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })

/** Sort order and grid/list view, shared by the library and the folders on this computer, and remembered with the layout. */
function ViewControls() {
  const ui = useUi()
  const set = (p: Partial<typeof ui.media>) => updateUi((u) => ({ ...u, media: { ...u.media, ...p } }), 0)
  return (
    <div className="ml-auto flex items-center gap-2">
      <label className="flex items-center gap-1.5 text-xs text-muted"><ArrowUpDown size={14} aria-hidden />
        <select aria-label="Sort media" value={ui.media.sort} onChange={(e) => set({ sort: e.target.value as MediaSort })} className={`${field} text-xs`}>
          {SORTS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
      </label>
      <div role="radiogroup" aria-label="View" className="flex rounded-lg border border-line bg-raised p-0.5">
        {(['grid', 'list'] as const).map((v) => {
          const Icon = v === 'grid' ? LayoutGrid : List
          return <button key={v} role="radio" aria-checked={ui.media.view === v} aria-label={v === 'grid' ? 'Grid view' : 'List view'} title={v === 'grid' ? 'Grid' : 'List'} onClick={() => set({ view: v })}
            className={`grid h-7 w-8 place-items-center rounded-md ${ui.media.view === v ? 'bg-preview text-onaccent' : 'text-muted hover:text-ink'}`}><Icon size={15} /></button>
        })}
      </div>
    </div>
  )
}

export function MediaBody() {
  const m = useMedia()
  const ui = useUi()
  const [over, setOver] = useState(0)
  const [stock, setStock] = useState(false)
  const [place, setPlace] = useState<'library' | 'computer'>('library')
  const onDrop = (files: File[]) => { setOver(0); const paths = window.api.media.pathsFor(files).filter(Boolean); if (paths.length) { setPlace('library'); void m.importPaths(paths) } }
  const assets = useMemo(() => sortAssets(m.assets, ui.media.sort), [m.assets, ui.media.sort])
  const order = useMemo(() => assets.map((a) => a.id), [assets])
  // Picks follow what is shown: a search, a filter or a delete drops what is no longer in the list.
  useEffect(() => { const k = keepShown(useMedia.getState().picks, order); if (k !== useMedia.getState().picks) m.setPicks(k) }, [order]) // eslint-disable-line react-hooks/exhaustive-deps
  const picked = m.picks.ids
  const many = picked.length > 1
  const click = (e: React.MouseEvent, id: number) => {
    m.select(id)
    m.setPicks(pickClick(m.picks, id, order, { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey }))
  }
  const tick = (id: number) => m.setPicks(pickClick(m.picks, id, order, { toggle: true }))
  const deletePicked = async () => {
    const ids = picked.length ? picked : m.selectedId !== null ? [m.selectedId] : []
    if (!ids.length) return
    const names = assets.filter((a) => ids.includes(a.id)).slice(0, 6).map((a) => `• ${a.name}`).join('\n') + (ids.length > 6 ? `\n…and ${ids.length - 6} more` : '')
    if (m.trash) {
      if (await confirmAsk(`Delete ${ids.length} file${ids.length === 1 ? '' : 's'} for good?\n\n${names}\n\nThis cannot be undone. Files still used by a song, slide, theme or service are kept.`)) void m.purgeMany(ids)
    } else if (await confirmAsk(`Move ${ids.length} file${ids.length === 1 ? '' : 's'} to Deleted?\n\n${names}\n\nAnything that uses them keeps working until you remove them for good.`)) void m.trashMany(ids)
  }
  const onKeys = (e: React.KeyboardEvent) => {
    const typing = (e.target as HTMLElement).closest('input, textarea, select, [contenteditable="true"]')
    if (typing || place !== 'library') return
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); m.setPicks(pickAll({ ids: [], anchor: null }, order)) }
    else if (e.key === 'Delete' && (picked.length || m.selectedId !== null)) { e.preventDefault(); void deletePicked() }
    else if (e.key === 'Escape' && picked.length) { e.stopPropagation(); m.setPicks(NO_PICKS) }
  }
  const tickBox = (id: number) => (
    <span role="checkbox" aria-checked={picked.includes(id)} aria-label="Pick this file" tabIndex={-1}
      onClick={(e) => { e.stopPropagation(); tick(id) }}
      className={`grid h-5 w-5 shrink-0 place-items-center rounded border-2 transition ${picked.includes(id) ? 'border-preview bg-preview text-onaccent' : 'border-white/70 bg-black/40 text-transparent'} ${many ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'}`}>
      <Check size={13} strokeWidth={3} aria-hidden className={picked.includes(id) ? '' : 'invisible'} />
    </span>
  )
  const tab = (id: typeof place, label: string, Icon: typeof Folder) => (
    <button role="tab" aria-selected={place === id} onClick={() => setPlace(id)} className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${place === id ? 'bg-preview text-onaccent' : 'text-muted hover:text-ink'}`}><Icon size={14} aria-hidden /> {label}</button>
  )
  return (
    <section aria-label="Media library" className="relative flex min-h-0 flex-col gap-3" onKeyDown={onKeys}
      onDragEnter={(e) => { if (Array.from(e.dataTransfer.types).includes('Files')) { e.preventDefault(); setOver((n) => n + 1) } }}
      onDragOver={(e) => { if (Array.from(e.dataTransfer.types).includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy' } }}
      onDragLeave={() => setOver((n) => Math.max(0, n - 1))}
      onDrop={(e) => { e.preventDefault(); onDrop(Array.from(e.dataTransfer.files)) }}>
      {over > 0 && (
        <div className="pointer-events-none absolute inset-0 z-20 grid place-items-center rounded-xl border-2 border-dashed border-preview bg-base/85 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-2 text-center"><UploadCloud size={40} className="text-preview" aria-hidden /><span className="text-lg font-semibold text-ink">Drop to add to the media library</span><span className="text-xs text-muted">Pictures, videos and audio. Each file is copied once into the media folder.</span></div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="Where" className="flex rounded-lg border border-line bg-raised p-0.5">{tab('library', 'Library', Library)}{tab('computer', 'This computer', HardDrive)}</div>
        {place === 'library' && <>
          <input type="search" value={m.query} onChange={(e) => m.setQuery(e.target.value)} placeholder="Search media" aria-label="Search media" className={`${field} w-56`} />
          <button className={`${btn} border-preview text-preview`} disabled={m.busy !== null} onClick={() => void m.importDialog()}><Upload size={14} aria-hidden /> Import files…</button>
          <button className={btn} onClick={() => setStock(true)} title="Search free photos and videos from Pexels">Stock backgrounds…</button>
          <MoreTools />
          <button className={btn} disabled={order.length === 0} onClick={() => m.setPicks(pickAll(m.picks, order))} title="Pick every file shown (Ctrl+A). Ctrl+click picks one more, Shift+click picks a range.">
            <CheckSquare size={14} aria-hidden /> {order.length > 0 && order.every((x) => picked.includes(x)) ? 'Select none' : 'Select all'}
          </button>
          <button aria-pressed={m.trash} className={`${btn} ${m.trash ? 'border-warn text-warn' : ''}`} onClick={() => m.setTrash(!m.trash)}><Trash2 size={14} /> Deleted</button>
        </>}
        <ViewControls />
      </div>
      {place === 'computer' ? <LocalBrowser /> : <>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter">
        {CHIPS.map((c) => {
          const on = m.type === c.type && m.category === c.category
          return <button key={c.label} aria-pressed={on} onClick={() => m.setFilter({ type: c.type, category: c.category })}
            className={`rounded-full border px-3 py-1 text-xs ${on ? 'border-preview text-preview' : 'border-line text-muted hover:text-ink'}`}>{c.label}</button>
        })}
      </div>
      {!m.trash && m.type === 'video' && m.category === 'background' && <BuiltInLoops />}
      {m.busy && <p role="status" className="text-sm text-preview">{m.busy}</p>}
      {m.message && <p role={m.message.ok ? 'status' : 'alert'} className={`text-sm ${m.message.ok ? 'text-ok' : 'text-live'}`}>{m.message.text}</p>}
      {many && (
        <div role="toolbar" aria-label="Picked files" className="pop-in sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-preview/50 bg-preview/10 px-3 py-2 shadow-card">
          <span className="text-sm font-semibold text-ink">{picked.length} selected</span>
          <span className="text-xs text-muted">of {order.length}</span>
          <button className={btn} onClick={() => m.setPicks(pickAll({ ids: [], anchor: null }, order))} disabled={picked.length === order.length}>Select all {order.length}</button>
          <button className={btn} onClick={() => m.setPicks(NO_PICKS)}><X size={14} aria-hidden /> Clear</button>
          <span className="ml-auto" />
          {m.trash && <button className={btn} onClick={() => void m.restoreMany(picked)}><RotateCcw size={14} aria-hidden /> Restore</button>}
          <button className={`${btn} border-live/60 text-live hover:border-live`} onClick={() => void deletePicked()}><Trash2 size={14} aria-hidden /> {m.trash ? 'Delete for good' : 'Delete'}</button>
        </div>
      )}
      {assets.length === 0 ? (
        <div className="grid place-items-center rounded-xl border-2 border-dashed border-line py-12 text-center">
          <UploadCloud size={30} className="mb-2 text-muted" aria-hidden />
          <p className="text-sm text-muted">{m.trash ? 'No deleted files.' : 'No media yet. Drag pictures, videos or audio here, choose Import files…, or browse This computer.'}</p>
        </div>
      ) : ui.media.view === 'grid' ? (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3">
          {assets.map((a) => {
            const gone = m.missing.includes(a.id)
            const Icon = TYPE_ICON[a.type]
            return (
              <li key={a.id} className="group relative">
                <button onClick={(e) => click(e, a.id)} aria-pressed={m.selectedId === a.id || picked.includes(a.id)} data-asset={a.id}
                  className={`block w-full overflow-hidden rounded-lg border-2 bg-panel text-left transition-colors ${many ? (picked.includes(a.id) ? 'border-preview ring-2 ring-preview/30' : 'border-line hover:border-muted') : m.selectedId === a.id ? 'border-preview' : 'border-line hover:border-muted'}`}>
                  <MediaThumb asset={a} className="aspect-video w-full" />
                  <div className="p-2">
                    <div className="flex items-center gap-1.5 truncate text-sm"><Icon size={13} aria-hidden className="shrink-0" />{a.name}</div>
                    <div className="truncate text-xs text-muted">{a.durationMs ? `${formatDuration(a.durationMs)} · ` : ''}{formatBytes(a.sizeBytes)}</div>
                    {gone && <div className="flex items-center gap-1 text-xs font-semibold text-live"><AlertTriangle size={12} /> FILE MISSING</div>}
                    {a.probeError && !gone && <div className="flex items-center gap-1 text-xs font-semibold text-warn"><AlertTriangle size={12} /> CAN’T PLAY</div>}
                  </div>
                </button>
                <div className="absolute left-2 top-2">{tickBox(a.id)}</div>
              </li>
            )
          })}
        </ul>
      ) : (
        <div role="table" aria-label="Media files" className="overflow-hidden rounded-lg border border-line">
          <div role="row" className="grid grid-cols-[20px_56px_minmax(0,1fr)_80px_80px_90px_110px] gap-3 border-b border-line bg-raised px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
            <span /><span /><span role="columnheader">Name</span><span role="columnheader">Type</span><span role="columnheader">Length</span><span role="columnheader">Size</span><span role="columnheader">Added</span>
          </div>
          {assets.map((a) => {
            const gone = m.missing.includes(a.id)
            const Icon = TYPE_ICON[a.type]
            return (
              <button key={a.id} role="row" onClick={(e) => click(e, a.id)} aria-pressed={m.selectedId === a.id || picked.includes(a.id)} data-asset={a.id}
                className={`group grid w-full grid-cols-[20px_56px_minmax(0,1fr)_80px_80px_90px_110px] items-center gap-3 border-b border-line px-3 py-1.5 text-left text-sm last:border-b-0 ${(many ? picked.includes(a.id) : m.selectedId === a.id) ? 'bg-preview/15' : 'hover:bg-raised'}`}>
                {tickBox(a.id)}
                <MediaThumb asset={a} className="aspect-video w-14 rounded" />
                <span className="flex min-w-0 items-center gap-1.5"><span className="truncate">{a.name}</span>{gone && <AlertTriangle size={13} className="shrink-0 text-live" aria-label="File missing" />}{a.probeError && !gone && <AlertTriangle size={13} className="shrink-0 text-warn" aria-label="Can’t play" />}</span>
                <span className="flex items-center gap-1.5 text-xs capitalize text-muted"><Icon size={13} aria-hidden />{a.type}</span>
                <span className="text-xs tabular-nums text-muted">{a.durationMs ? formatDuration(a.durationMs) : '—'}</span>
                <span className="text-xs tabular-nums text-muted">{formatBytes(a.sizeBytes)}</span>
                <span className="text-xs text-muted">{a.createdAt ? fmtDate(Date.parse(a.createdAt.replace(' ', 'T') + (a.createdAt.includes('Z') ? '' : 'Z'))) : ''}</span>
              </button>
            )
          })}
        </div>
      )}
      </>}
      {stock && <StockDialog onClose={() => setStock(false)} />}
    </section>
  )
}

/** The library's housekeeping, in one menu. */
function MoreTools() {
  const m = useMedia()
  const [open, setOpen] = useState(false)
  return (
    <div className="relative">
      <button className={btn} aria-expanded={open} onClick={() => setOpen(!open)}><Wrench size={14} aria-hidden /> Tools</button>
      {open && (
        <div role="menu" className="pop-in absolute left-0 top-full z-30 mt-1 flex w-60 flex-col rounded-lg border border-line bg-panel p-1 shadow-pop" onMouseLeave={() => setOpen(false)}>
          {[['Check for missing files', () => void m.checkMissing()], ['Remove unused files…', () => void m.removeUnused()], ['Open the media folder', () => void window.api.media.openFolder()]].map(([label, run]) => (
            <button key={label as string} role="menuitem" onClick={() => { setOpen(false); (run as () => void)() }} className="rounded-md px-3 py-2 text-left text-sm text-ink hover:bg-raised">{label as string}</button>
          ))}
        </div>
      )}
    </div>
  )
}

const localUrl = (p: string) => `media://local/?p=${encodeURIComponent(p)}`

/**
 * This computer: folders of pictures, videos and music you add (Pictures, a USB stick, a shared drive). Browse them like a file
 * window and import what you need: double-click one, or tick several and Import. Nothing is copied until you import.
 */
function LocalBrowser() {
  const ui = useUi()
  const m = useMedia()
  const folders = ui.media.folders
  const [path, setPath] = useState<string | null>(folders[0] ?? null)
  const [listing, setListing] = useState<LocalListing | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [picked, setPicked] = useState<string[]>([])
  const [filter, setFilter] = useState<MediaType | null>(null)
  const [q, setQ] = useState('')
  useEffect(() => { if (path && !folders.some((f) => path.startsWith(f))) setPath(folders[0] ?? null) }, [folders, path])
  useEffect(() => {
    setPicked([]); setError(null)
    if (!path) { setListing(null); return }
    let gone = false
    window.api.media.listLocal(path).then((l) => { if (!gone) setListing(l) }).catch((e: Error) => { if (!gone) { setListing(null); setError(e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')) } })
    return () => { gone = true }
  }, [path])
  const add = async () => {
    const f = await window.api.media.addLocalFolder()
    if (!f) return
    updateUi((u) => ({ ...u, media: { ...u.media, folders: [...u.media.folders.filter((x) => x !== f), f] } }), 0)
    setPath(f)
  }
  const remove = (f: string) => updateUi((u) => ({ ...u, media: { ...u.media, folders: u.media.folders.filter((x) => x !== f) } }), 0)
  const shown = listing ? sortEntries(listing.entries.filter((e) => (e.kind === 'folder' || !filter || e.kind === filter) && (!q.trim() || e.name.toLowerCase().includes(q.trim().toLowerCase()))), ui.media.sort) : []
  const files = shown.filter((e) => e.kind !== 'folder')
  const importNow = async (paths: string[]) => { if (paths.length) { await m.importPaths(paths); setPicked([]) } }
  const crumbs = listing ? (() => {
    const rel = listing.path.slice(listing.folder.length).split(/[\\/]/).filter(Boolean)
    const sep = listing.folder.includes('\\') ? '\\' : '/'
    return [{ name: listing.folder.split(/[\\/]/).filter(Boolean).pop() ?? listing.folder, path: listing.folder }, ...rel.map((n, i) => ({ name: n, path: listing.folder + sep + rel.slice(0, i + 1).join(sep) }))]
  })() : []
  const toggle = (p: string) => setPicked((s) => (s.includes(p) ? s.filter((x) => x !== p) : [...s, p]))
  return (
    <div className="grid min-h-0 grid-cols-[220px_minmax(0,1fr)] gap-3">
      <nav aria-label="Folders on this computer" className="flex flex-col gap-1 rounded-lg border border-line bg-panel p-2">
        <span className="px-1 pb-1 text-[11px] font-bold uppercase tracking-wider text-muted">Folders</span>
        {folders.map((f) => (
          <div key={f} className={`group flex items-center gap-1 rounded-md ${path && path.startsWith(f) ? 'bg-preview/15 text-ink' : 'text-muted hover:bg-raised hover:text-ink'}`}>
            <button className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left text-sm" title={f} onClick={() => setPath(f)}><Folder size={15} aria-hidden className="shrink-0" /><span className="truncate">{f.split(/[\\/]/).filter(Boolean).pop() ?? f}</span></button>
            <button className="mr-1 grid h-6 w-6 shrink-0 place-items-center rounded text-muted opacity-0 hover:text-live group-hover:opacity-100 focus:opacity-100" aria-label={`Remove ${f} from the list`} title="Remove from the list (nothing is deleted)" onClick={() => remove(f)}><X size={13} /></button>
          </div>
        ))}
        <button className={`${btn} mt-1`} onClick={() => void add()}><FolderPlus size={14} aria-hidden /> Add a folder…</button>
        <p className="px-1 pt-1 text-[11px] text-muted">Add Pictures, Videos, Music, a USB stick or a shared drive. Only the folders you add are shown.</p>
      </nav>
      <div className="flex min-w-0 flex-col gap-2">
        {!path ? (
          <div className="grid place-items-center rounded-xl border-2 border-dashed border-line py-14 text-center text-sm text-muted">
            <HardDrive size={30} className="mb-2" aria-hidden />Add a folder to browse the pictures, videos and music on this computer.
            <button className={`${btn} mt-3 border-preview text-preview`} onClick={() => void add()}><FolderPlus size={14} aria-hidden /> Add a folder…</button>
          </div>
        ) : <>
          <div className="flex flex-wrap items-center gap-2">
            <nav aria-label="Folder path" className="flex min-w-0 flex-1 items-center gap-1 text-sm">
              {crumbs.map((c, i) => <span key={c.path} className="flex min-w-0 items-center gap-1">{i > 0 && <ChevronRight size={13} className="shrink-0 text-muted" aria-hidden />}<button className={`truncate rounded px-1 ${i === crumbs.length - 1 ? 'font-semibold text-ink' : 'text-muted hover:text-ink'}`} onClick={() => setPath(c.path)}>{c.name}</button></span>)}
            </nav>
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find in this folder" aria-label="Find in this folder" className={`${field} w-48 text-xs`} />
            <select aria-label="Show" value={filter ?? ''} onChange={(e) => setFilter((e.target.value || null) as MediaType | null)} className={`${field} text-xs`}>
              <option value="">Everything</option><option value="image">Pictures</option><option value="video">Videos</option><option value="audio">Audio</option>
            </select>
          </div>
          <div className="flex items-center gap-2 text-xs text-muted">
            <span>{files.length} file{files.length === 1 ? '' : 's'}{listing?.truncated ? ' (the first 2000)' : ''}</span>
            {files.length > 0 && <button className="underline hover:text-ink" onClick={() => setPicked(picked.length === files.length ? [] : files.map((f) => f.path))}>{picked.length === files.length ? 'Pick none' : 'Pick all'}</button>}
            <span className="flex-1" />
            {m.busy && <span role="status" className="text-preview">{m.busy}</span>}
            <button disabled={picked.length === 0 || m.busy !== null} onClick={() => void importNow(picked)} className="flex items-center gap-1.5 rounded-lg bg-preview px-3 py-1.5 font-semibold text-onaccent disabled:opacity-40"><Download size={13} aria-hidden /> Import {picked.length || ''} into the library</button>
          </div>
          {error && <p role="alert" className="text-sm text-live">{error}</p>}
          {m.message && <p role={m.message.ok ? 'status' : 'alert'} className={`text-sm ${m.message.ok ? 'text-ok' : 'text-live'}`}>{m.message.text}</p>}
          {shown.length === 0 && !error && <p className="py-10 text-center text-sm text-muted">No pictures, videos or audio here.</p>}
          {ui.media.view === 'grid' ? (
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3">
              {shown.map((e) => {
                const Icon = TYPE_ICON[e.kind]
                const sel = picked.includes(e.path)
                return (
                  <li key={e.path} className="group relative">
                    <button onClick={() => (e.kind === 'folder' ? setPath(e.path) : toggle(e.path))} onDoubleClick={() => { if (e.kind !== 'folder') void importNow([e.path]) }}
                      aria-pressed={e.kind === 'folder' ? undefined : sel} title={e.kind === 'folder' ? `Open ${e.name}` : `${e.name}: click to pick, double-click to import now`}
                      className={`block w-full overflow-hidden rounded-lg border-2 bg-panel text-left ${sel ? 'border-preview' : 'border-line hover:border-muted'}`}>
                      <span className="relative grid aspect-video w-full place-items-center overflow-hidden bg-base">
                        {e.kind === 'image' ? <img src={localUrl(e.path)} alt="" loading="lazy" draggable={false} className="h-full w-full object-cover" />
                          : e.kind === 'video' ? <video src={`${localUrl(e.path)}#t=1`} preload="metadata" muted className="h-full w-full object-cover" />
                          : <Icon size={30} aria-hidden className="text-muted" />}
                        {sel && <span className="absolute right-1.5 top-1.5 grid h-5 w-5 place-items-center rounded-full bg-preview text-onaccent"><Check size={12} /></span>}
                      </span>
                      <span className="flex items-center gap-1.5 p-2 text-sm"><Icon size={13} aria-hidden className="shrink-0" /><span className="truncate">{e.name}</span></span>
                    </button>
                  </li>
                )
              })}
            </ul>
          ) : (
            <div role="table" aria-label="Files in this folder" className="overflow-hidden rounded-lg border border-line">
              {shown.map((e) => {
                const Icon = TYPE_ICON[e.kind]
                const sel = picked.includes(e.path)
                return (
                  <button key={e.path} role="row" onClick={() => (e.kind === 'folder' ? setPath(e.path) : toggle(e.path))} onDoubleClick={() => { if (e.kind !== 'folder') void importNow([e.path]) }}
                    className={`grid w-full grid-cols-[24px_minmax(0,1fr)_80px_90px_110px] items-center gap-3 border-b border-line px-3 py-2 text-left text-sm last:border-b-0 ${sel ? 'bg-preview/15' : 'hover:bg-raised'}`}>
                    <Icon size={15} aria-hidden />
                    <span className="truncate">{e.name}</span>
                    <span className="text-xs capitalize text-muted">{e.kind}</span>
                    <span className="text-xs tabular-nums text-muted">{e.kind === 'folder' ? '' : formatBytes(e.sizeBytes)}</span>
                    <span className="text-xs text-muted">{fmtDate(e.modifiedMs)}</span>
                  </button>
                )
              })}
            </div>
          )}
        </>}
      </div>
    </div>
  )
}

export function MediaProperties() {
  const m = useMedia()
  const a = m.assets.find((x) => x.id === m.selectedId)
  const [usage, setUsage] = useState<MediaUsage | null>(null)
  const [playError, setPlayError] = useState<string | null>(null)
  useEffect(() => {
    setUsage(null)
    setPlayError(null)
    if (a) void window.api.media.usage(a.id).then(setUsage).catch(() => undefined)
  }, [a?.id, a?.sha256]) // eslint-disable-line react-hooks/exhaustive-deps
  const shell = 'border-l border-line bg-panel p-4 text-sm text-muted'
  if (!a) return <aside className={shell}>Select a file to see its details, test it, or rename it.</aside>
  const gone = m.missing.includes(a.id)
  const src = mediaUrl('asset', a.id)
  const onErr = (code: number | undefined) => setPlayError(describeMediaError(code))
  return (
    <aside className="flex flex-col gap-3 overflow-auto border-l border-line bg-panel p-4" aria-label="Properties">
      {a.type === 'image' && <img src={src} alt="" className="max-h-48 w-full rounded border border-line bg-base object-contain" />}
      {a.type === 'video' && <video key={a.sha256} src={src} controls preload="metadata" className="max-h-48 w-full rounded border border-line bg-black" onError={(e) => onErr(e.currentTarget.error?.code)} />}
      {a.type === 'audio' && <audio key={a.sha256} src={src} controls preload="metadata" className="w-full" onError={(e) => onErr(e.currentTarget.error?.code)} />}
      {a.type !== 'image' && <p className="text-xs">This player runs in the operator window so you can test the file. Use “Play on audience screen” to try it on the projector.</p>}
      {gone && <p role="alert" className="rounded border border-live bg-live/15 p-2 text-xs text-live">The file is missing from disk. Choose Replace file to point everything that uses it at a new copy.</p>}
      {(a.probeError || playError) && <p role="alert" className="rounded border border-warn bg-warn/15 p-2 text-xs text-warn">{playError ?? a.probeError}</p>}
      {a.type !== 'image' && <MarkerList asset={a} />}
      {(a.probeError || playError) && a.type !== 'image' && (
        <button className={`${btn} border-preview text-preview`} disabled={m.busy !== null} title="Makes an MP4 (H.264 and AAC) that every screen can play, in place of this file; everything that uses it keeps working"
          onClick={async () => { try { await window.api.media.convert(a.id); await m.load(); useOperator.getState().showInfo(`“${a.name}” was converted and now plays everywhere`) } catch (e) { useOperator.getState().setNotice((e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')) } }}>
          Convert to MP4
        </button>
      )}
      <label className="flex flex-col gap-1 text-xs">Name
        <input key={`${a.id}:${a.name}`} defaultValue={a.name} maxLength={120} className={field}
          onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== a.name) void m.update(a.id, { name: v }) }} />
      </label>
      <label className="flex flex-col gap-1 text-xs">Category
        <select value={a.category} className={field} onChange={(e) => void m.update(a.id, { category: e.target.value as MediaCategory })}>
          {(['image', 'video', 'audio', 'background', 'logo', 'other'] as const).map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </label>
      <dl className="grid grid-cols-[90px_1fr] gap-x-2 gap-y-1 text-xs">
        <dt>Type</dt><dd className="text-ink">{a.mime || a.type}</dd>
        <dt>Size</dt><dd className="text-ink">{formatBytes(a.sizeBytes)}</dd>
        {a.width && a.height && <><dt>Dimensions</dt><dd className="text-ink">{a.width} × {a.height}</dd></>}
        {a.durationMs && <><dt>Length</dt><dd className="text-ink">{formatDuration(a.durationMs)}</dd></>}
        <dt>Added</dt><dd className="text-ink">{a.createdAt.slice(0, 10)}</dd>
        <dt>Used in</dt>
        <dd className="text-ink">{usage === null ? '…' : usage.total === 0 ? 'Nothing yet' : [...usage.songs.map((s) => `Song: ${s}`), ...usage.themes.map((s) => `Theme: ${s}`), ...usage.playlists.map((s) => `Playlist: ${s}`)].join('; ')}</dd>
      </dl>
      <div className="grid grid-cols-2 gap-2">
        {a.type !== 'image' && (
          <button className={`${btn} col-span-2 border-preview text-preview`} disabled={gone || !!a.probeError} onClick={() => {
            if (!useOperator.getState().audience.open) useOperator.getState().setNotice('The audience screen is closed, so nothing will be seen or heard in the room. Open it from the toolbar.')
            void m.playAsset(a)
          }}><Play size={14} /> Play on audience screen</button>
        )}
        <button className={btn} onClick={() => void m.replace(a.id)}>Replace file…</button>
        <button className={btn} onClick={() => void m.reprobe(a.id)}><RotateCcw size={14} /> Re-check</button>
        {a.deleted ? (
          <button className={`${btn} col-span-2`} onClick={() => void m.restoreAsset(a.id)}>Restore</button>
        ) : (
          <button className={`${btn} col-span-2 hover:border-live`} onClick={async () => {
            const n = usage?.total ?? 0
            if (await confirmAsk(n ? `“${a.name}” is used in ${n} place${n === 1 ? '' : 's'}. Move it to Deleted? Those places keep working until you remove the file for good.` : `Move “${a.name}” to Deleted?`)) void m.trashAsset(a.id)
          }}><Trash2 size={14} /> Delete</button>
        )}
      </div>
    </aside>
  )
}

/** Choose a file from the library (backgrounds, playlist items). */
export function MediaPickerDialog() {
  const picker = useMedia((s) => s.picker)
  const library = useMedia((s) => s.library)
  const close = useMedia((s) => s.closePicker)
  const [q, setQ] = useState('')
  if (!picker) return null
  const list = library.filter((a) => picker.types.includes(a.type) && a.name.toLowerCase().includes(q.trim().toLowerCase()))
  return (
    <Modal title={picker.title} width={640} onClose={close}>
      <div className="flex flex-col gap-3 text-xs text-muted">
        <input autoFocus type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" aria-label="Search media" className={field} />
        {list.length === 0 ? <p className="py-6 text-center">{library.length === 0 ? 'The media library is empty. Import files from the Media library view first.' : 'Nothing matches.'}</p> : (
          <ul className="grid max-h-[360px] grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-2 overflow-auto">
            {list.map((a) => (
              <li key={a.id}>
                <button className="block w-full rounded border border-line bg-panel text-left hover:border-preview" onClick={() => { picker.onPick(a); close() }}>
                  <MediaThumb asset={a} className="aspect-video w-full rounded-t" />
                  <span className="block truncate p-1.5 text-ink">{a.name}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex justify-end"><button className={btn} onClick={close}>Cancel</button></div>
      </div>
    </Modal>
  )
}

/** Play, pause, seek, stop and volume for the video or audio on the audience screen. Shown only while a file is loaded. */
export function MediaTransport() {
  const { playback: p, command } = useMedia()
  const [scrub, setScrub] = useState<number | null>(null)
  const asset = useMedia((s) => s.library.find((a) => a.id === p.asset?.id))
  const markers = asset?.markers ?? []
  const near = around(markers, scrub ?? p.positionMs)
  if (!p.asset) return null
  const commit = () => { if (scrub !== null) { void command({ type: 'seek', ms: scrub }); setScrub(null) } }
  const pos = scrub ?? p.positionMs
  const state = p.status === 'error' ? 'Cannot play' : p.status === 'loading' ? 'Loading…' : p.status === 'ended' ? 'Finished' : p.playing ? 'Playing' : 'Paused'
  return (
    <section aria-label="Media playback" className="flex flex-wrap items-center gap-3 border-t border-line bg-raised px-4 py-2 text-xs">
      <span className="min-w-0 max-w-[220px] truncate text-sm font-semibold" title={p.asset.title}>{p.asset.kind === 'video' ? 'Video' : 'Audio'}: {p.asset.title}</span>
      <button className={btn} onClick={() => void command({ type: p.playing ? 'pause' : 'play' })} aria-label={p.playing ? 'Pause' : 'Play'}>
        {p.playing ? <><Pause size={14} /> Pause</> : <><Play size={14} /> Play</>}
      </button>
      <button className={btn} title="Back to the start and play" onClick={() => { void command({ type: 'seek', ms: 0 }).then(() => command({ type: 'play' })) }}><RotateCcw size={14} /> Restart</button>
      <button className={btn} onClick={() => void command({ type: 'stop' })}><Square size={14} /> {p.asset.kind === 'video' ? 'Remove from screen' : 'Stop'}</button>
      <span className="w-10 text-right tabular-nums">{formatDuration(pos)}</span>
      <div className="relative min-w-[160px] flex-1">
        <input type="range" aria-label="Seek" className="w-full" min={0} max={Math.max(1, p.durationMs)} step={500} value={Math.min(pos, Math.max(1, p.durationMs))}
          disabled={p.durationMs === 0} onChange={(e) => setScrub(Number(e.target.value))} onPointerUp={commit} onKeyUp={commit} onBlur={commit} />
        {p.durationMs > 0 && markers.map((mk) => (
          <button key={mk.id} title={`${mk.name} · ${formatDuration(mk.ms)}`} aria-label={`Jump to ${mk.name}`} onClick={() => void command({ type: 'seek', ms: mk.ms })}
            className="absolute -top-1.5 h-3 w-3 -translate-x-1/2 rotate-45 rounded-[2px] border border-panel bg-warn shadow hover:scale-125" style={{ left: `${Math.min(100, (mk.ms / p.durationMs) * 100)}%` }} />
        ))}
      </div>
      <span className="w-10 tabular-nums">{formatDuration(p.durationMs)}</span>
      <button className={btn} aria-pressed={p.muted} aria-label={p.muted ? 'Unmute' : 'Mute'} onClick={() => void command({ type: 'mute', muted: !p.muted })}>{p.muted ? <VolumeX size={14} /> : <Volume2 size={14} />}</button>
      <input type="range" aria-label="Volume" className="w-24" min={0} max={1} step={0.05} value={p.volume} onChange={(e) => void command({ type: 'volume', value: Number(e.target.value) })} />
      <label className="flex items-center gap-1.5"><input type="checkbox" checked={p.loop} onChange={(e) => void command({ type: 'loop', loop: e.target.checked })} /> Loop</label>
      <span role="status" className={p.status === 'error' ? 'font-semibold text-warn' : 'text-muted'}>{state}{p.error ? ` — ${p.error}` : ''}</span>
      <div className="flex basis-full flex-wrap items-center gap-1.5" role="group" aria-label="Markers">
        <span className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-muted"><Flag size={12} aria-hidden /> Markers</span>
        <button className={btn} disabled={!near.previous} title="Back to the marker before (the start of the part playing now)" aria-label="Previous marker" onClick={() => near.previous && void command({ type: 'seek', ms: near.previous.ms })}><SkipBack size={13} /></button>
        <button className={btn} disabled={!near.next} title={near.next ? `Next marker: ${near.next.name}` : 'No marker after this point'} aria-label="Next marker" onClick={() => near.next && void command({ type: 'seek', ms: near.next.ms })}><SkipForward size={13} /></button>
        {markers.map((mk) => (
          <button key={mk.id} onClick={() => void command({ type: 'seek', ms: mk.ms })} title={`Jump to ${formatDuration(mk.ms)}`}
            className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 ${near.previous?.id === mk.id ? 'border-warn bg-warn/15 text-ink' : 'border-line text-muted hover:border-muted hover:text-ink'}`}>
            <span className="h-1.5 w-1.5 rotate-45 bg-warn" aria-hidden />{mk.name}<span className="tabular-nums opacity-70">{formatDuration(mk.ms)}</span>
          </button>
        ))}
        {asset && <button className={btn} title="Add a marker at this point (name it, for example Chorus or Testimony)" onClick={() => void addMarkerAt(asset.id, markers, pos)}><Plus size={13} aria-hidden /> Marker here</button>}
        {markers.length === 0 && <span className="text-muted">Add markers to jump straight to a part of this {p.asset.kind === 'video' ? 'video' : 'file'}.</span>}
      </div>
    </section>
  )
}

/** Adds a marker at a point of a file, asking for its name. */
async function addMarkerAt(assetId: number, markers: MediaMarker[], ms: number): Promise<void> {
  const name = await askName({ title: `Marker at ${formatDuration(ms)}`, label: 'Name', initial: `Marker ${markers.length + 1}`, suggestions: ['Intro', 'Verse', 'Chorus', 'Bridge', 'Testimony', 'Ending'], confirm: 'Add' })
  if (!name) return
  await saveMarkers(assetId, [...markers, { id: `m${Date.now().toString(36)}`, name: name.slice(0, 60), ms: Math.round(ms) }])
}
async function saveMarkers(assetId: number, list: MediaMarker[]): Promise<void> {
  try { await window.api.media.setMarkers(assetId, parseMarkers(list)); await useMedia.getState().load() } catch (e) { useOperator.getState().setNotice((e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')) }
}
const parseTime = (s: string): number | null => {
  const m = s.trim().match(/^(?:(\d+):)?(\d{1,2}):(\d{2})(?:\.(\d))?$|^(\d+)$/)
  if (!m) return null
  if (m[5]) return Number(m[5]) * 1000
  return ((Number(m[1] ?? 0) * 60 + Number(m[2])) * 60 + Number(m[3])) * 1000 + Number(m[4] ?? 0) * 100
}

/** A file's markers in its details: rename, move to another time, remove, play from one, or add one at a time you type. */
function MarkerList({ asset }: { asset: MediaAsset }) {
  const command = useMedia((s) => s.command)
  const playing = useMedia((s) => s.playback.asset?.id === asset.id)
  const markers = asset.markers ?? []
  const [at, setAt] = useState('')
  const put = (list: MediaMarker[]) => void saveMarkers(asset.id, list)
  const play = async (ms: number) => {
    if (!playing) await command({ type: 'load', asset: { id: asset.id, kind: asset.type === 'video' ? 'video' : 'audio', title: asset.name }, autoplay: true })
    setTimeout(() => void command({ type: 'seek', ms }), playing ? 0 : 400)
  }
  const add = () => { const ms = parseTime(at); if (ms === null || (asset.durationMs && ms > asset.durationMs)) return; void addMarkerAt(asset.id, markers, ms); setAt('') }
  return (
    <div className="flex flex-col gap-2 border-t border-line pt-3">
      <h3 className="flex items-center gap-1.5 text-xs font-semibold text-ink"><Flag size={13} aria-hidden /> Markers</h3>
      {markers.length === 0 && <p className="text-xs text-muted">Named points to jump to while it plays (Chorus, Testimony starts…). Add them here or with Marker here while it plays.</p>}
      <ul className="flex flex-col gap-1">
        {markers.map((mk) => (
          <li key={mk.id} className="flex items-center gap-1.5">
            <button className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-muted hover:bg-raised hover:text-ink" aria-label={`Play from ${mk.name}`} title="Play from here on the audience screen" onClick={() => void play(mk.ms)}><Play size={13} /></button>
            <input key={`${mk.id}:t:${mk.ms}`} defaultValue={formatDuration(mk.ms)} aria-label={`Time of ${mk.name}`} className={`${field} w-16 px-1.5 py-1 text-xs tabular-nums`}
              onBlur={(e) => { const ms = parseTime(e.target.value); if (ms !== null && ms !== mk.ms) put(markers.map((x) => (x.id === mk.id ? { ...x, ms } : x))) }} />
            <input key={`${mk.id}:n:${mk.name}`} defaultValue={mk.name} maxLength={60} aria-label="Marker name" className={`${field} min-w-0 flex-1 px-2 py-1 text-xs`}
              onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== mk.name) put(markers.map((x) => (x.id === mk.id ? { ...x, name: v } : x))) }} />
            <button className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-muted hover:bg-raised hover:text-live" aria-label={`Remove ${mk.name}`} onClick={() => put(markers.filter((x) => x.id !== mk.id))}><X size={13} /></button>
          </li>
        ))}
      </ul>
      <div className="flex items-center gap-1.5">
        <input value={at} onChange={(e) => setAt(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') add() }} placeholder="m:ss" aria-label="Time for a new marker" className={`${field} w-20 px-2 py-1 text-xs`} />
        <button className={btn} disabled={parseTime(at) === null} onClick={add}><Plus size={13} aria-hidden /> Add marker</button>
      </div>
    </div>
  )
}
