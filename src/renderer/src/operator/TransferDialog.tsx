import { useState } from 'react'
import type { ImportPreview, PlaylistImportPreview } from '@shared/types'
import { BACKUP_MODULES, type BackupModule, type BackupPreview, type RestoreResult } from '@shared/backup'
import { usePresentations } from './presentationStore'
import { useThemes } from './themeStore'
import { useMedia } from './mediaStore'
import { Modal } from './Panels'
import { useOperator } from './store'

const btn = 'rounded border border-line bg-raised px-3 py-2 text-xs hover:border-muted disabled:opacity-45'
const primary = 'rounded bg-preview px-4 py-2 text-xs font-semibold text-onaccent disabled:opacity-45'

export function TransferDialog() {
  const { song, playlist, setDialog, saveNow, loadSongs, loadPlaylists, openPlaylist, showInfo } = useOperator()
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [songs, setSongs] = useState<ImportPreview | null>(null)
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [pl, setPl] = useState<PlaylistImportPreview | null>(null)
  const [bkMods, setBkMods] = useState<Set<BackupModule>>(new Set(BACKUP_MODULES.map((m) => m.id)))
  const [bk, setBk] = useState<BackupPreview | null>(null)
  const [bkPick, setBkPick] = useState<Set<BackupModule>>(new Set())
  const toggle = (set: Set<BackupModule>, id: BackupModule, on: boolean): Set<BackupModule> => { const n = new Set(set); if (on) n.add(id); else n.delete(id); return n }
  const size = (n: number): string => (n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} GB` : n >= 1024 ** 2 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)
  const plural = (n: number, w: string): string => `${n} ${w}${n === 1 ? '' : 's'}`

  const createBackup = () => run(async () => {
    await saveNow()
    const r = await window.api.backup.create([...bkMods])
    if (r) setMsg({ ok: true, text: `Backup saved to ${r.location} (${size(r.bytes)}): ${plural(r.counts.songs, 'song')}, ${plural(r.counts.presentations, 'presentation')}, ${plural(r.counts.themes, 'theme')}, ${plural(r.counts.playlists, 'service order')}, ${plural(r.counts.media, 'media file')}.` })
  })
  const pickBackup = () => run(async () => {
    const p = await window.api.backup.preview()
    if (!p) return
    setBk(p)
    setBkPick(new Set(BACKUP_MODULES.map((m) => m.id).filter((id) => (id === 'media' ? p.mediaWithFiles > 0 : p.modules.includes(id)))))
  })
  const restoreBackup = () => run(async () => {
    const r: RestoreResult = await window.api.backup.restore([...bkPick])
    await Promise.all([loadSongs(), loadPlaylists(), usePresentations.getState().load(), useThemes.getState().load(), useMedia.getState().load()])
    setBk(null)
    const line = (label: string, x: { added: number; existing: number }): string => `${label}: ${x.added} added, ${x.existing} already here`
    setMsg({
      ok: r.warnings.length === 0,
      text: [line('Songs', r.songs), line('Presentations', r.presentations), line('Themes', r.themes), line('Service orders', r.playlists), `CCLI usage: ${r.usage.added} added, ${r.usage.existing} already here`, `Media: ${r.media.added} added, ${r.media.existing} already here`].join(' · ') + (r.warnings.length ? ` — ${r.warnings.join(' ')}` : '')
    })
    showInfo('Backup restored')
  })

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    setMsg(null)
    try { await fn() } catch (e) { setMsg({ ok: false, text: (e as Error).message }) }
    setBusy(false)
  }

  const pickSongs = () => run(async () => {
    const p = await window.api.transfer.previewSongs()
    if (!p) return
    setSongs(p)
    setPicked(new Set(p.items.map((it, i) => (it.duplicates.length === 0 ? i : -1)).filter((i) => i >= 0)))
    if (p.items.length === 0) setMsg({ ok: false, text: 'No songs could be read from those files.' })
  })

  const confirmSongs = () => run(async () => {
    if (!songs) return
    const chosen = songs.items.filter((_, i) => picked.has(i)).map((it) => it.song)
    const r = await window.api.transfer.importSongs(chosen)
    await loadSongs()
    setSongs(null)
    const failed = r.failed.length ? ` ${r.failed.length} could not be saved: ${r.failed.map((f) => `${f.title} (${f.error})`).join('; ')}` : ''
    setMsg({ ok: r.failed.length === 0, text: `Imported ${r.created} song${r.created === 1 ? '' : 's'}.${failed}` })
    if (r.created) showInfo(`Imported ${r.created} song${r.created === 1 ? '' : 's'}`)
  })

  const exportSongs = (ids: number[] | 'all', format: 'native' | 'openlyrics') => run(async () => {
    await saveNow()
    const r = await window.api.transfer.exportSongs(ids, format)
    if (r) setMsg({ ok: true, text: `Exported ${r.count} song${r.count === 1 ? '' : 's'} to ${r.location}` })
  })

  const pickPlaylist = () => run(async () => {
    const p = await window.api.transfer.previewPlaylist()
    if (p) setPl(p)
  })

  const confirmPlaylist = () => run(async () => {
    if (!pl) return
    const r = await window.api.transfer.commitPlaylist(pl.playlist)
    setPl(null)
    await Promise.all([loadPlaylists(), loadSongs()])
    await openPlaylist(r.playlist.id)
    setDialog(null)
    showInfo(`Imported “${r.playlist.name}” (${r.songsCreated} new song${r.songsCreated === 1 ? '' : 's'}, ${r.songsReused} reused)`)
  })

  const exportPlaylist = () => run(async () => {
    if (!playlist) return
    await saveNow()
    const r = await window.api.transfer.exportPlaylist(playlist.id)
    if (r) setMsg({ ok: true, text: `Exported “${playlist.name}” with ${r.count} item${r.count === 1 ? '' : 's'} to ${r.location}.${r.skipped ? ` ${r.skipped} item${r.skipped === 1 ? '' : 's'} (media, presentations or Bible passages) ${r.skipped === 1 ? 'was' : 'were'} not included: playlist files carry songs and text slides only.` : ''}` })
  })

  const addSample = () => run(async () => {
    const r = await window.api.sample.add()
    await Promise.all([loadSongs(), loadPlaylists()])
    setMsg({ ok: true, text: r.songsAdded + r.playlistsAdded === 0 ? 'The sample content is already in your library.' : `Added ${r.songsAdded} sample song${r.songsAdded === 1 ? '' : 's'} and ${r.playlistsAdded} playlist${r.playlistsAdded === 1 ? '' : 's'}.` })
  })

  if (bk) {
    const count: Record<BackupModule, number> = { songs: bk.songs, presentations: bk.presentations, themes: bk.themes, playlists: bk.playlists, usage: bk.usage, media: bk.mediaWithFiles }
    return (
      <Modal title="Restore from backup" width={560}>
        <div className="flex flex-col gap-3 text-xs text-muted">
          <p>Made {new Date(bk.createdAt).toLocaleString()}. Nothing you already have is changed or replaced: songs, slides, themes, media files and service orders that match what is already here are skipped, so you never get doubles.</p>
          <fieldset className="flex flex-col gap-1.5 rounded border border-line p-3">
            <legend className="px-1">What to restore</legend>
            {BACKUP_MODULES.map((m) => (
              <label key={m.id} className={`flex items-start gap-2 ${count[m.id] === 0 ? 'opacity-50' : ''}`}>
                <input type="checkbox" className="mt-0.5" disabled={count[m.id] === 0} checked={bkPick.has(m.id)} onChange={(e) => setBkPick((s) => toggle(s, m.id, e.target.checked))} />
                <span><span className="text-sm text-ink">{m.label}</span> — {m.id === 'media' ? `${plural(bk.mediaWithFiles, 'file')} (${size(bk.mediaBytes)})` : plural(count[m.id], 'item')}</span>
              </label>
            ))}
          </fieldset>
          {bk.media > bk.mediaWithFiles && <p>{bk.media - bk.mediaWithFiles} picture or video in this backup is only referenced, not included. If it is not already in this library, the background that used it is left plain.</p>}
          <div className="flex justify-end gap-2">
            <button className={btn} onClick={() => setBk(null)}>Back</button>
            <button className={primary} disabled={busy || bkPick.size === 0} onClick={() => void restoreBackup()}>Restore</button>
          </div>
        </div>
      </Modal>
    )
  }

  if (songs) {
    return (
      <Modal title="Review songs to import" width={640}>
        <div className="flex flex-col gap-3 text-xs text-muted">
          <p>Nothing is saved until you choose Import. Imported songs are always added as new songs; existing songs are never changed. Likely duplicates are unchecked.</p>
          {songs.errors.length > 0 && (
            <ul role="alert" className="rounded border border-warn bg-warn/15 p-2 text-warn">{songs.errors.map((e) => <li key={e}>{e}</li>)}</ul>
          )}
          <ul className="max-h-[300px] overflow-auto rounded border border-line">
            {songs.items.map((it, i) => (
              <li key={`${it.name}:${i}`} className="flex items-start gap-3 border-b border-line px-3 py-2 last:border-b-0">
                <input type="checkbox" className="mt-1" aria-label={`Import ${it.song.title}`} checked={picked.has(i)}
                  onChange={(e) => setPicked((s) => { const n = new Set(s); if (e.target.checked) n.add(i); else n.delete(i); return n })} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-ink">{it.song.title}</span>
                  <span className="block truncate">{it.name} · {it.song.sections.reduce((n, s) => n + s.slides.length, 0)} slides{it.song.author ? ` · ${it.song.author}` : ''}</span>
                  {it.duplicates.length > 0 && <span className="block text-warn">Looks like: {it.duplicates.map((d) => `${d.title} (${d.reason === 'title' ? 'same title' : 'same opening lyrics'})`).join(', ')}</span>}
                  {it.warnings.map((w) => <span key={w} className="block text-warn">{w}</span>)}
                </span>
              </li>
            ))}
          </ul>
          <div className="flex justify-end gap-2">
            <button className={btn} onClick={() => setSongs(null)}>Back</button>
            <button className={primary} disabled={busy || picked.size === 0} onClick={() => void confirmSongs()}>Import {picked.size} song{picked.size === 1 ? '' : 's'}</button>
          </div>
        </div>
      </Modal>
    )
  }

  if (pl) {
    return (
      <Modal title="Review playlist to import" width={520}>
        <div className="flex flex-col gap-3 text-xs text-muted">
          <p className="text-sm text-ink">{pl.playlist.playlist.name}{pl.playlist.playlist.isTemplate ? ' (template)' : ''}</p>
          <p>{pl.playlist.items.length} items: {pl.songsMatched} songs already in your library will be reused, {pl.songsNew} new song{pl.songsNew === 1 ? '' : 's'} will be added, {pl.slideItems} text slide{pl.slideItems === 1 ? '' : 's'}.</p>
          <p>A new playlist is created. Nothing you already have is changed.</p>
          <div className="flex justify-end gap-2">
            <button className={btn} onClick={() => setPl(null)}>Back</button>
            <button className={primary} disabled={busy} onClick={() => void confirmPlaylist()}>Import playlist</button>
          </div>
        </div>
      </Modal>
    )
  }

  return (
    <Modal title="Import and export" width={600}>
      <div className="flex flex-col gap-4 text-xs text-muted">
        <section className="flex flex-col gap-2 rounded border border-line p-3" aria-label="Backup and restore">
          <h3 className="text-sm font-semibold text-ink">Backup and restore</h3>
          <p>Save everything you choose in one file, then restore it on this or another computer. Restoring never replaces or doubles what is already here.</p>
          <fieldset className="grid grid-cols-2 gap-x-4 gap-y-1.5">
            <legend className="sr-only">What to include in the backup</legend>
            {BACKUP_MODULES.map((m) => (
              <label key={m.id} className="flex items-start gap-2" title={m.hint}>
                <input type="checkbox" className="mt-0.5" checked={bkMods.has(m.id)} onChange={(e) => setBkMods((s) => toggle(s, m.id, e.target.checked))} />
                <span><span className="text-ink">{m.label}</span><span className="block">{m.hint}</span></span>
              </label>
            ))}
          </fieldset>
          <div className="flex flex-wrap gap-2">
            <button className={`${btn} border-preview text-preview`} disabled={busy || bkMods.size === 0} onClick={() => void createBackup()}>Create backup…</button>
            <button className={btn} disabled={busy} onClick={() => void pickBackup()}>Restore from backup…</button>
          </div>
        </section>
        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold text-ink">Songs</h3>
          <div className="flex flex-wrap gap-2">
            <button className={`${btn} border-preview text-preview`} disabled={busy} onClick={() => void pickSongs()}>Import song files…</button>
            <button className={btn} disabled={busy || !song} onClick={() => song && void exportSongs([song.id], 'openlyrics')}>Export open song (OpenLyrics)</button>
            <button className={btn} disabled={busy || !song} onClick={() => song && void exportSongs([song.id], 'native')}>Export open song (CueDeck)</button>
            <button className={btn} disabled={busy} onClick={() => void exportSongs('all', 'native')}>Export whole library (one file)</button>
            <button className={btn} disabled={busy} onClick={() => void exportSongs('all', 'openlyrics')}>Export whole library (OpenLyrics folder)</button>
          </div>
          <p>Imports read OpenLyrics (.xml), CueDeck (.json), plain text (.txt), SongSelect (.txt downloads and .usr) and ProPresenter 6 (.pro6) and 7 (.pro) files. OpenLyrics keeps chords and a second language. OpenLyrics and ProPresenter 7 reading have been tested with this app’s own files and sample documents, not yet with files from other programs.</p>
        </section>
        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold text-ink">Playlists</h3>
          <div className="flex flex-wrap gap-2">
            <button className={`${btn} border-preview text-preview`} disabled={busy} onClick={() => void pickPlaylist()}>Import playlist…</button>
            <button className={btn} disabled={busy || !playlist} onClick={() => void exportPlaylist()}>{playlist ? `Export “${playlist.name}”` : 'Export open playlist'}</button>
          </div>
          <p>Playlist files include their songs and operator notes, so they open on another computer.</p>
        </section>
        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold text-ink">Sample content</h3>
          <div><button className={btn} disabled={busy} onClick={() => void addSample()}>Add sample songs and a demo service</button></div>
          <p>Three original songs, a sample Sunday service and a template. Safe to run again; nothing is overwritten.</p>
        </section>
        {msg && <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'text-ok' : 'text-live'}>{msg.text}</p>}
        <div className="flex justify-end"><button className={primary} onClick={() => setDialog(null)}>Close</button></div>
      </div>
    </Modal>
  )
}
