import { useEffect, useMemo, useState } from 'react'
import { Printer } from 'lucide-react'
import { chordChartHtml, DEFAULT_CHORD_CHART, parseChordChartOptions, serviceChartSongs, serviceHeading, type ChartSong, type ChordChartOptions } from '@shared/chordChart'
import { hasAnyChords } from '@shared/chords'
import { Modal } from './Panels'
import { useOperator } from './store'

const secondary = 'flex items-center gap-1.5 rounded-lg border border-line bg-raised px-3 py-2 text-sm text-ink hover:border-muted disabled:opacity-50'
const primary = 'flex items-center gap-1.5 rounded-lg bg-preview px-3 py-2 text-sm font-semibold text-onaccent disabled:opacity-50'
const field = 'rounded-lg border border-line bg-base px-2 py-1.5 text-sm text-ink'

function loadOptions(): ChordChartOptions {
  try { return parseChordChartOptions({ ...DEFAULT_CHORD_CHART, ...JSON.parse(localStorage.getItem('chordChart') ?? '{}') }) ?? DEFAULT_CHORD_CHART } catch { return DEFAULT_CHORD_CHART }
}

/**
 * Print a chord chart or lyric sheet for one song (`kind: 'song'`, the open song) or for every song of a service, in the keys
 * chosen for that service. The preview is the very page that becomes the PDF.
 */
export function ChordChartDialog({ kind, onClose }: { kind: 'song' | 'playlist'; onClose: () => void }) {
  const { song, playlist, saveNow, setNotice, showInfo } = useOperator()
  const [o, setO] = useState<ChordChartOptions>(loadOptions)
  const [songs, setSongs] = useState<ChartSong[] | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let live = true
    if (kind === 'song') setSongs(song ? [{ song, transpose: 0 }] : [])
    else if (playlist) void serviceChartSongs(playlist.items, (id) => window.api.songs.get(id)).then((s) => { if (live) setSongs(s) }).catch((e: Error) => { setNotice(e.message); setSongs([]) })
    return () => { live = false }
  }, [kind, song, playlist, setNotice])
  const set = (patch: Partial<ChordChartOptions>) => {
    const next = { ...o, ...patch }
    setO(next)
    try { localStorage.setItem('chordChart', JSON.stringify(next)) } catch { /* only a convenience */ }
  }
  const target = kind === 'song' ? song : playlist
  const heading = kind === 'playlist' && playlist ? serviceHeading(playlist, '') : null
  const html = useMemo(() => (songs ? chordChartHtml(songs, o, heading) : ''), [songs, o, heading?.title, heading?.sub]) // eslint-disable-line react-hooks/exhaustive-deps
  const withChords = songs?.filter((c) => c.song.sections.some((s) => s.slides.some((sl) => hasAnyChords(sl.body)))).length ?? 0
  const save = async () => {
    if (!target) return
    setBusy(true)
    try {
      await saveNow() // the PDF is made from the saved song
      const r = await window.api.chordChart.export(kind, target.id, o)
      if (r) { showInfo(`${o.chords ? 'Chord chart' : 'Lyric sheet'} saved to ${r.location}`); onClose() }
    } catch (e) { setNotice(`Could not make the PDF: ${(e as Error).message}`) } finally { setBusy(false) }
  }
  const seg = <T extends string | number>(label: string, value: T, options: [T, string][], on: (v: T) => void, disabled = false) => (
    <div className={`flex flex-col gap-1 ${disabled ? 'opacity-50' : ''}`}>
      <span className="text-xs text-muted">{label}</span>
      <div role="radiogroup" aria-label={label} className="flex rounded-lg border border-line bg-base p-0.5">
        {options.map(([v, l]) => <button key={String(v)} role="radio" aria-checked={value === v} disabled={disabled} onClick={() => on(v)} className={`flex-1 rounded-md px-2 py-1 text-xs ${value === v ? 'bg-raised font-semibold text-ink' : 'text-muted hover:text-ink'}`}>{l}</button>)}
      </div>
    </div>
  )
  const title = kind === 'song' ? `Print “${song?.title ?? 'song'}”` : `Print the songs of “${playlist?.name ?? 'service'}”`
  return (
    <Modal title={title} width={1080} onClose={onClose}>
      <div className="flex min-h-0 gap-4">
        <div className="flex w-[280px] shrink-0 flex-col gap-3 text-sm">
          <p className="text-xs text-muted">{kind === 'song' ? 'A sheet for the band, saved as a PDF that opens ready to print.' : `Every song of the service in order, in the key chosen for this service${songs ? ` (${songs.length} song${songs.length === 1 ? '' : 's'}, ${withChords} with chords)` : ''}.`}</p>
          {seg('Print', o.chords ? 'chords' : 'lyrics', [['chords', 'Chord chart'], ['lyrics', 'Lyric sheet']], (v) => set({ chords: v === 'chords' }))}
          {seg('Chords as', o.mode, [['letters', 'Letters (G, C, D)'], ['numbers', 'Numbers (1, 4, 5)']], (v) => set({ mode: v }), !o.chords)}
          <label className={`flex flex-col gap-1 ${o.chords ? '' : 'opacity-50'}`}><span className="text-xs text-muted">Capo (chords are written as the shapes to play)</span>
            <select aria-label="Capo" disabled={!o.chords} className={field} value={o.capo} onChange={(e) => set({ capo: Number(e.target.value) })}>
              <option value={0}>No capo</option>{[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => <option key={n} value={n}>Capo on fret {n}</option>)}
            </select></label>
          {seg('Columns', o.columns, [[1, 'One'], [2, 'Two']], (v) => set({ columns: v }))}
          {seg('Text size', o.size, [['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']], (v) => set({ size: v }))}
          <label className="flex items-center gap-2 text-sm text-ink"><input type="checkbox" checked={o.credits} onChange={(e) => set({ credits: e.target.checked })} /> Author, CCLI number and copyright</label>
          {kind === 'playlist' && <label className="flex items-center gap-2 text-sm text-ink"><input type="checkbox" checked={o.pageBreaks} onChange={(e) => set({ pageBreaks: e.target.checked })} /> Each song on a new page</label>}
          <div className="mt-auto flex justify-end gap-2 pt-2">
            <button className={secondary} onClick={onClose}>Cancel</button>
            <button className={primary} disabled={busy || !target || !songs?.length} onClick={() => void save()}><Printer size={15} aria-hidden /> {busy ? 'Making the PDF…' : 'Save PDF…'}</button>
          </div>
        </div>
        <div className="min-w-0 flex-1 rounded-xl border border-line bg-[#d9dce1] p-3">
          {/* The page itself, sandboxed: it has no scripts and cannot reach the app. */}
          {songs === null ? <p className="p-6 text-sm text-muted">Collecting the songs…</p>
            : <iframe title="Print preview" sandbox="" srcDoc={html} className="mx-auto block h-[62vh] w-full max-w-[794px] rounded bg-white shadow-lg" />}
        </div>
      </div>
    </Modal>
  )
}
