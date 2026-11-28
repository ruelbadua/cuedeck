import { useState } from 'react'
import { ArrowLeft, ArrowRight, Copy, ListMusic, Pencil, Plus, Trash2, X } from 'lucide-react'
import { arrangeSections, arrangementShort, MAX_ARRANGEMENTS, MAX_ORDER, sectionName, writtenOrder, type SongArrangement } from '@shared/arrangements'
import { sectionColor, colorVar } from '@shared/slideColors'
import type { SongFull } from '@shared/types'
import { askName } from './prompt'
import { confirmAsk } from './confirm'
import { useOperator } from './store'

const newId = (): string => `a${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`

/**
 * Song arrangements, above the slides in Songs: named orders of the sections ("Short", "Christmas"). Click a section below to add it
 * to the end, move or remove it in the order, and choose an arrangement for a service in the item's details. The song's own
 * sections are never changed.
 */
export function ArrangementBar({ song }: { song: SongFull }) {
  const editSong = useOperator((s) => s.editSong)
  const showInfo = useOperator((s) => s.showInfo)
  const list = song.arrangements ?? []
  const [openId, setOpenId] = useState<string | null>(list[0]?.id ?? null)
  const cur = list.find((a) => a.id === openId) ?? null
  const save = (next: SongArrangement[]) => editSong({ arrangements: next })
  const put = (a: SongArrangement) => save(list.map((x) => (x.id === a.id ? a : x)))
  const labels = [...new Set(song.sections.map(sectionName).filter(Boolean))]
  const create = async (from?: SongArrangement) => {
    if (list.length >= MAX_ARRANGEMENTS) return
    const name = await askName({ title: from ? 'Copy arrangement' : 'New arrangement', label: 'Name', initial: from ? `${from.name} (copy)` : list.length ? `Arrangement ${list.length + 1}` : 'Short', suggestions: ['Short', 'Full', 'Christmas', 'Acoustic', 'Youth', 'Communion'], confirm: 'Create' })
    if (!name) return
    const a: SongArrangement = { id: newId(), name: name.slice(0, 60), order: from ? [...from.order] : writtenOrder(song.sections) }
    save([...list, a]); setOpenId(a.id)
  }
  const rename = async (a: SongArrangement) => { const name = await askName({ title: 'Rename arrangement', label: 'Name', initial: a.name, confirm: 'Rename' }); if (name) put({ ...a, name: name.slice(0, 60) }) }
  const remove = async (a: SongArrangement) => {
    if (!(await confirmAsk(`Delete the arrangement “${a.name}”? Services that use it go back to the song as written.`, { danger: true, ok: 'Delete', title: 'Delete arrangement' }))) return
    save(list.filter((x) => x.id !== a.id)); setOpenId(list.find((x) => x.id !== a.id)?.id ?? null)
    showInfo(`Deleted “${a.name}”`)
  }
  const move = (i: number, d: -1 | 1) => { if (!cur) return; const o = [...cur.order]; const j = i + d; if (j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; put({ ...cur, order: o }) }
  const missing = cur ? cur.order.filter((l) => !labels.some((x) => x.toLowerCase() === l.toLowerCase())) : []
  const slideCount = cur ? arrangeSections(song.sections, cur.order).reduce((a, s) => a + s.slides.length, 0) : 0
  const chip = (label: string) => {
    const sec = song.sections.find((s) => sectionName(s).toLowerCase() === label.toLowerCase())
    const c = sec ? sectionColor(sec.kind, sec.label) : null
    return c ? { borderColor: colorVar(c), color: colorVar(c) } : undefined
  }
  return (
    <section aria-label="Arrangements" className="flex flex-col gap-2 rounded-2xl border border-line bg-panel/60 px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted"><ListMusic size={13} aria-hidden /> Arrangements</span>
        {list.map((a) => (
          <button key={a.id} onClick={() => setOpenId(a.id === openId ? null : a.id)} aria-pressed={a.id === openId}
            className={`h-7 rounded-full border px-3 text-xs ${a.id === openId ? 'border-preview bg-preview/15 font-semibold text-ink' : 'border-line text-muted hover:border-muted hover:text-ink'}`}>{a.name}</button>
        ))}
        <button onClick={() => void create()} disabled={list.length >= MAX_ARRANGEMENTS} className="flex h-7 items-center gap-1 rounded-full border border-dashed border-line px-2.5 text-xs text-muted hover:border-muted hover:text-ink disabled:opacity-40"><Plus size={12} aria-hidden /> New</button>
        {!list.length && <span className="text-[11px] text-muted">Save orders like “Short” or “Christmas”, then pick one per service.</span>}
      </div>
      {cur && (
        <div className="flex flex-col gap-2">
          <ol aria-label={`Order of ${cur.name}`} className="flex flex-wrap items-center gap-1.5">
            {cur.order.map((l, i) => (
              <li key={`${l}-${i}`} className="group flex h-7 items-center gap-0.5 rounded-lg border bg-base/60 pl-2 pr-0.5 text-xs font-semibold" style={chip(l) ?? { borderColor: 'rgb(var(--c-line))' }}>
                <span className={missing.includes(l) ? 'line-through opacity-60' : ''} title={missing.includes(l) ? 'This song has no section with that name now; it is skipped' : undefined}>{l}</span>
                <button aria-label={`Move ${l} earlier`} disabled={i === 0} onClick={() => move(i, -1)} className="grid h-5 w-5 place-items-center rounded text-muted opacity-0 hover:text-ink disabled:hidden group-hover:opacity-100"><ArrowLeft size={11} /></button>
                <button aria-label={`Move ${l} later`} disabled={i === cur.order.length - 1} onClick={() => move(i, 1)} className="grid h-5 w-5 place-items-center rounded text-muted opacity-0 hover:text-ink disabled:hidden group-hover:opacity-100"><ArrowRight size={11} /></button>
                <button aria-label={`Take ${l} out`} onClick={() => put({ ...cur, order: cur.order.filter((_, k) => k !== i) })} className="grid h-5 w-5 place-items-center rounded text-muted hover:text-live"><X size={11} /></button>
              </li>
            ))}
            {cur.order.length === 0 && <li className="text-xs text-muted">Empty: click the sections below to build the order.</li>}
          </ol>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
            <span>Add:</span>
            {labels.map((l) => <button key={l} disabled={cur.order.length >= MAX_ORDER} onClick={() => put({ ...cur, order: [...cur.order, l] })} className="h-6 rounded-md border px-2 font-semibold hover:bg-raised" style={chip(l) ?? { borderColor: 'rgb(var(--c-line))' }}>+ {l}</button>)}
            <span className="ml-auto font-mono">{arrangementShort(cur.order)}</span>
            <span>· {slideCount} slide{slideCount === 1 ? '' : 's'}</span>
            <button onClick={() => void rename(cur)} aria-label="Rename arrangement" title="Rename" className="grid h-6 w-6 place-items-center rounded-md hover:bg-raised hover:text-ink"><Pencil size={12} /></button>
            <button onClick={() => void create(cur)} aria-label="Copy arrangement" title="Copy" className="grid h-6 w-6 place-items-center rounded-md hover:bg-raised hover:text-ink"><Copy size={12} /></button>
            <button onClick={() => void remove(cur)} aria-label="Delete arrangement" title="Delete" className="grid h-6 w-6 place-items-center rounded-md hover:bg-raised hover:text-live"><Trash2 size={12} /></button>
          </div>
        </div>
      )}
    </section>
  )
}
