import { useAddTarget } from './addTarget'
import { useEffect, useRef, useState } from 'react'
import { FileUp, Images } from 'lucide-react'
import { DEFAULT_PPTX_OPTIONS, parsePptxOptions, slidesFromPictures, type PptxImportOptions, type SlideRenderer } from '@shared/importSlides'
import { Modal } from './Panels'
import { renderPdfPages } from './pdfRender'
import { usePresentations } from './presentationStore'
import { useMedia } from './mediaStore'
import { useOperator } from './store'

const btn = 'flex items-center gap-2 rounded border border-line bg-raised px-4 py-3 text-sm hover:border-muted disabled:opacity-45'
const newId = (): string => crypto.randomUUID().slice(0, 12)

/** Brings slides in from a PowerPoint (.pptx) file, a PDF, or a set of photos shown one per slide. */
export function ImportSlidesDialog() {
  const setDialog = useOperator((s) => s.setDialog)
  const width = useOperator((s) => s.settings.outputWidth)
  const [busy, setBusy] = useState<string | null>(null)
  const [done, setDone] = useState<{ ok: boolean; text: string; warnings: string[] } | null>(null)
  const [seconds, setSeconds] = useState(0)
  const cancelled = useRef(false)
  const [opts, setOpts] = useState<PptxImportOptions>(() => {
    try { return parsePptxOptions(JSON.parse(localStorage.getItem('shepherd.pptxImport') ?? 'null')) } catch { return DEFAULT_PPTX_OPTIONS }
  })
  const pick = (o: Partial<PptxImportOptions>) => setOpts((v) => { const n = { ...v, ...o }; try { localStorage.setItem('shepherd.pptxImport', JSON.stringify(n)) } catch { /* not remembered */ } return n })
  const [renderer, setRenderer] = useState<SlideRenderer | null>(null)
  useEffect(() => { void window.api.slides.renderer().then(setRenderer).catch(() => setRenderer('none')) }, [])

  const finish = async (id: number, text: string, warnings: string[] = []) => {
    await usePresentations.getState().load()
    await useMedia.getState().load()
    await usePresentations.getState().open(id)
    const op = useOperator.getState()
    const toService = useAddTarget.getState().target === 'service' && !!op.playlist && !op.playlistTrash
    if (toService) await op.addPresentationItem(id)
    setDone({ ok: true, text: toService ? `${text} It was also added to the service “${op.playlist?.name ?? ''}”.` : text, warnings })
  }
  const fail = (e: unknown) => setDone({ ok: false, text: (e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''), warnings: [] })

  const importFile = async () => {
    setDone(null)
    try {
      const chosen = await window.api.slides.choose()
      if (!chosen) return
      if (chosen.kind === 'ppt') { setDone({ ok: false, text: 'Old .ppt files cannot be read. Open it in PowerPoint and use File > Save As > PowerPoint Presentation (.pptx), or save it as a PDF, then import that.', warnings: [] }); return }
      cancelled.current = false
      const drawPdf = async (label: string) => {
        const data = await window.api.slides.pdfData()
        const pics: { assetId: number; name: string }[] = []
        await renderPdfPages(data, Math.min(Math.max(width, 1280), 2560), async (n, total, jpeg) => {
          setBusy(`${label} ${n} of ${total}…`)
          const r = await window.api.slides.savePicture(`${chosen.name} ${label.toLowerCase()} ${n}`, jpeg)
          pics.push({ assetId: r.asset.id, name: label })
        }, () => cancelled.current)
        if (pics.length === 0) throw new Error('Nothing was imported.')
        return pics
      }
      if (chosen.kind === 'pptx') {
        setBusy(opts.look === 'exact' ? (renderer === 'powerpoint' ? 'PowerPoint is drawing each slide…' : renderer === 'libreoffice' ? 'LibreOffice is drawing each slide…' : 'Reading the presentation…') : 'Reading the presentation…')
        const r = await window.api.slides.pptx(opts)
        const moves = opts.transitions === 'app' ? ' Slides change with the app’s transition.' : ' Slides keep PowerPoint’s transitions.'
        if (r.done) {
          const exact = r.renderer !== 'none'
          await finish(r.presentationId, `Imported “${r.title}”: ${r.slides} slide${r.slides === 1 ? '' : 's'}${exact ? `, each an exact picture drawn by ${r.renderer === 'powerpoint' ? 'PowerPoint' : 'LibreOffice'}.` : `${r.pictures ? `, ${r.pictures} new picture${r.pictures === 1 ? '' : 's'}` : ''}. The text and pictures can be edited.`}${moves}`, r.warnings)
          return
        }
        const pics = await drawPdf('Slide')
        const done = await window.api.slides.pptxFinish(pics.map((p) => p.assetId))
        await finish(done.presentationId, `Imported “${done.title}”: ${done.slides} slide${done.slides === 1 ? '' : 's'}, each an exact picture drawn by LibreOffice.${moves}`, done.warnings)
        return
      }
      setBusy('Opening the PDF…')
      const pics = await drawPdf('Page')
      const made = await window.api.presentations.create(slidesFromPictures(chosen.name, pics, newId))
      await finish(made.id, `Imported “${chosen.name}”: ${pics.length} page${pics.length === 1 ? '' : 's'}, each a picture of the page. PDF pages cannot be edited as text.`)
    } catch (e) { fail(e) } finally { setBusy(null) }
  }

  const importPhotos = async () => {
    setDone(null)
    try {
      setBusy('Choosing photos…')
      const r = await window.api.slides.pictures()
      if (!r) return
      if (r.assets.length === 0) throw new Error(r.problems[0] ?? 'None of those files could be used.')
      const title = `Slideshow – ${new Date().toLocaleDateString()}`
      const made = await window.api.presentations.create(slidesFromPictures(title, r.assets.map((a) => ({ assetId: a.id, name: a.nameForSlide })), newId, { advanceSec: seconds }))
      await finish(made.id, `Made “${title}” with ${r.assets.length} photo${r.assets.length === 1 ? '' : 's'}, in file-name order.${seconds ? ` Each moves on after ${seconds} seconds.` : ' Press Next to move on.'}`, r.problems)
    } catch (e) { fail(e) } finally { setBusy(null) }
  }

  return (
    <Modal title="Import slides" width={560} onClose={() => { cancelled.current = true; setDialog(null) }}>
      <div className="flex flex-col gap-4 text-xs text-muted">
        <section className="flex flex-col gap-2">
          <button className={btn} disabled={busy !== null} onClick={() => void importFile()}><FileUp size={18} aria-hidden /> <span className="text-left"><span className="block text-ink">PowerPoint or PDF file…</span><span className="block">A PDF becomes one picture per page. For a PowerPoint, choose below.</span></span></button>
          <fieldset className="flex flex-col gap-1.5 rounded-lg border border-line p-2.5">
            <legend className="px-1 text-ink">PowerPoint look</legend>
            <Choice name="look" checked={opts.look === 'exact'} onChange={() => pick({ look: 'exact' })} title="Exact copy (recommended)"
              text={renderer === 'powerpoint' ? 'PowerPoint on this computer draws each slide, so it looks exactly as designed: fonts, effects, charts and all. The words cannot be edited here.'
                : renderer === 'libreoffice' ? 'LibreOffice on this computer draws each slide as a picture, so the design stays intact. The words cannot be edited here.'
                  : renderer === 'none' ? 'Needs Microsoft PowerPoint or the free LibreOffice (libreoffice.org) on this computer. Neither was found, so the slides would be rebuilt as below.' : 'Checking for PowerPoint or LibreOffice…'} />
            <Choice name="look" checked={opts.look === 'editable'} onChange={() => pick({ look: 'editable' })} title="Editable"
              text="Rebuilds text boxes and pictures so you can change the words. Tables, charts, SmartArt and some effects are not brought across, so a slide may look different." />
          </fieldset>
          <fieldset className="flex flex-col gap-1.5 rounded-lg border border-line p-2.5">
            <legend className="px-1 text-ink">Transitions</legend>
            <Choice name="moves" checked={opts.transitions === 'app'} onChange={() => pick({ transitions: 'app' })} title="Quick (recommended)" text="Every slide changes with the app’s own transition (set at the bottom of the screen), so Next responds at once." />
            <Choice name="moves" checked={opts.transitions === 'powerpoint'} onChange={() => pick({ transitions: 'powerpoint' })} title="As in PowerPoint" text="Keeps each slide’s PowerPoint transition and its length (Morph and slow fades can take two seconds or more)." />
          </fieldset>
        </section>
        <section className="flex flex-col gap-2">
          <button className={btn} disabled={busy !== null} onClick={() => void importPhotos()}><Images size={18} aria-hidden /> <span className="text-left"><span className="block text-ink">Photos as a slideshow…</span><span className="block">Choose many photos at once; each gets its own slide, in file-name order.</span></span></button>
          <label className="flex items-center gap-2">Move on by itself after
            <input type="number" min={0} max={3600} value={seconds} aria-label="Seconds per photo" onChange={(e) => setSeconds(Math.max(0, Math.min(3600, Math.round(Number(e.target.value) || 0))))} className="w-20 rounded border border-line bg-base px-2 py-1 text-ink" />
            seconds (0 = only when you press Next)
          </label>
        </section>
        {busy && <p role="status" className="text-ink">{busy}{/ \d+ of \d+/.test(busy) && <button className="ml-3 text-warn underline" onClick={() => { cancelled.current = true }}>Stop</button>}</p>}
        {done && (
          <div role={done.ok ? 'status' : 'alert'} className={done.ok ? 'text-ok' : 'text-warn'}>
            <p>{done.text}</p>
            {done.warnings.length > 0 && <ul className="mt-1 list-disc pl-5 text-muted">{done.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>}
          </div>
        )}
        <div className="flex justify-end"><button className="rounded border border-line bg-raised px-3 py-2 hover:border-muted" onClick={() => { cancelled.current = true; setDialog(null) }}>{done?.ok ? 'Done' : 'Close'}</button></div>
      </div>
    </Modal>
  )
}

function Choice({ name, checked, onChange, title, text }: { name: string; checked: boolean; onChange: () => void; title: string; text: string }) {
  return (
    <label className={`flex cursor-pointer gap-2.5 rounded-md p-1.5 ${checked ? 'bg-raised' : 'hover:bg-raised/60'}`}>
      <input type="radio" name={name} checked={checked} onChange={onChange} className="mt-0.5" />
      <span><span className="block text-ink">{title}</span><span className="block">{text}</span></span>
    </label>
  )
}
