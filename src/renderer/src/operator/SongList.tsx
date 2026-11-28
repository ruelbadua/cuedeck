import { FoldButton } from './SidebarFold'
import { useState, type MouseEvent } from 'react'
import { Image as ImageIcon, Music, Pencil, Plus, RotateCcw, Trash2, X } from 'lucide-react'
import { confirmAsk } from './confirm'
import { allTags, hasTag, tagList } from '@shared/songTags'
import { tagHue } from './SongTags'
import { setSongsBackground } from './bulkBackground'
import { useOperator } from './store'

/**
 * The song library. Click opens a song; Ctrl+Click picks several and Shift+Click a run of them, to give them one background.
 */
export function SongList() {
  const { songs, songQuery, setSongQuery, trash, setTrash, song, openSong, setDialog, deleteSongsById, restoreSongById } = useOperator()
  const edit = (id: number) => void openSong(id).then(() => setDialog('songStudio'))
  const remove = async (ids: number[]) => {
    const names = songs.filter((s) => ids.includes(s.id)).map((s) => `“${s.title}”`)
    const what = ids.length === 1 ? names[0] ?? 'this song' : `${ids.length} songs`
    if (await confirmAsk(`Move ${what} to Deleted songs? Services that use ${ids.length === 1 ? 'it' : 'them'} keep working, and you can bring ${ids.length === 1 ? 'it' : 'them'} back from Deleted.`)) {
      await deleteSongsById(ids); setPicked([])
    }
  }
  const iconBtn = 'grid h-7 w-7 place-items-center rounded-md text-muted transition hover:bg-base hover:text-ink focus-visible:opacity-100'
  const [picked, setPicked] = useState<number[]>([])
  const [anchor, setAnchor] = useState<number | null>(null)
  const [tag, setTag] = useState('')
  const tags = allTags(songs)
  const shown = tag ? songs.filter((s) => hasTag(s.tags, tag)) : songs
  const click = (e: MouseEvent, id: number) => {
    if (e.shiftKey && anchor !== null) {
      const i = shown.findIndex((s) => s.id === anchor), j = shown.findIndex((s) => s.id === id)
      if (i >= 0 && j >= 0) { setPicked(shown.slice(Math.min(i, j), Math.max(i, j) + 1).map((s) => s.id)); return }
    }
    if (e.ctrlKey || e.metaKey) {
      // The open song counts as picked when the first Ctrl+Click adds another.
      setPicked((p) => { const base = p.length === 0 && song && song.id !== id ? [song.id] : p; return base.includes(id) ? base.filter((x) => x !== id) : [...base, id] })
      setAnchor(id); return
    }
    setPicked([]); setAnchor(id)
    void openSong(id)
  }
  return (
    <section aria-label="Songs" className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-col gap-2 p-2">
        <div className="flex items-center gap-1.5">
          <FoldButton className="-ml-0.5" />
          <input id="song-search" type="search" value={songQuery} onChange={(e) => setSongQuery(e.target.value)}
            placeholder="Search titles, authors, lyrics (Ctrl+F)" aria-label="Search songs"
            className="min-w-0 flex-1 rounded border border-line bg-base px-2 py-1.5 text-sm text-ink" />
        </div>
        {tags.length > 0 && (
          <select aria-label="Show songs with the tag" value={tag} onChange={(e) => setTag(e.target.value)} className="rounded border border-line bg-base px-2 py-1.5 text-xs text-ink">
            <option value="">Every tag ({songs.length})</option>
            {tags.map((t) => <option key={t} value={t}>{t} ({songs.filter((x) => hasTag(x.tags, t)).length})</option>)}
          </select>
        )}
        <div className="flex gap-2">
          <button onClick={() => setDialog('newSong')} className="flex flex-1 items-center justify-center gap-1.5 rounded bg-preview px-2 py-1.5 text-xs font-semibold text-onaccent">
            <Plus size={14} /> New song
          </button>
          <button onClick={() => setTrash(!trash)} aria-pressed={trash} title="Show deleted songs"
            className={`flex items-center gap-1.5 rounded border px-2 py-1.5 text-xs ${trash ? 'border-warn text-warn' : 'border-line text-muted hover:text-ink'}`}>
            <Trash2 size={14} /> Deleted
          </button>
        </div>
      </div>
      <ul className="min-h-0 flex-1 overflow-auto px-2 pb-2" aria-multiselectable>
        {shown.map((s) => {
          const on = picked.includes(s.id)
          return (
            <li key={s.id} className="group relative">
              <button onClick={(e) => click(e, s.id)} onDoubleClick={() => void openSong(s.id).then(() => setDialog('songStudio'))} aria-current={song?.id === s.id} aria-selected={on}
                title="Click to open · double-click for the song editor · Ctrl+Click to pick several · Shift+Click to pick a run"
                className={`flex w-full items-start gap-2 rounded py-1.5 pl-2 pr-16 text-left ${on ? 'bg-preview/15 ring-1 ring-inset ring-preview/60' : song?.id === s.id ? 'bg-raised' : 'hover:bg-raised/60'}`}>
                <Music size={15} aria-hidden className="mt-0.5 shrink-0" style={{ color: 'var(--ic-green)' }} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{s.title}</span>
                  <span className="block truncate text-xs text-muted">{s.author || 'No author'} · {s.slideCount} slide{s.slideCount === 1 ? '' : 's'}</span>
                  {tagList(s.tags).length > 0 && (
                    <span className="mt-1 flex flex-wrap gap-1">{tagList(s.tags).slice(0, 3).map((t) => <span key={t} className={`rounded-full px-1.5 text-[10px] font-semibold ${tagHue(t)}`}>{t}</span>)}</span>
                  )}
                </span>
              </button>
              <span className={`absolute right-1 top-1 flex items-center gap-0.5 rounded-md bg-panel/90 shadow-sm transition-opacity ${song?.id === s.id ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'}`}>
                {trash ? (
                  <button className={iconBtn} aria-label={`Restore ${s.title}`} title="Restore this song" onClick={() => void restoreSongById(s.id)}><RotateCcw size={14} aria-hidden /></button>
                ) : (
                  <>
                    <button className={iconBtn} aria-label={`Edit ${s.title}`} title="Edit this song (the song editor)" onClick={() => edit(s.id)}><Pencil size={14} aria-hidden /></button>
                    <button className={`${iconBtn} hover:text-live`} aria-label={`Delete ${s.title}`} title="Delete this song (moves it to Deleted songs)" onClick={() => void remove([s.id])}><Trash2 size={14} aria-hidden /></button>
                  </>
                )}
              </span>
            </li>
          )
        })}
        {tag && shown.length === 0 && songs.length > 0 && <li className="px-2 py-3 text-xs text-muted">No song has the tag “{tag}”.</li>}
        {songs.length === 0 && (
          <li className="px-2 py-3 text-xs text-muted">
            {songQuery ? `No ${trash ? 'deleted ' : ''}songs match “${songQuery}”.`
              : trash ? 'No deleted songs.' : 'No songs yet. Choose New song and paste your lyrics.'}
          </li>
        )}
      </ul>
      {picked.length > 0 && !trash && (
        <div role="toolbar" aria-label="Picked songs" className="mx-2 mb-2 flex flex-wrap items-center gap-2 rounded-lg border border-line bg-panel p-2 text-xs shadow-pop">
          <span className="text-muted">{picked.length} picked</span>
          <button className="ml-auto flex items-center gap-1 rounded-md bg-preview px-2.5 py-1 font-semibold text-onaccent" onClick={() => void setSongsBackground(picked).then(() => setPicked([]))}><ImageIcon size={12} aria-hidden /> Background…</button>
          <button className="flex items-center gap-1 rounded-md border border-line px-2 py-1 text-live hover:border-live" onClick={() => void remove(picked)}><Trash2 size={12} aria-hidden /> Delete</button>
          <button aria-label="Clear picks" className="rounded-md px-1.5 py-1 text-muted hover:text-ink" onClick={() => setPicked([])}><X size={13} /></button>
        </div>
      )}
    </section>
  )
}
