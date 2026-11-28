import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { ArrowDownToLine, AudioLines, Check, ChevronDown, ChevronRight, ChevronUp, FolderInput, GripVertical, ListMusic, ListPlus, Maximize2, Minus, Music2, Pause, Pencil, PictureInPicture2, Play, Plus, Repeat, Repeat1, RotateCcw, Search, Shuffle, SkipBack, SkipForward, Tag, Trash2, Volume2, VolumeX, X } from 'lucide-react'
import { addTracks, currentTrack, forgetTracks, genreNames, groupByGenre, isAudioPlaylist, moveTrack, removeTracks, setGenres, type AudioPlaylist } from '@shared/audioBin'
import { create } from 'zustand'
import { confirmAsk } from './confirm'
import type { MediaAsset } from '@shared/types'
import { formatDuration } from '@shared/media'
import { Transport } from './AudioViews'
import { useDuckActive } from './AudioPlayer'
import { DEFAULT_DUCKING } from '@shared/ducking'
import { fmtTime, uid } from './controlUi'
import { useControl } from './controlStore'
import { useMedia } from './mediaStore'
import { askName } from './prompt'
import { useOperator } from './store'

/**
 * Background music, from anywhere in the app: the Music button in the top bar shows what is playing, and opens a small player to pick
 * any audio file or audio playlist and play, pause, skip, fade out, loop and set the volume. It plays through this computer's sound
 * (the room's mixer), with the audio bin, independent of the slides: changing slides never stops it.
 */
export function AudioWidget({ compact = false }: { compact?: boolean }) {
  const audio = useControl((s) => s.audio)
  const req = useControl((s) => s.audioRequest)
  const { open, setOpen, tab, setTab, mini, setMini } = useMusicUi()
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    // A question asked from inside the player (a name, a genre) opens a dialog over everything: that is not "outside".
    const inModal = (t: EventTarget | null) => t instanceof Element && !!t.closest('[aria-modal="true"]')
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node) && !inModal(e.target)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('[aria-modal="true"]')) setOpen(false) }
    document.addEventListener('mousedown', away); window.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', away); window.removeEventListener('keydown', esc) }
  }, [open])
  const track = currentTrack(audio)
  const playing = audio.status === 'playing' || audio.status === 'fading'
  const chip = `flex h-8 ${compact ? 'px-2.5' : 'max-w-[200px] px-3'} items-center gap-1.5 whitespace-nowrap rounded-full border text-xs font-medium`
  return (
    <div ref={box} className="relative flex shrink-0 items-center">
      <button onClick={() => setOpen(!open)} aria-expanded={open} aria-label={track ? `Music: ${track.title}, ${playing ? 'playing' : audio.status}` : 'Background music'}
        title={track ? `Background music: ${track.title} (${playing ? 'playing' : audio.status})` : 'Background music: pick a song or playlist to play under the service'}
        className={`${chip} ${playing ? 'border-ok bg-ok/15 text-ok' : track ? 'border-warn/60 text-warn' : 'border-line text-muted hover:border-muted hover:text-ink'}`}>
        {playing ? <AudioLines size={14} aria-hidden className="shrink-0 animate-pulse" /> : <Music2 size={14} aria-hidden className="shrink-0" />}
        {!compact && <span className="truncate">{track ? track.title : 'Music'}</span>}
      </button>
      {track && (
        <button aria-label={playing ? 'Pause the music' : 'Play the music'} title={playing ? 'Pause' : 'Play'} onClick={() => void req({ type: playing ? 'pause' : 'resume' })}
          className="ml-1 grid h-8 w-8 place-items-center rounded-full border border-line text-ink hover:border-muted">{playing ? <Pause size={13} /> : <Play size={13} />}</button>
      )}
      {open && (
        <div role="dialog" aria-label="Background music" className="pop-in absolute right-0 top-full z-50 mt-2 flex max-h-[calc(100vh-80px)] w-[480px] max-w-[calc(100vw-24px)] flex-col gap-3 rounded-xl border border-line bg-panel p-3 shadow-pop">
          <div className="-mb-1 flex items-center justify-between text-xs text-muted">
            <span className="font-semibold uppercase tracking-wider">Background music</span>
            <button className="flex items-center gap-1 rounded-md border border-line px-2 py-1 text-ink hover:border-muted" aria-pressed={mini}
              title="A small player you can drag anywhere, always in view" onClick={() => { setMini(!mini); if (!mini) setOpen(false) }}><PictureInPicture2 size={13} aria-hidden /> {mini ? 'Hide mini player' : 'Mini player'}</button>
          </div>
          <Transport />
          <DuckingRow />
          <div role="tablist" className="flex gap-1 rounded-lg border border-line bg-raised p-1">
            {([['files', 'Audio files', Music2], ['playlists', 'Playlists', ListMusic]] as const).map(([id, label, Icon]) => (
              <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold ${tab === id ? 'bg-preview text-onaccent' : 'text-muted hover:text-ink'}`}><Icon size={13} aria-hidden /> {label}</button>
            ))}
          </div>
          {tab === 'files' ? <AudioFiles playingId={track?.id ?? null} playing={playing} /> : <AudioPlaylists />}
          <p className="text-[11px] text-muted">Plays through this computer’s sound output, under everything else. Changing slides never stops it; Black screen does not either.</p>
        </div>
      )}
    </div>
  )
}

const NO_GENRE = 'No genre'

/**
 * The audio files, grouped by genre. Click plays a file; Ctrl+Click picks several, Shift+Click a run of them, Ctrl+A all that are
 * shown. Picked files can be added to an audio playlist (a new one or an existing one) or given a genre. The pencil renames a file.
 */
function AudioFiles({ playingId, playing }: { playingId: number | null; playing: boolean }) {
  const req = useControl((s) => s.audioRequest)
  const library = useMedia((s) => s.library)
  const importDialog = useMedia((s) => s.importDialog)
  const updateAsset = useMedia((s) => s.update)
  const { audioPlaylists: playlists, audioGenres: genres } = useOperator((s) => s.settings)
  const save = useOperator((s) => s.saveSetting)
  const showInfo = useOperator((s) => s.showInfo)
  const [q, setQ] = useState('')
  const [genre, setGenre] = useState<string | null>(null) // null = every genre; '' = files without one
  const [folded, setFolded] = useState<Set<string>>(new Set())
  const [sel, setSel] = useState<number[]>([])
  const [anchor, setAnchor] = useState<number | null>(null)
  const [renaming, setRenaming] = useState<number | null>(null)
  const [menu, setMenu] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const names = useMemo(() => genreNames(genres), [genres])
  const files = useMemo(() => library.filter((a) => a.type === 'audio' && !a.deleted &&
    (!q.trim() || a.name.toLowerCase().includes(q.trim().toLowerCase()) || (genres[String(a.id)] ?? '').toLowerCase().includes(q.trim().toLowerCase())) &&
    (genre === null || (genres[String(a.id)] ?? '') === genre)), [library, q, genre, genres])
  const groups = useMemo(() => groupByGenre(files, genres), [files, genres])
  // The order on screen (folded groups hidden), for Shift+Click runs and Ctrl+A.
  const shown = useMemo(() => groups.flatMap((g) => (folded.has(g.genre) ? [] : g.items)), [groups, folded])
  const grouped = names.length > 0
  useEffect(() => { setSel((s) => s.filter((id) => files.some((f) => f.id === id))) }, [files])

  const click = (e: ReactMouseEvent, a: MediaAsset) => {
    if (e.shiftKey && anchor !== null) {
      const i = shown.findIndex((f) => f.id === anchor), j = shown.findIndex((f) => f.id === a.id)
      if (i >= 0 && j >= 0) {
        const run = shown.slice(Math.min(i, j), Math.max(i, j) + 1).map((f) => f.id)
        setSel((s) => (e.ctrlKey || e.metaKey ? [...new Set([...s, ...run])] : run))
        return
      }
    }
    if (e.ctrlKey || e.metaKey) { setSel((s) => (s.includes(a.id) ? s.filter((x) => x !== a.id) : [...s, a.id])); setAnchor(a.id); return }
    setSel([]); setAnchor(a.id)
    void req({ type: 'playTrack', assetId: a.id })
  }
  const keys = (e: ReactKeyboardEvent) => {
    if ((e.target as HTMLElement).tagName === 'INPUT') return
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); e.stopPropagation(); setSel(shown.map((f) => f.id)) }
    else if (e.key === 'Escape' && sel.length) { e.stopPropagation(); setSel([]) }
    else if (e.key === 'F2' && sel.length === 1) { e.preventDefault(); setRenaming(sel[0]) }
    else if (e.key === 'Delete' && sel.length) { e.preventDefault(); void remove(sel) }
  }
  const addTo = async (p: AudioPlaylist | null) => {
    setMenu(false)
    let target = p
    if (!target) {
      const name = await askName({ title: 'New audio playlist', label: 'Playlist name', initial: genre || `Playlist ${playlists.length + 1}`, confirm: 'Create' })
      if (!name) return
      target = { id: uid('audio'), name: name.slice(0, 80), trackIds: [], loop: 'all', shuffle: false, fadeOutSec: 4 }
      if (!isAudioPlaylist(target)) return
    }
    const { playlist, added } = addTracks(target, sel)
    await save('audioPlaylists', p ? playlists.map((x) => (x.id === p.id ? playlist : x)) : [...playlists, playlist])
    showInfo(added === 0 ? `Already in “${playlist.name}”` : `Added ${added} track${added === 1 ? '' : 's'} to “${playlist.name}”`)
    setSel([])
  }
  const giveGenre = async () => {
    const now = new Set(sel.map((id) => genres[String(id)] ?? ''))
    const g = await askName({ title: sel.length === 1 ? 'Genre' : `Genre for ${sel.length} tracks`, label: 'Genre (leave empty to remove it)', initial: now.size === 1 ? [...now][0] : '', suggestions: names, confirm: 'Set genre', allowEmpty: true })
    if (g === null) return
    await save('audioGenres', setGenres(genres, sel, g))
    showInfo(g ? `Genre set to “${g}”` : 'Genre removed')
  }
  const trashAsset = useMedia((s) => s.trashAsset)
  // Moves files to the media library's Deleted list (they can be restored there) and takes them out of every audio playlist.
  const remove = async (ids: number[]) => {
    if (!ids.length) return
    const one = library.find((a) => a.id === ids[0])
    const inLists = playlists.filter((p) => p.trackIds.some((id) => ids.includes(id))).length
    if (!(await confirmAsk(`Delete ${ids.length === 1 ? `“${one?.name ?? 'this file'}”` : `${ids.length} audio files`}? ${ids.length === 1 ? 'It moves' : 'They move'} to Media library → Deleted, where ${ids.length === 1 ? 'it' : 'they'} can be restored.${inLists ? ` ${ids.length === 1 ? 'It is' : 'They are'} also taken out of ${inLists} audio playlist${inLists === 1 ? '' : 's'}.` : ''}`, { danger: true, ok: 'Delete', title: 'Delete audio files' }))) return
    if (playingId !== null && ids.includes(playingId)) await req({ type: 'stop' })
    for (const id of ids) await trashAsset(id)
    if (inLists) await save('audioPlaylists', forgetTracks(playlists, ids))
    setSel([])
    showInfo(ids.length === 1 ? `“${one?.name ?? 'File'}” moved to Deleted` : `${ids.length} files moved to Deleted`)
  }
  const rename = async (a: MediaAsset, name: string) => {
    setRenaming(null)
    const n = name.trim()
    if (n && n !== a.name) await updateAsset(a.id, { name: n.slice(0, 200) })
  }
  const row = (a: MediaAsset) => {
    const now = playingId === a.id
    const on = sel.includes(a.id)
    if (renaming === a.id) {
      return (
        <li key={a.id}>
          <form className="flex items-center gap-1.5 px-1 py-1" onSubmit={(e) => { e.preventDefault(); void rename(a, new FormData(e.currentTarget).get('name') as string) }}>
            <input name="name" autoFocus defaultValue={a.name} aria-label={`New name for ${a.name}`} maxLength={200} onFocus={(e) => e.target.select()}
              onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setRenaming(null) } }}
              className="min-w-0 flex-1 rounded-md border border-preview bg-base px-2 py-1.5 text-sm text-ink" />
            <button type="submit" aria-label="Save the name" title="Save (Enter)" className="grid h-8 w-8 place-items-center rounded-md bg-preview text-onaccent"><Check size={14} /></button>
            <button type="button" aria-label="Cancel" title="Cancel (Esc)" onClick={() => setRenaming(null)} className="grid h-8 w-8 place-items-center rounded-md border border-line text-muted hover:text-ink"><X size={14} /></button>
          </form>
        </li>
      )
    }
    return (
      <li key={a.id} className="group relative">
        <button onClick={(e) => click(e, a)} onDoubleClick={() => setRenaming(a.id)} aria-current={now} aria-selected={on} role="option"
          title="Click to play · Ctrl+Click to pick several · Shift+Click to pick a run · double-click to rename"
          className={`flex w-full items-center gap-2.5 rounded-lg py-2 pl-2.5 pr-16 text-left text-sm ${on ? 'bg-preview/20 text-ink ring-1 ring-inset ring-preview/60' : now ? 'bg-ok/15 text-ok' : 'text-ink hover:bg-raised'}`}>
          {on ? <Check size={14} aria-hidden className="shrink-0 text-preview" /> : now && playing ? <AudioLines size={15} aria-hidden className="shrink-0 animate-pulse" /> : <Play size={14} aria-hidden className="shrink-0 text-muted group-hover:text-ink" />}
          <span className="min-w-0 flex-1 truncate">{a.name}</span>
          {a.durationMs ? <span className="shrink-0 text-xs tabular-nums text-muted">{formatDuration(a.durationMs)}</span> : null}
        </button>
        <span className="absolute right-1.5 top-1/2 flex -translate-y-1/2 gap-0.5 opacity-0 focus-within:opacity-100 group-hover:opacity-100">
          <button aria-label={`Rename ${a.name}`} title="Rename (F2)" onClick={() => setRenaming(a.id)} className="grid h-7 w-7 place-items-center rounded-md text-muted hover:bg-base hover:text-ink"><Pencil size={13} /></button>
          <button aria-label={`Delete ${a.name}`} title="Delete (moves it to Media library → Deleted)" onClick={() => void remove([a.id])} className="grid h-7 w-7 place-items-center rounded-md text-muted hover:bg-base hover:text-live"><Trash2 size={13} /></button>
        </span>
      </li>
    )
  }
  return (
    <div className="flex min-h-0 flex-col gap-2" onKeyDown={keys}>
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1"><Search size={14} aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
          <input type="search" aria-label="Find a song" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find an audio file or genre" className="w-full rounded-lg border border-line bg-base py-1.5 pl-8 pr-2 text-sm text-ink" /></div>
        {grouped && (
          <select aria-label="Genre" value={genre ?? '*'} onChange={(e) => setGenre(e.target.value === '*' ? null : e.target.value === '-' ? '' : e.target.value)} className="w-[120px] rounded-lg border border-line bg-base px-2 text-xs text-ink">
            <option value="*">All genres</option>
            {names.map((g) => <option key={g} value={g}>{g}</option>)}
            <option value="-">{NO_GENRE}</option>
          </select>
        )}
        <button onClick={() => void importDialog()} title="Add MP3, WAV, OGG, M4A or FLAC files to the media library" className="flex shrink-0 items-center gap-1.5 rounded-lg border border-line px-2.5 text-xs text-ink hover:border-muted"><FolderInput size={14} aria-hidden /> Add files…</button>
      </div>
      {sel.length > 0 && (
        <div className="relative flex items-center gap-1.5 rounded-lg border border-preview/50 bg-preview/10 px-2 py-1.5 text-xs" role="toolbar" aria-label="Picked tracks">
          <span className="font-semibold text-ink">{sel.length} picked</span>
          <span className="ml-auto" />
          <button aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)} className="flex items-center gap-1 rounded-md bg-preview px-2 py-1 font-semibold text-onaccent"><ListPlus size={13} aria-hidden /> Add to playlist <ChevronDown size={12} aria-hidden /></button>
          <button onClick={() => void giveGenre()} className="flex items-center gap-1 rounded-md border border-line bg-panel px-2 py-1 text-ink hover:border-muted"><Tag size={13} aria-hidden /> Genre…</button>
          {sel.length === 1 && <button onClick={() => setRenaming(sel[0])} className="flex items-center gap-1 rounded-md border border-line bg-panel px-2 py-1 text-ink hover:border-muted"><Pencil size={13} aria-hidden /> Rename</button>}
          <button onClick={() => void remove(sel)} title="Delete (Del)" className="flex items-center gap-1 rounded-md border border-line bg-panel px-2 py-1 text-ink hover:border-live hover:text-live"><Trash2 size={13} aria-hidden /> Delete</button>
          <button aria-label="Clear the selection" title="Clear the selection (Esc)" onClick={() => setSel([])} className="grid h-6 w-6 place-items-center rounded-md text-muted hover:text-ink"><X size={13} /></button>
          {menu && (
            <div role="menu" className="pop-in absolute right-2 top-full z-10 mt-1 max-h-60 w-56 overflow-auto rounded-xl border border-line bg-panel p-1 shadow-pop">
              <button role="menuitem" onClick={() => void addTo(null)} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-ink hover:bg-raised"><ListPlus size={14} aria-hidden className="text-preview" /> New playlist…</button>
              {playlists.length > 0 && <div className="my-1 h-px bg-line" />}
              {playlists.map((p) => (
                <button key={p.id} role="menuitem" onClick={() => void addTo(p)} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-ink hover:bg-raised">
                  <ListMusic size={14} aria-hidden className="shrink-0 text-muted" /><span className="min-w-0 flex-1 truncate">{p.name}</span><span className="text-xs text-muted">{p.trackIds.length}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <div ref={list} tabIndex={0} role="listbox" aria-multiselectable aria-label="Audio files" className="max-h-72 min-h-0 overflow-y-auto overflow-x-hidden rounded-lg outline-none focus-visible:ring-1 focus-visible:ring-preview">
        {groups.map((g) => (
          <div key={g.genre || '-'} role="group" aria-label={g.genre || NO_GENRE}>
            {grouped && (
              <button onClick={() => setFolded((f) => { const n = new Set(f); if (n.has(g.genre)) n.delete(g.genre); else n.add(g.genre); return n })} aria-expanded={!folded.has(g.genre)}
                className="sticky top-0 z-[1] flex w-full items-center gap-1.5 bg-panel px-1.5 py-1.5 text-left text-[11px] font-bold uppercase tracking-wider text-muted hover:text-ink">
                {folded.has(g.genre) ? <ChevronRight size={13} aria-hidden /> : <ChevronDown size={13} aria-hidden />}
                <span className="min-w-0 flex-1 truncate">{g.genre || NO_GENRE}</span>
                <span className="rounded-full bg-raised px-1.5 text-[10px] tabular-nums">{g.items.length}</span>
              </button>
            )}
            {!folded.has(g.genre) && <ul>{g.items.map(row)}</ul>}
          </div>
        ))}
        {files.length === 0 && <p className="px-2.5 py-4 text-center text-xs text-muted">{q || genre !== null ? 'No audio file matches.' : 'No audio files yet. Add MP3s with Add files…'}</p>}
      </div>
      <p className="text-[11px] text-muted">Ctrl+Click or Shift+Click to pick several, Ctrl+A for all shown · double-click or F2 to rename · Del deletes</p>
    </div>
  )
}

const readLocal = (k: string): string | null => { try { return window.localStorage.getItem(k) } catch { return null } }
const writeLocal = (k: string, v: string): void => { try { window.localStorage.setItem(k, v) } catch { /* private window or blocked storage: the setting just isn't remembered */ } }

/** Whether the music popover and the mini player are open, shared so the mini player can open the full player. */
interface MusicUi { open: boolean; tab: 'files' | 'playlists'; mini: boolean; setOpen: (v: boolean) => void; setTab: (t: 'files' | 'playlists') => void; setMini: (v: boolean) => void }
export const useMusicUi = create<MusicUi>((set) => ({
  open: false,
  tab: 'files',
  mini: readLocal('shepherd.musicMini') === '1',
  setOpen: (open) => set({ open }),
  setTab: (tab) => set({ tab }),
  setMini: (mini) => { writeLocal('shepherd.musicMini', mini ? '1' : '0'); set({ mini }) }
}))

/** The Playlists tab: play, rename, delete and open each audio playlist to play from, reorder or take out a track. */
function AudioPlaylists() {
  const playlists = useOperator((s) => s.settings.audioPlaylists)
  const save = useOperator((s) => s.saveSetting)
  const showInfo = useOperator((s) => s.showInfo)
  const library = useMedia((s) => s.library)
  const audio = useControl((s) => s.audio)
  const req = useControl((s) => s.audioRequest)
  const [openId, setOpenId] = useState<string | null>(null)
  const nameOf = (id: number) => library.find((a) => a.id === id)
  const put = (p: AudioPlaylist) => save('audioPlaylists', playlists.map((x) => (x.id === p.id ? p : x)))
  const create = async () => {
    const name = await askName({ title: 'New audio playlist', label: 'Playlist name', initial: `Playlist ${playlists.length + 1}`, confirm: 'Create' })
    if (!name) return
    const p: AudioPlaylist = { id: uid('audio'), name, trackIds: [], loop: 'all', shuffle: false, fadeOutSec: 4 }
    if (!isAudioPlaylist(p)) return
    await save('audioPlaylists', [...playlists, p])
    setOpenId(p.id)
    showInfo(`Created “${name}”. Add tracks from Audio files.`)
  }
  const rename = async (p: AudioPlaylist) => {
    const name = await askName({ title: 'Rename playlist', label: 'Playlist name', initial: p.name, confirm: 'Rename' })
    if (!name || name === p.name) return
    await put({ ...p, name })
    showInfo(`Renamed to “${name}”`)
  }
  const remove = async (p: AudioPlaylist) => {
    if (!(await confirmAsk(`Delete the playlist “${p.name}”? Its ${p.trackIds.length} track${p.trackIds.length === 1 ? '' : 's'} stay in Audio files; only the list goes.`, { danger: true, ok: 'Delete', title: 'Delete playlist' }))) return
    if (audio.playlistId === p.id) await req({ type: 'stop' })
    await save('audioPlaylists', playlists.filter((x) => x.id !== p.id))
    showInfo(`Deleted “${p.name}”`)
  }
  const takeOut = async (p: AudioPlaylist, id: number) => {
    await put(removeTracks(p, [id]))
    showInfo(`Took “${nameOf(id)?.name ?? 'track'}” out of “${p.name}”`)
  }
  const icon = 'grid h-7 w-7 shrink-0 place-items-center rounded-md text-muted hover:bg-base hover:text-ink disabled:opacity-30 disabled:hover:bg-transparent'
  return (
    <div className="flex min-h-0 flex-col gap-2">
      <ul aria-label="Audio playlists" className="min-h-0 overflow-auto">
        {playlists.map((p) => {
          const now = audio.playlistId === p.id
          const expanded = openId === p.id
          return (
            <li key={p.id} className="group/pl">
              <div className={`flex items-center gap-1 rounded-lg pr-1 ${now ? 'bg-ok/15 text-ok' : 'text-ink hover:bg-raised'}`}>
                <button aria-label={expanded ? `Hide the tracks of ${p.name}` : `Show the tracks of ${p.name}`} aria-expanded={expanded} onClick={() => setOpenId(expanded ? null : p.id)} className={icon}>
                  {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                </button>
                <button onClick={() => void req({ type: 'playPlaylist', playlistId: p.id })} onDoubleClick={() => void rename(p)} title="Play this playlist (double-click to rename)" disabled={p.trackIds.length === 0}
                  className="flex min-w-0 flex-1 items-center gap-2.5 py-2 text-left text-sm disabled:cursor-default">
                  <ListMusic size={15} aria-hidden className="shrink-0" />
                  <span className="min-w-0 flex-1 truncate">{p.name}</span>
                  <span className="shrink-0 text-xs text-muted">{p.trackIds.length} track{p.trackIds.length === 1 ? '' : 's'}</span>
                  {now && <SkipForward size={14} aria-hidden className="shrink-0" />}
                </button>
                <span className="flex opacity-0 focus-within:opacity-100 group-hover/pl:opacity-100">
                  <button aria-label={`Rename ${p.name}`} title="Rename" onClick={() => void rename(p)} className={icon}><Pencil size={13} /></button>
                  <button aria-label={`Delete ${p.name}`} title="Delete this playlist (the files stay)" onClick={() => void remove(p)} className={`${icon} hover:text-live`}><Trash2 size={13} /></button>
                </span>
              </div>
              {expanded && (
                <ol aria-label={`Tracks in ${p.name}`} className="mb-1 ml-8 border-l border-line pl-2">
                  {p.trackIds.map((id, i) => {
                    const a = nameOf(id)
                    const on = now && currentTrack(audio)?.id === id
                    return (
                      <li key={`${id}-${i}`} className="group/tr flex items-center gap-1 rounded-md text-xs hover:bg-raised">
                        <button onClick={() => void req({ type: 'playPlaylist', playlistId: p.id, startIndex: i })} title="Play the playlist from this track" disabled={!a}
                          className={`flex min-w-0 flex-1 items-center gap-2 px-1.5 py-1.5 text-left ${on ? 'font-semibold text-ok' : a ? 'text-ink' : 'italic text-muted'}`}>
                          <span className="w-5 shrink-0 text-right tabular-nums text-muted">{on ? <Play size={11} className="ml-auto" aria-label="Playing" /> : i + 1}</span>
                          <span className="min-w-0 flex-1 truncate">{a ? a.name : 'Missing file'}</span>
                          {a?.durationMs ? <span className="shrink-0 tabular-nums text-muted">{formatDuration(a.durationMs)}</span> : null}
                        </button>
                        <span className="flex opacity-0 focus-within:opacity-100 group-hover/tr:opacity-100">
                          <button aria-label={`Move ${a?.name ?? 'track'} up`} disabled={i === 0} onClick={() => void put(moveTrack(p, i, -1))} className={icon}><ChevronUp size={13} /></button>
                          <button aria-label={`Move ${a?.name ?? 'track'} down`} disabled={i === p.trackIds.length - 1} onClick={() => void put(moveTrack(p, i, 1))} className={icon}><ChevronDown size={13} /></button>
                          <button aria-label={`Take ${a?.name ?? 'track'} out of ${p.name}`} title="Take out of this playlist (the file stays in Audio files)" onClick={() => void takeOut(p, id)} className={`${icon} hover:text-live`}><Minus size={13} /></button>
                        </span>
                      </li>
                    )
                  })}
                  {p.trackIds.length === 0 && <li className="px-1.5 py-2 text-xs text-muted">Empty. In Audio files, pick tracks and choose Add to playlist.</li>}
                </ol>
              )}
            </li>
          )
        })}
        {playlists.length === 0 && <li className="px-2.5 py-4 text-center text-xs text-muted">No audio playlists yet. Create one here, or in Audio files select tracks (Ctrl+Click, Shift+Click or Ctrl+A) and choose Add to playlist.</li>}
      </ul>
      <button onClick={() => void create()} className="flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-line py-2 text-xs text-muted hover:border-muted hover:text-ink"><Plus size={13} aria-hidden /> New playlist</button>
    </div>
  )
}

/**
 * The music dock: a small bar that floats over the app and can be dragged anywhere by its grip, so the music is always in reach.
 * Folded, it is one row (add, play/pause, sound, unfold). Unfolded, it shows the song and time, previous / next, repeat, shuffle,
 * restart, clear, a seek bar and the volume, and the queue: click a track to play it, drag it to reorder, × to take it out.
 * + opens a quick picker to queue audio files or play a playlist. Where it sits and whether it is unfolded are remembered.
 */
export function MusicMiniPlayer() {
  const { mini, setMini, setOpen, setTab } = useMusicUi()
  const audio = useControl((s) => s.audio)
  const req = useControl((s) => s.audioRequest)
  const card = useRef<HTMLDivElement>(null)
  const [big, setBig] = useState(() => readLocal('shepherd.musicMiniOpen') !== '0')
  const [adding, setAdding] = useState(false)
  const [seekDrag, setSeekDrag] = useState<number | null>(null)
  const [dragFrom, setDragFrom] = useState<number | null>(null)
  const [dropAt, setDropAt] = useState<number | null>(null)
  const [pos, setPos] = useState<{ x: number; y: number }>(() => {
    try { const p = JSON.parse(readLocal('shepherd.musicMiniPos') ?? 'null') as { x: number; y: number } | null; if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) return p } catch { /* use the default */ }
    return { x: window.innerWidth - 500, y: window.innerHeight - 330 }
  })
  const clamp = (x: number, y: number) => {
    const w = card.current?.offsetWidth ?? 300, h = card.current?.offsetHeight ?? 60
    return { x: Math.round(Math.min(Math.max(8, x), window.innerWidth - w - 8)), y: Math.round(Math.min(Math.max(8, y), window.innerHeight - h - 8)) }
  }
  // Stay on screen when the window gets smaller or the dock unfolds.
  useEffect(() => {
    if (!mini) return
    const fit = () => setPos((p) => clamp(p.x, p.y))
    const t = window.setTimeout(fit, 0)
    window.addEventListener('resize', fit)
    return () => { window.clearTimeout(t); window.removeEventListener('resize', fit) }
  }, [mini, big, adding, audio.queue.length])
  if (!mini) return null

  const fold = (v: boolean) => { setBig(v); writeLocal('shepherd.musicMiniOpen', v ? '1' : '0'); if (!v) setAdding(false) }
  const startDrag = (e: ReactPointerEvent) => {
    if ((e.target as Element).closest('button, input')) return
    const dx = e.clientX - pos.x, dy = e.clientY - pos.y
    const el = e.currentTarget as HTMLElement
    el.setPointerCapture(e.pointerId)
    const move = (m: PointerEvent) => setPos(clamp(m.clientX - dx, m.clientY - dy))
    const up = (u: PointerEvent) => {
      el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up)
      writeLocal('shepherd.musicMiniPos', JSON.stringify(clamp(u.clientX - dx, u.clientY - dy)))
    }
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up)
  }
  const nudge = (e: ReactKeyboardEvent) => {
    const step = e.shiftKey ? 40 : 10
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key]
    if (!d) return
    e.preventDefault()
    const p = clamp(pos.x + d[0], pos.y + d[1]); setPos(p); writeLocal('shepherd.musicMiniPos', JSON.stringify(p))
  }
  const track = currentTrack(audio)
  const playing = audio.status === 'playing' || audio.status === 'fading'
  const idle = audio.queue.length === 0
  const vol = Math.round(audio.volume * 100)
  const setVol = (v: number) => { const c = Math.max(0, Math.min(100, v)); if (audio.muted && c > 0) void req({ type: 'mute', muted: false }); void req({ type: 'volume', value: c / 100 }) }
  const togglePlay = () => (idle ? (fold(true), setAdding(true)) : void req({ type: playing ? 'pause' : 'resume' }))
  const nextLoop = { off: 'all', all: 'one', one: 'off' } as const
  const clear = async () => {
    if (await confirmAsk(`Clear the music queue (${audio.queue.length} track${audio.queue.length === 1 ? '' : 's'})? The music stops; your files and playlists are not changed.`, { ok: 'Clear', title: 'Clear the queue' })) void req({ type: 'clear' })
  }
  const sq = 'grid h-8 w-8 shrink-0 place-items-center rounded-lg text-ink/85 transition-colors hover:bg-raised hover:text-ink disabled:opacity-30 disabled:hover:bg-transparent'
  const on = 'bg-preview/15 !text-preview'
  const accentBtn = 'grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-preview text-onaccent shadow-sm transition hover:brightness-110 active:scale-95'
  const soundBtn = (
    <button className={audio.muted ? `${sq} border border-line text-muted` : accentBtn} aria-label={audio.muted ? 'Turn the sound on' : 'Mute'} aria-pressed={audio.muted}
      title={`${audio.muted ? 'Sound off' : `Volume ${vol}%`}. Click to ${audio.muted ? 'turn it on' : 'mute'}; scroll to change the volume.`}
      onClick={() => void req({ type: 'mute', muted: !audio.muted })} onWheel={(e) => setVol(vol + (e.deltaY < 0 ? 5 : -5))}>
      {audio.muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
    </button>
  )
  const grip = (
    <span onPointerDown={startDrag} onKeyDown={nudge} tabIndex={0} role="button" aria-label="Move the music dock (drag, or use the arrow keys)" title="Drag to move"
      className="grid h-8 w-4 shrink-0 cursor-grab touch-none place-items-center rounded text-muted hover:text-ink active:cursor-grabbing"><GripVertical size={15} aria-hidden /></span>
  )
  const lead = (
    <>
      {grip}
      <button className={`${sq} ${adding ? on : ''}`} aria-label="Add music" aria-expanded={adding} title="Queue audio files or play a playlist" onClick={() => { if (!big) fold(true); setAdding(!adding || !big) }}><Plus size={16} /></button>
      <button className={accentBtn} aria-label={playing ? 'Pause' : 'Play'} title={idle ? 'Pick music to play' : playing ? 'Pause' : 'Play'} onClick={togglePlay}>{playing ? <Pause size={15} /> : <Play size={15} className="ml-0.5" />}</button>
      {soundBtn}
    </>
  )
  const shell = 'pop-in fixed z-[45] select-none rounded-2xl border border-line bg-panel/95 shadow-pop backdrop-blur'

  if (!big) {
    return (
      <div ref={card} role="region" aria-label="Music dock" style={{ left: pos.x, top: pos.y }} onPointerDown={(e) => { if (e.target === e.currentTarget) startDrag(e) }}
        className={`${shell} flex items-center gap-1.5 p-1.5`}>
        {lead}
        {track && playing && <span className="eq-bars flex h-3.5 items-end gap-[2px] px-1 text-preview" aria-hidden><i className="h-full" /><i className="h-full" /><i className="h-full" /></span>}
        <button className={sq} aria-label="Unfold the music dock" title="Show the song, the controls and the queue" onClick={() => fold(true)}><ChevronUp size={16} /></button>
      </div>
    )
  }

  const pct = audio.durationMs ? Math.min(100, ((seekDrag ?? audio.positionMs) / audio.durationMs) * 100) : 0
  const seekDone = () => { if (seekDrag !== null) { void req({ type: 'seek', ms: seekDrag }); setSeekDrag(null) } }
  return (
    <div ref={card} role="region" aria-label="Music dock" style={{ left: pos.x, top: pos.y }} className={`${shell} flex w-[600px] max-w-[calc(100vw-16px)] flex-col overflow-hidden`}>
      <div className="flex items-center gap-1.5 p-2" onPointerDown={(e) => { if (!(e.target as Element).closest('button, input, [role="button"]')) startDrag(e) }}>
        {lead}
        <div className="mx-1 min-w-[150px] flex-1 cursor-grab">
          <div className="truncate text-sm font-semibold text-ink">{track ? track.title : 'Nothing playing'}</div>
          <div className="truncate text-[11px] tabular-nums text-muted">
            {track ? `${audio.index + 1} / ${audio.queue.length} · ${fmtTime(seekDrag ?? audio.positionMs)} / ${fmtTime(audio.durationMs)}${audio.playlistName ? ` · ${audio.playlistName}` : ''}` : 'Press + to queue music'}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-0.5 [&>button]:h-7 [&>button]:w-7">
          <button className={sq} aria-label="Previous track" title="Previous (a press after 3 seconds starts the song again)" disabled={idle} onClick={() => void req({ type: 'previous' })}><SkipBack size={15} /></button>
          <button className={sq} aria-label="Next track" disabled={idle} onClick={() => void req({ type: 'next' })}><SkipForward size={15} /></button>
          <button className={`${sq} ${audio.loop !== 'off' ? on : ''}`} aria-label={`Repeat: ${audio.loop === 'off' ? 'off' : audio.loop === 'all' ? 'the whole queue' : 'this song'}`}
            title={`Repeat ${audio.loop === 'off' ? 'off' : audio.loop === 'all' ? 'all' : 'one'} (click to change)`} onClick={() => void req({ type: 'setLoop', loop: nextLoop[audio.loop] })}>
            {audio.loop === 'one' ? <Repeat1 size={15} /> : <Repeat size={15} />}
          </button>
          <button className={`${sq} ${audio.shuffle ? on : ''}`} aria-label="Shuffle" aria-pressed={audio.shuffle} title={audio.shuffle ? 'Shuffle on' : 'Shuffle off'} onClick={() => void req({ type: 'setShuffle', shuffle: !audio.shuffle })}><Shuffle size={15} /></button>
          <button className={sq} aria-label="Start this song again" title="Start this song again" disabled={idle} onClick={() => void req({ type: 'seek', ms: 0 })}><RotateCcw size={15} /></button>
          <button className={`${sq} hover:!text-live`} aria-label="Clear the queue" title="Clear the queue" disabled={idle} onClick={() => void clear()}><Trash2 size={15} /></button>
          <button className={sq} aria-label="Fold the music dock" title="Fold to a small bar" onClick={() => fold(false)}><ChevronDown size={16} /></button>
        </div>
      </div>
      <div className="flex items-center gap-2.5 px-3 pb-2.5">
        <span className="w-9 text-right text-[11px] tabular-nums text-muted">{fmtTime(seekDrag ?? audio.positionMs)}</span>
        <input type="range" aria-label="Position" className="music-range min-w-0 flex-1" min={0} max={Math.max(1, audio.durationMs)} step={500} disabled={idle || audio.durationMs === 0}
          style={{ ['--fill' as string]: `${pct}%` }} value={Math.min(seekDrag ?? audio.positionMs, Math.max(1, audio.durationMs))}
          onChange={(e) => setSeekDrag(Number(e.target.value))} onPointerUp={seekDone} onKeyUp={seekDone} />
        <span className="w-9 text-[11px] tabular-nums text-muted">{fmtTime(audio.durationMs)}</span>
        <input type="range" aria-label="Volume" className="music-range w-24" min={0} max={100} value={audio.muted ? 0 : vol} style={{ ['--fill' as string]: `${audio.muted ? 0 : vol}%` }}
          onChange={(e) => setVol(Number(e.target.value))} title={`Volume ${audio.muted ? 0 : vol}%`} />
      </div>
      {adding && <QuickAdd onDone={() => setAdding(false)} onFull={() => { setTab('files'); setOpen(true) }} />}
      {!adding && audio.queue.length > 0 && (
        <ol aria-label="Music queue" className="max-h-56 overflow-y-auto border-t border-line p-1.5">
          {audio.queue.map((t, i) => {
            const cur = i === audio.index
            return (
              <li key={`${t.id}-${i}`} draggable onDragStart={(e) => { setDragFrom(i); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i)) }}
                onDragOver={(e) => { if (dragFrom !== null) { e.preventDefault(); setDropAt(i) } }} onDragEnd={() => { setDragFrom(null); setDropAt(null) }}
                onDrop={(e) => { e.preventDefault(); if (dragFrom !== null && dragFrom !== i) void req({ type: 'moveTo', from: dragFrom, to: i }); setDragFrom(null); setDropAt(null) }}
                className={`group/q flex items-center gap-2 rounded-lg pr-1 text-sm ${cur ? 'bg-preview/15' : 'hover:bg-raised'} ${dropAt === i && dragFrom !== null && dragFrom !== i ? 'ring-1 ring-preview' : ''} ${dragFrom === i ? 'opacity-50' : ''}`}>
                <button className="flex min-w-0 flex-1 items-center gap-2.5 px-2 py-1.5 text-left" title="Play this track" onClick={() => void req({ type: 'jump', index: i })}>
                  <span className="grid w-5 shrink-0 place-items-center text-xs tabular-nums text-muted">
                    {cur && (playing || audio.status === 'paused') ? <span className={`eq-bars flex h-3 items-end gap-[2px] text-preview ${playing ? '' : 'paused'}`} aria-label={playing ? 'Playing' : 'Paused'}><i className="h-full" /><i className="h-full" /><i className="h-full" /></span> : i + 1}
                  </span>
                  <span className={`min-w-0 flex-1 truncate ${cur ? 'font-semibold text-ink' : 'text-ink/80'}`}>{t.title}</span>
                </button>
                <span className="grid h-7 w-6 shrink-0 cursor-grab place-items-center text-muted opacity-60 group-hover/q:opacity-100" title="Drag to reorder" aria-hidden><GripVertical size={14} /></span>
                <button className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-muted opacity-60 hover:bg-base hover:text-live group-hover/q:opacity-100 focus:opacity-100" aria-label={`Take ${t.title} out of the queue`} title="Take out of the queue" onClick={() => void req({ type: 'removeAt', index: i })}><X size={14} /></button>
              </li>
            )
          })}
        </ol>
      )}
      <div className="flex items-center justify-between border-t border-line px-3 py-1.5 text-[11px] text-muted">
        <button className="flex items-center gap-1 hover:text-ink" onClick={() => { setTab('files'); setOpen(true) }}><Maximize2 size={12} aria-hidden /> Full player</button>
        <button className="flex items-center gap-1 hover:text-ink" onClick={() => setMini(false)} title="Hide the dock; the music keeps playing. Turn it on again from the Music button.">Hide dock <X size={12} aria-hidden /></button>
      </div>
    </div>
  )
}

/** The dock's quick picker: play a playlist, or add audio files to the end of the queue. */
function QuickAdd({ onDone, onFull }: { onDone: () => void; onFull: () => void }) {
  const library = useMedia((s) => s.library)
  const importDialog = useMedia((s) => s.importDialog)
  const playlists = useOperator((s) => s.settings.audioPlaylists)
  const req = useControl((s) => s.audioRequest)
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState<number[]>([])
  const files = useMemo(() => library.filter((a) => a.type === 'audio' && !a.deleted && (!q.trim() || a.name.toLowerCase().includes(q.trim().toLowerCase()))), [library, q])
  const lists = playlists.filter((p) => !q.trim() || p.name.toLowerCase().includes(q.trim().toLowerCase()))
  const add = async (ids: number[]) => { if (ids.length) { await req({ type: 'enqueue', assetIds: ids }); setPicked([]); onDone() } }
  return (
    <div className="flex flex-col gap-2 border-t border-line p-2.5" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onDone() } }}>
      <div className="flex items-center gap-2">
        <label className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-line bg-base px-2.5 py-1.5 text-sm focus-within:border-preview">
          <Search size={14} aria-hidden className="text-muted" />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a song or playlist" aria-label="Find a song or playlist" className="min-w-0 flex-1 bg-transparent text-ink outline-none placeholder:text-muted" />
        </label>
        <button className="flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-xs text-ink hover:border-muted" onClick={() => void importDialog()} title="Add MP3, WAV, OGG, M4A or FLAC files to the media library"><FolderInput size={13} aria-hidden /> Import…</button>
      </div>
      {lists.length > 0 && (
        <div className="flex flex-wrap gap-1.5" aria-label="Play a playlist">
          {lists.map((p) => (
            <button key={p.id} disabled={p.trackIds.length === 0} onClick={() => { void req({ type: 'playPlaylist', playlistId: p.id }); onDone() }} title={`Play “${p.name}” (${p.trackIds.length} tracks)`}
              className="flex items-center gap-1.5 rounded-full border border-line bg-raised px-2.5 py-1 text-xs text-ink hover:border-preview disabled:opacity-40"><ListMusic size={12} aria-hidden /> {p.name}</button>
          ))}
        </div>
      )}
      <ul aria-label="Audio files to queue" className="max-h-44 overflow-y-auto">
        {files.map((a) => {
          const sel = picked.includes(a.id)
          return (
            <li key={a.id} className="flex items-center gap-1 rounded-lg hover:bg-raised">
              <button className="flex min-w-0 flex-1 items-center gap-2.5 px-2 py-1.5 text-left text-sm" aria-pressed={sel} title="Pick (then Add), or double-click to add it now"
                onClick={() => setPicked((s) => (sel ? s.filter((x) => x !== a.id) : [...s, a.id]))} onDoubleClick={() => void add([a.id])}>
                <span className={`grid h-4 w-4 shrink-0 place-items-center rounded border ${sel ? 'border-preview bg-preview text-onaccent' : 'border-line'}`}>{sel && <Check size={11} />}</span>
                <span className="min-w-0 flex-1 truncate text-ink">{a.name}</span>
                {a.durationMs ? <span className="text-xs tabular-nums text-muted">{formatDuration(a.durationMs)}</span> : null}
              </button>
              <button className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-muted hover:bg-base hover:text-preview" aria-label={`Add ${a.name} to the queue`} title="Add to the queue" onClick={() => void add([a.id])}><ListPlus size={14} /></button>
            </li>
          )
        })}
        {files.length === 0 && <li className="px-2 py-3 text-center text-xs text-muted">{q ? 'No audio file has that name.' : 'No audio files yet. Use Import… to add some.'}</li>}
      </ul>
      <div className="flex items-center gap-2">
        <button className="text-xs text-muted hover:text-ink" onClick={onFull}>Open the full player</button>
        <span className="flex-1" />
        <button className="rounded-lg px-3 py-1.5 text-xs text-muted hover:text-ink" onClick={onDone}>Cancel</button>
        <button disabled={picked.length === 0} onClick={() => void add(picked)} className="rounded-lg bg-preview px-3 py-1.5 text-xs font-semibold text-onaccent disabled:opacity-40">Add {picked.length || ''} to queue</button>
      </div>
    </div>
  )
}

/** Music ducking: the music gets quieter while a video with sound or a camera's sound is on air, and comes back afterwards. */
function DuckingRow() {
  const d = useOperator((s) => s.settings.ducking ?? DEFAULT_DUCKING)
  const save = useOperator((s) => s.saveSetting)
  const active = useDuckActive()
  const set = (p: Partial<typeof d>) => void save('ducking', { ...d, ...p })
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border border-line bg-panel px-3 py-2 text-xs text-muted">
      <label className="flex cursor-pointer items-center gap-2 text-ink"><input type="checkbox" checked={d.on} onChange={(e) => set({ on: e.target.checked })} /> Quieter under videos and camera sound</label>
      {d.on && <label className="flex items-center gap-2">to
        <input type="range" min={0} max={90} step={5} value={d.level} aria-label="Music volume while lowered" className="music-range w-24" style={{ ['--fill' as string]: `${(d.level / 90) * 100}%` }} onChange={(e) => set({ level: Number(e.target.value) })} />
        <span className="w-8 tabular-nums">{d.level}%</span></label>}
      {active && d.on && <span className="ml-auto flex items-center gap-1 font-semibold text-warn"><ArrowDownToLine size={12} aria-hidden /> Lowered now</span>}
    </div>
  )
}
