import { Fragment, useEffect, useMemo, useState } from 'react'
import { AlertTriangle, ChevronDown, ChevronRight, ClipboardCopy, Download, FolderOpen, History, Printer, X } from 'lucide-react'
import { localDay, periodBack, type UsageReport } from '@shared/ccli'
import { DEFAULT_RUN_SHEET, playedKey, type RunSheetOptions } from '@shared/runSheet'
import type { RecoveryOffer } from '@shared/session'
import { Modal } from './Panels'
import { useOperator } from './store'
import { confirmAsk } from './confirm'

const field = 'rounded-lg border border-line bg-base px-2 py-1.5 text-sm text-ink'
const secondary = 'flex items-center gap-1.5 rounded-lg border border-line bg-raised px-3 py-2 text-sm text-ink hover:border-muted disabled:opacity-50'
const primary = 'flex items-center gap-1.5 rounded-lg bg-preview px-3 py-2 text-sm font-semibold text-onaccent disabled:opacity-50'

const PRESETS = [
  { id: '6m', label: 'Last 6 months', range: () => periodBack(new Date(), 6) },
  { id: '3m', label: 'Last 3 months', range: () => periodBack(new Date(), 3) },
  { id: 'year', label: 'This year', range: () => ({ from: `${new Date().getFullYear()}-01-01`, to: localDay(new Date()) }) },
  { id: 'custom', label: 'Custom dates', range: null }
] as const

/** Songs projected in a period, ready to copy into the CCLI reporting site or save as a spreadsheet. */
export function CcliReportDialog() {
  const { settings, setDialog, setNotice, showInfo } = useOperator()
  const [preset, setPreset] = useState<(typeof PRESETS)[number]['id']>('6m')
  const [range, setRange] = useState(() => periodBack(new Date(), 6))
  const [report, setReport] = useState<UsageReport | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const load = () => {
    window.api.usage.report(range.from, range.to).then((r) => { setReport(r); setError(null) }).catch((e: Error) => { setReport(null); setError(e.message) })
  }
  useEffect(load, [range.from, range.to])
  const missing = useMemo(() => report?.rows.filter((r) => !r.ccliNumber.trim()).length ?? 0, [report])
  const license = settings.ccli.licenseNumber.trim()
  const exportCsv = async () => {
    setBusy(true)
    try {
      const r = await window.api.usage.exportCsv(range.from, range.to)
      if (r) showInfo(`Saved ${r.count} song${r.count === 1 ? '' : 's'} to ${r.location}`)
    } catch (e) { setNotice((e as Error).message) } finally { setBusy(false) }
  }
  const remove = async (songId: number, day: string, title: string) => {
    if (!await confirmAsk(`Remove the use of “${title}” on ${day} from the report? Do this only if it was shown by mistake.`)) return
    await window.api.usage.remove(songId, day).catch((e: Error) => setNotice(e.message))
    load()
  }
  return (
    <Modal title="CCLI song usage report" width={760}>
      <div className="flex flex-col gap-4 text-sm">
        <p className="text-xs text-muted">
          Each song counts once per day it is shown on the audience screen. Rehearsals are never counted.
          {license ? <> Your CCLI License is <b className="text-ink">#{license}</b>.</> : <> Add your CCLI License number in <button className="underline" onClick={() => setDialog('settings')}>Settings → Song credits &amp; CCLI</button>.</>}
        </p>
        {!settings.ccli.recordUsage && (
          <div role="alert" className="flex items-center gap-2 rounded-lg border border-warn bg-warn/10 px-3 py-2 text-xs text-warn">
            <AlertTriangle size={14} aria-hidden /> Counting is turned off, so new services are not recorded. Turn it on in Settings → Song credits &amp; CCLI.
          </div>
        )}
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-xs text-muted">Period
            <select className={field} value={preset} onChange={(e) => {
              const p = PRESETS.find((x) => x.id === e.target.value)!
              setPreset(p.id)
              if (p.range) setRange(p.range())
            }}>{PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted">From
            <input type="date" className={field} value={range.from} max={range.to} onChange={(e) => { setPreset('custom'); if (e.target.value) setRange((r) => ({ ...r, from: e.target.value })) }} />
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted">To
            <input type="date" className={field} value={range.to} min={range.from} onChange={(e) => { setPreset('custom'); if (e.target.value) setRange((r) => ({ ...r, to: e.target.value })) }} />
          </label>
          <button className={`${primary} ml-auto`} disabled={busy || !report || report.rows.length === 0} onClick={() => void exportCsv()}><Download size={15} aria-hidden /> Save as spreadsheet (CSV)…</button>
        </div>
        {error && <p role="alert" className="text-live">{error}</p>}
        {report && (report.rows.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line p-8 text-center text-muted">
            No songs were shown in this period. Songs are counted from the day this version was installed.
          </div>
        ) : (
          <>
            <div className="flex flex-wrap gap-2 text-xs">
              <span className="rounded-full bg-raised px-2.5 py-1"><b className="text-ink">{report.rows.length}</b> songs</span>
              <span className="rounded-full bg-raised px-2.5 py-1"><b className="text-ink">{report.totalUses}</b> uses</span>
              {missing > 0 && <span className="flex items-center gap-1 rounded-full bg-warn/15 px-2.5 py-1 text-warn"><AlertTriangle size={12} aria-hidden /> {missing} without a CCLI song number</span>}
            </div>
            <div className="overflow-hidden rounded-xl border border-line">
              <table className="w-full text-left text-sm">
                <thead className="bg-raised text-xs uppercase tracking-wide text-muted">
                  <tr><th className="w-8" /><th className="px-3 py-2">Song</th><th className="px-3 py-2">CCLI #</th><th className="px-3 py-2 text-right">Uses</th><th className="px-3 py-2">Last used</th></tr>
                </thead>
                <tbody>
                  {report.rows.map((r) => (
                    <Fragment key={r.songId}>
                      <tr className="border-t border-line hover:bg-raised/50">
                        <td className="pl-2"><button aria-expanded={open === r.songId} aria-label={`Show the dates for ${r.title}`} className="rounded p-1 text-muted hover:text-ink" onClick={() => setOpen(open === r.songId ? null : r.songId)}>{open === r.songId ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</button></td>
                        <td className="px-3 py-2"><div className="font-medium text-ink">{r.title}</div>{(r.author || r.copyright) && <div className="text-xs text-muted">{[r.author, r.copyright].filter(Boolean).join(' · ')}</div>}</td>
                        <td className="px-3 py-2 font-mono text-xs">{r.ccliNumber || <span className="font-sans text-warn">missing</span>}</td>
                        <td className="px-3 py-2 text-right font-semibold tabular-nums">{r.uses}</td>
                        <td className="px-3 py-2 text-xs text-muted">{r.dates[r.dates.length - 1]}</td>
                      </tr>
                      {open === r.songId && (
                        <tr className="bg-base/60"><td /><td colSpan={4} className="px-3 py-2">
                          <div className="flex flex-wrap gap-1.5">
                            {r.dates.map((d) => (
                              <span key={d} className="flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-xs">
                                {d}<button aria-label={`Remove ${d}`} title="Remove this use (shown by mistake)" className="text-muted hover:text-live" onClick={() => void remove(r.songId, d, r.title)}><X size={11} /></button>
                              </span>
                            ))}
                          </div>
                          {!r.ccliNumber && <p className="mt-2 text-xs text-muted">Add the CCLI song number in the song editor (Copyright, license, language and tags). Uses from now on will carry it.</p>}
                        </td></tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ))}
      </div>
    </Modal>
  )
}

/** Choose what goes on the printed service order, then save it as a PDF (it opens ready to print). */
export function RunSheetDialog() {
  const { playlist: p, setNotice, showInfo, setDialog } = useOperator()
  const [o, setO] = useState<RunSheetOptions>(() => {
    try { return { ...DEFAULT_RUN_SHEET, ...JSON.parse(localStorage.getItem('runSheet') ?? '{}') } } catch { return DEFAULT_RUN_SHEET }
  })
  const [busy, setBusy] = useState(false)
  if (!p) return null
  const set = (patch: Partial<RunSheetOptions>) => {
    const next = { ...o, ...patch }
    setO(next)
    try { localStorage.setItem('runSheet', JSON.stringify(next)) } catch { /* only a convenience */ }
  }
  const songs = p.items.filter((i) => i.type === 'song')
  const keyed = songs.filter((i) => playedKey(i)).length
  const noted = p.items.filter((i) => i.notes.trim()).length
  const save = async () => {
    setBusy(true)
    try {
      const r = await window.api.runSheet.export(p.id, o)
      if (r) { showInfo(`Run sheet saved to ${r.location}`); setDialog(null) }
    } catch (e) { setNotice(`Could not make the run sheet: ${(e as Error).message}`) } finally { setBusy(false) }
  }
  const opt = (k: keyof RunSheetOptions, label: string, hint: string) => (
    <label key={k} className="flex cursor-pointer items-start gap-3 rounded-lg border border-line bg-raised/50 p-3 hover:border-muted">
      <input type="checkbox" className="mt-0.5" checked={o[k]} onChange={(e) => set({ [k]: e.target.checked })} />
      <span><span className="block text-sm font-medium text-ink">{label}</span><span className="block text-xs text-muted">{hint}</span></span>
    </label>
  )
  return (
    <Modal title="Print the run sheet" width={480}>
      <div className="flex flex-col gap-3 text-sm">
        <p className="text-xs text-muted">A one-page order of service for <b className="text-ink">{p.name}</b> ({p.items.length} item{p.items.length === 1 ? '' : 's'}) for the band, the tech team and whoever is preaching. It is saved as a PDF and opens ready to print.</p>
        {opt('keys', 'Song keys', songs.length ? `${keyed} of ${songs.length} song${songs.length === 1 ? ' has' : 's have'} a key, including “Key for this service”.` : 'No songs in this service.')}
        {opt('notes', 'Operator notes', noted ? `${noted} item${noted === 1 ? ' has' : 's have'} notes.` : 'No item has notes yet.')}
        {opt('lyrics', 'Words of every slide', 'Makes the sheet longer; useful for the person running slides as a backup.')}
        <div className="mt-1 flex justify-end gap-2">
          <button className={secondary} onClick={() => setDialog(null)}>Cancel</button>
          <button className={primary} disabled={busy || p.items.length === 0} onClick={() => void save()}><Printer size={15} aria-hidden /> {busy ? 'Making the PDF…' : 'Save PDF…'}</button>
        </div>
      </div>
    </Modal>
  )
}

/** Versions, screens, folders and recent errors, to copy into a support request. No songs, keys or passwords. */
export function DiagnosticsDialog() {
  const { setNotice, showInfo } = useOperator()
  const [text, setText] = useState('Collecting…')
  useEffect(() => { window.api.diagnostics.get().then(setText).catch((e: Error) => setText(`Could not collect diagnostics: ${e.message}`)) }, [])
  return (
    <Modal title="Diagnostics" width={700}>
      <div className="flex flex-col gap-3">
        <p className="text-xs text-muted">Send this when asking for help. It lists versions, screens, folders and the latest warnings, never your songs, stream key or PINs.</p>
        <pre className="max-h-[50vh] overflow-auto whitespace-pre-wrap rounded-lg border border-line bg-base p-3 font-mono text-xs text-ink">{text}</pre>
        <div className="flex flex-wrap justify-end gap-2">
          <button className={secondary} onClick={() => void window.api.diagnostics.openLogs().catch((e: Error) => setNotice(e.message))}><FolderOpen size={15} aria-hidden /> Open log folder</button>
          <button className={primary} onClick={() => void window.api.diagnostics.copy().then(() => showInfo('Diagnostics copied. Paste them into your message.')).catch((e: Error) => setNotice(e.message))}><ClipboardCopy size={15} aria-hidden /> Copy</button>
        </div>
      </div>
    </Modal>
  )
}

/**
 * After a crash or power cut: offers the slide that was on the audience screen. Nothing is shown until the operator
 * chooses it, so a restart in the middle of the sermon never flashes old lyrics.
 */
export function RecoveryBanner() {
  const [offer, setOffer] = useState<RecoveryOffer | null>(null)
  const goLiveSlide = useOperator((s) => s.goLiveSlide)
  const liveNow = useOperator((s) => !!s.live.current)
  useEffect(() => { window.api.session.recovery().then(setOffer).catch(() => undefined) }, [])
  if (!offer || liveNow) return null
  const done = () => { setOffer(null); void window.api.session.dismissRecovery().catch(() => undefined) }
  const at = new Date(offer.savedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 border-b border-preview bg-preview/10 px-4 py-2 text-sm text-ink">
      <History size={16} aria-hidden className="shrink-0 text-preview" />
      <span className="min-w-0 flex-1">CueDeck did not close normally. At {at}, <b>{offer.title}</b> was on the audience screen. Nothing is showing now.</span>
      <button className="rounded-lg bg-preview px-3 py-1 text-sm font-semibold text-onaccent" onClick={() => { goLiveSlide(offer.slide); done() }}>Show it again</button>
      <button className="rounded-lg border border-line px-3 py-1 text-sm hover:border-muted" onClick={done}>Dismiss</button>
    </div>
  )
}
