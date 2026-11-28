import { useEffect, useState } from 'react'
import { create } from 'zustand'
import { ImageIcon } from 'lucide-react'
import type { BackgroundMedia, SongFull, SongInput } from '@shared/types'
import { BackgroundPicker } from './BackgroundPicker'
import { Modal } from './Panels'
import { useOperator } from './store'

interface Ask { title: string; what: string; initial: BackgroundMedia | null; resolve: (m: BackgroundMedia | null | undefined) => void }
const useAsk = create<{ ask: Ask | null }>(() => ({ ask: null }))

/**
 * Asks for one background (a picture, a video or a motion loop, with how much to darken it) for several things at once.
 * Resolves the background, null for "no background", or undefined when cancelled.
 */
export function askBackground(o: { title: string; what: string; initial?: BackgroundMedia | null }): Promise<BackgroundMedia | null | undefined> {
  return new Promise((resolve) => {
    useAsk.getState().ask?.resolve(undefined)
    useAsk.setState({ ask: { title: o.title, what: o.what, initial: o.initial ?? null, resolve } })
  })
}

export function BulkBackgroundHost() {
  const ask = useAsk((s) => s.ask)
  const [media, setMedia] = useState<BackgroundMedia | null>(null)
  useEffect(() => { if (ask) setMedia(ask.initial) }, [ask])
  if (!ask) return null
  const done = (v: BackgroundMedia | null | undefined) => { useAsk.setState({ ask: null }); ask.resolve(v) }
  return (
    <Modal title={ask.title} width={560} onClose={() => done(undefined)}>
      <div className="flex flex-col gap-4">
        <p className="flex items-start gap-2 text-sm text-muted"><ImageIcon size={16} aria-hidden className="mt-0.5 shrink-0 text-preview" /><span>{ask.what}</span></p>
        <BackgroundPicker value={media} onChange={setMedia} />
        <div className="flex flex-wrap justify-end gap-2">
          <button className="mr-auto rounded-lg border border-line bg-raised px-3 py-2 text-xs text-ink hover:border-muted" onClick={() => done(null)} title="Take the background away again">Remove background</button>
          <button className="rounded-lg border border-line bg-raised px-3 py-2 text-xs text-ink hover:border-muted" onClick={() => done(undefined)}>Cancel</button>
          <button className="rounded-lg bg-preview px-4 py-2 text-xs font-semibold text-onaccent disabled:opacity-45" disabled={!media} onClick={() => done(media)}>Apply</button>
        </div>
      </div>
    </Modal>
  )
}

/** A saved song as what saving needs (everything but its id and dates). */
const inputOf = (s: SongFull): SongInput => {
  const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = s as SongFull & Record<string, unknown>
  return rest as unknown as SongInput
}

/** Gives several songs in the library the same background (every slide without its own picture shows it). */
export async function setSongsBackground(ids: number[]): Promise<void> {
  const m = await askBackground({ title: `Background for ${ids.length} song${ids.length === 1 ? '' : 's'}`, what: 'Every slide of these songs shows this background, wherever the songs are used. A slide that has its own picture keeps it.' })
  if (m === undefined) return
  const s = useOperator.getState()
  let done = 0
  for (const id of ids) {
    try {
      const full = await window.api.songs.get(id)
      if (!full) continue
      await window.api.songs.save(id, { ...inputOf(full), backgroundMedia: m })
      done++
    } catch (e) { s.setNotice(`Could not change “${id}”: ${(e as Error).message}`) }
  }
  await s.loadSongs()
  const open = useOperator.getState().song
  if (open && ids.includes(open.id)) await useOperator.getState().openSong(open.id)
  if (done) s.showInfo(m ? `Background set on ${done} song${done === 1 ? '' : 's'}` : `Background removed from ${done} song${done === 1 ? '' : 's'}`)
}

/** Gives several service items the same background, for this service only. */
export async function setItemsBackgroundAsk(ids: number[]): Promise<void> {
  const m = await askBackground({ title: `Background for ${ids.length} item${ids.length === 1 ? '' : 's'}`, what: 'Every slide of the picked songs, Scripture, presentations and text slides shows this background in this service. The songs and presentations in your library are not changed.' })
  if (m === undefined) return
  await useOperator.getState().setItemsBackground(ids, m)
}
