import { useEffect } from 'react'
import { BookOpenText, ChevronLeft, ChevronRight, MonitorSpeaker, Printer } from 'lucide-react'
import { sermonPages, stageText } from '@shared/sermonNotes'
import { layoutById } from '@shared/stage'
import { Modal } from './Panels'
import { useOperator } from './store'
import { useSermon } from './sermonStore'

const btn = 'flex items-center gap-1.5 rounded-lg border border-line bg-raised px-3 py-1.5 text-sm text-ink hover:border-muted disabled:opacity-50'
const field = 'rounded-lg border border-line bg-base px-2 py-1.5 text-sm text-ink'

/** The sermon notes of a service: written here, shown a page at a time on the stage display, and printed. */
export function SermonNotesDialog({ playlistId, onClose }: { playlistId: number; onClose: () => void }) {
  const s = useSermon()
  const { settings, saveSetting, setNotice, showInfo } = useOperator()
  useEffect(() => { void s.open(playlistId) }, [playlistId]) // eslint-disable-line react-hooks/exhaustive-deps
  const pages = sermonPages(s.body)
  const layout = layoutById(settings.stageLayouts, settings.stageLayoutId)
  const stageHasNotes = layout.elements.some((e) => e.kind === 'sermon')
  const close = () => { void s.flush(); onClose() }
  const pdf = async () => {
    await s.flush()
    try { const r = await window.api.sermon.exportPdf(playlistId); if (r) showInfo(`Sermon notes saved to ${r.location}`) } catch (e) { setNotice((e as Error).message) }
  }
  return (
    <Modal title="Sermon notes" width={1100} onClose={close}>
      <div className="flex min-h-0 gap-4">
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <input aria-label="Sermon title" className={`${field} text-base font-semibold`} value={s.title} maxLength={120} placeholder="Title, like “Hope that holds”" onChange={(e) => s.edit({ title: e.target.value })} />
          <textarea aria-label="Sermon notes" className={`${field} h-[52vh] resize-none font-mono leading-relaxed`} value={s.body} maxLength={50000}
            placeholder={'# Opening\n- Welcome\n- Read Psalm 23\n---\n# Point one: the Lord is my shepherd\n- He knows us by name\n**Story:** the lost sheep'}
            onChange={(e) => s.edit({ body: e.target.value })} />
          <p className="text-xs text-muted">A line with <b>---</b> starts a new page (one screen on the stage display). <b># Heading</b>, <b>- point</b> and <b>**bold**</b> keep it easy to read. {s.saving ? 'Saving…' : 'Saved as you type.'}</p>
        </div>
        <div className="flex w-[340px] shrink-0 flex-col gap-2">
          <div className="flex items-center gap-2">
            <button className={`${btn} ${s.onStage ? 'border-live text-live' : ''}`} aria-pressed={s.onStage} onClick={() => s.show(!s.onStage)}><MonitorSpeaker size={15} /> {s.onStage ? 'On the stage display' : 'Show on the stage display'}</button>
          </div>
          {s.onStage && !stageHasNotes && (
            <div className="rounded-lg border border-warn/60 bg-warn/10 p-2 text-xs text-ink">
              The stage layout in use has no Sermon notes box.{' '}
              <button className="underline" onClick={() => void saveSetting('stageLayoutId', 'builtin:sermon')}>Use the “Sermon notes” layout</button> or add the box in the stage editor.
            </div>
          )}
          <div className="flex items-center gap-2 text-sm">
            <button className={btn} aria-label="Previous page" disabled={s.page <= 0} onClick={() => s.step(-1)}><ChevronLeft size={15} /></button>
            <span className="tabular-nums">Page {Math.min(s.page, pages.length - 1) + 1} of {pages.length}</span>
            <button className={btn} aria-label="Next page" disabled={s.page >= pages.length - 1} onClick={() => s.step(1)}><ChevronRight size={15} /></button>
          </div>
          <ol className="flex min-h-0 flex-1 flex-col gap-2 overflow-auto" aria-label="Pages">
            {pages.map((p, i) => (
              <li key={i}>
                <button onClick={() => s.goTo(i)} aria-current={i === s.page}
                  className={`w-full rounded-lg border p-2 text-left text-xs ${i === s.page ? 'border-live bg-raised' : 'border-line bg-base hover:border-muted'}`}>
                  <span className="mb-1 block font-semibold text-muted">Page {i + 1}</span>
                  <span className="line-clamp-5 whitespace-pre-wrap text-ink">{stageText(p) || '(empty)'}</span>
                </button>
              </li>
            ))}
          </ol>
          <div className="flex justify-between gap-2">
            <button className={btn} disabled={!s.body.trim()} onClick={() => void pdf()}><Printer size={15} /> Save PDF…</button>
            <button className="rounded-lg bg-preview px-4 py-1.5 text-sm font-semibold text-onaccent hover:opacity-90" onClick={close}>Done</button>
          </div>
        </div>
      </div>
    </Modal>
  )
}

/** While the notes are on the stage display: which page, and buttons to turn it, under the slides. */
export function SermonStrip() {
  const s = useSermon()
  if (!s.onStage) return null
  const n = sermonPages(s.body).length
  return (
    <div className="flex flex-wrap items-center gap-2 px-4 py-1.5 text-xs" aria-label="Sermon notes on the stage">
      <BookOpenText size={14} className="text-live" aria-hidden /><span className="text-muted">Sermon notes on stage:</span>
      <b className="max-w-[240px] truncate text-ink">{s.title || 'Untitled'}</b>
      <button className="rounded border border-line bg-raised px-2 py-1 hover:border-muted disabled:opacity-40" aria-label="Previous sermon page" disabled={s.page <= 0} onClick={() => s.step(-1)}><ChevronLeft size={13} /></button>
      <span className="tabular-nums text-ink">{Math.min(s.page, n - 1) + 1} / {n}</span>
      <button className="rounded border border-line bg-raised px-2 py-1 hover:border-muted disabled:opacity-40" aria-label="Next sermon page" disabled={s.page >= n - 1} onClick={() => s.step(1)}><ChevronRight size={13} /></button>
      <button className="rounded border border-line bg-raised px-2 py-1 hover:border-muted" onClick={() => s.show(false)}>Take off the stage</button>
    </div>
  )
}
