import { useEffect, useState } from 'react'
import { Film, Image as ImageIcon, Search } from 'lucide-react'
import { PEXELS_API_PAGE, PEXELS_SITE, isPlausibleKey, type PexelsItem, type PexelsKind, type PexelsStatus } from '@shared/pexels'
import type { MediaAsset } from '@shared/types'
import { Modal } from './Panels'
import { useMedia } from './mediaStore'

const field = 'rounded border border-line bg-base px-2 py-1.5 text-sm text-ink'
const btn = 'flex items-center justify-center gap-1.5 rounded border border-line bg-raised px-3 py-2 text-xs hover:border-muted disabled:opacity-45'
const primary = 'rounded bg-preview px-4 py-2 text-xs font-semibold text-onaccent disabled:opacity-45'
const link = 'text-preview underline hover:text-ink'

const mmss = (s: number): string => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`

/**
 * Free photos and videos from Pexels. A picture can be saved to the library (it then appears under Backgrounds) or, when this
 * panel is opened from a background chooser, used straight away. The key is kept by the main process; this screen never holds it.
 */
export function StockDialog({ onUse, onClose }: { onUse?: (asset: MediaAsset) => void; onClose: () => void }) {
  const savePexels = useMedia((s) => s.savePexels)
  const [status, setStatus] = useState<PexelsStatus | null>(null)
  const [changingKey, setChangingKey] = useState(false)
  const [keyText, setKeyText] = useState('')
  const [kind, setKind] = useState<PexelsKind>('photo')
  const [query, setQuery] = useState('')
  const [items, setItems] = useState<PexelsItem[]>([])
  const [searched, setSearched] = useState<{ kind: PexelsKind; query: string } | null>(null)
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [remaining, setRemaining] = useState<number | null>(null)
  const [selected, setSelected] = useState<PexelsItem | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => { void window.api.pexels.status().then(setStatus).catch(() => setStatus({ hasKey: false, keyCanBeStored: false })) }, [])

  const saveKey = async () => {
    if (!isPlausibleKey(keyText)) { setMsg({ ok: false, text: 'That does not look like a Pexels key. It is a long string of letters and numbers, shown on your Pexels API page.' }); return }
    try { setStatus(await window.api.pexels.setKey(keyText.trim())); setKeyText(''); setChangingKey(false); setMsg(null) } catch (e) { setMsg({ ok: false, text: (e as Error).message }) }
  }
  const forgetKey = async () => { setStatus(await window.api.pexels.setKey(null)); setItems([]); setSelected(null); setSearched(null); setChangingKey(false) }

  const search = async (k: PexelsKind, q: string, p: number) => {
    if (!q.trim()) return
    setBusy('Searching…'); setMsg(null)
    const r = await window.api.pexels.search({ kind: k, query: q.trim(), page: p })
    setBusy(null)
    if (!r.ok) { setMsg({ ok: false, text: r.error }); return }
    setItems((old) => (p === 1 ? r.value.items : [...old, ...r.value.items]))
    setSearched({ kind: k, query: q.trim() }); setPage(p); setHasMore(r.value.hasMore); setRemaining(r.value.remaining)
    if (p === 1) setSelected(null)
    if (r.value.items.length === 0) setMsg({ ok: true, text: `Nothing found for “${q.trim()}”. Try a simpler word, like “sunrise” or “clouds”.` })
  }

  const save = async (use: boolean) => {
    if (!selected) return
    setBusy(selected.kind === 'video' ? 'Downloading the video…' : 'Downloading…'); setMsg(null)
    const asset = await savePexels({ kind: selected.kind, id: selected.id })
    setBusy(null)
    if (!asset) return
    if (use && onUse) { onUse(asset); onClose(); return }
    setMsg({ ok: true, text: `Saved to your library under Backgrounds as “${asset.name}”.` })
  }

  const needKey = status !== null && (!status.hasKey || changingKey)
  return (
    <Modal title="Stock photos and videos (Pexels)" width={940} onClose={onClose}>
      <div className="flex max-h-[78vh] flex-col gap-3 text-xs text-muted">
        {status === null ? <p role="status">Loading…</p> : needKey ? (
          <section className="flex flex-col gap-3 rounded border border-line p-4" aria-label="Pexels key">
            <h3 className="text-sm font-semibold text-ink">Connect to Pexels (free, one time)</h3>
            <p>Pexels lets apps search its free photos and videos with a personal key. It is free and takes about a minute:</p>
            <ol className="list-decimal pl-5">
              <li>Open the Pexels API page and sign in or create a free account. <button className={link} onClick={() => void window.api.pexels.openPage(PEXELS_API_PAGE)}>Open the Pexels API page</button></li>
              <li>Request a key. Pexels shows it to you right away.</li>
              <li>Paste it here.</li>
            </ol>
            <div className="flex flex-wrap items-center gap-2">
              <input type="password" autoComplete="off" spellCheck={false} aria-label="Pexels key" value={keyText} onChange={(e) => setKeyText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void saveKey() }} placeholder="Paste your Pexels key" className={`${field} w-96`} />
              <button className={primary} disabled={!keyText.trim()} onClick={() => void saveKey()}>Save key</button>
              {changingKey && <button className={btn} onClick={() => { setChangingKey(false); setKeyText(''); setMsg(null) }}>Cancel</button>}
              {status.hasKey && <button className={`${btn} hover:border-live`} onClick={() => void forgetKey()}>Forget the saved key</button>}
            </div>
            <p>{status.keyCanBeStored ? 'The key is stored encrypted on this computer, in the same way as the streaming key. It is never shown again and never sent anywhere except to Pexels.' : 'This computer cannot store the key securely, so it is kept only until you close the app, and you will need to paste it again next time.'}</p>
          </section>
        ) : (
          <>
            <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); void search(kind, query, 1) }}>
              <div role="group" aria-label="What to search" className="flex overflow-hidden rounded border border-line">
                <button type="button" aria-pressed={kind === 'photo'} onClick={() => setKind('photo')} className={`flex items-center gap-1.5 px-3 py-2 ${kind === 'photo' ? 'bg-preview/20 text-ink' : 'bg-raised'}`}><ImageIcon size={14} /> Photos</button>
                <button type="button" aria-pressed={kind === 'video'} onClick={() => setKind('video')} className={`flex items-center gap-1.5 px-3 py-2 ${kind === 'video' ? 'bg-preview/20 text-ink' : 'bg-raised'}`}><Film size={14} /> Videos</button>
              </div>
              <label className="flex min-w-[240px] flex-1 items-center gap-2 rounded border border-line bg-base px-3 py-2 text-sm">
                <Search size={14} aria-hidden />
                <input autoFocus value={query} maxLength={100} onChange={(e) => setQuery(e.target.value)} placeholder="Search, like sunrise, clouds, mountains or candles" aria-label="Search Pexels" className="min-w-0 flex-1 bg-transparent text-ink outline-none" />
              </label>
              <button type="submit" className={primary} disabled={!query.trim() || busy !== null}>Search</button>
              <button type="button" className={btn} onClick={() => { setChangingKey(true); setMsg(null) }}>Change key…</button>
            </form>
            <p>Landscape results only, so they fill the screen. Videos are chosen at about 1080p and play silently behind your words.</p>

            <ul aria-label="Results" className="grid max-h-[46vh] grid-cols-4 gap-2 overflow-auto pr-1">
              {items.map((it) => {
                const on = selected?.id === it.id && selected.kind === it.kind
                return (
                  <li key={`${it.kind}:${it.id}`}>
                    <button type="button" aria-pressed={on} onClick={() => setSelected(it)} onDoubleClick={() => { setSelected(it); }}
                      className={`relative block w-full overflow-hidden rounded border-2 text-left ${on ? 'border-preview' : 'border-transparent hover:border-muted'}`}
                      aria-label={`${it.kind === 'video' ? 'Video' : 'Photo'} by ${it.creator}${it.alt ? `: ${it.alt}` : ''}`}>
                      {it.thumb ? <img src={it.thumb} alt="" className="aspect-video w-full object-cover" draggable={false} /> : <div className="grid aspect-video w-full place-items-center bg-base text-muted">No preview</div>}
                      {it.durationSec !== null && <span className="absolute right-1 top-1 rounded bg-black/70 px-1.5 py-0.5 text-[10px] text-white">{mmss(it.durationSec)}</span>}
                      <span className="block truncate bg-panel px-2 py-1">{it.creator}</span>
                    </button>
                  </li>
                )
              })}
              {items.length === 0 && !busy && !msg && <li className="col-span-4 py-8 text-center">Type what you are looking for and press Search.</li>}
            </ul>
            {hasMore && searched && <div className="flex justify-center"><button className={btn} disabled={busy !== null} onClick={() => void search(searched.kind, searched.query, page + 1)}>Show more</button></div>}

            <div className="flex flex-wrap items-center gap-2 rounded border border-line p-2">
              <span className="min-w-0 flex-1 truncate text-ink">{selected ? `${selected.kind === 'video' ? 'Video' : 'Photo'} by ${selected.creator}` : 'Choose a result'}</span>
              {selected && <button className={link} onClick={() => void window.api.pexels.openPage(selected.pageUrl)}>View on Pexels</button>}
              <button className={btn} disabled={!selected || busy !== null} onClick={() => void save(false)}>Save to library</button>
              {onUse && <button className={primary} disabled={!selected || busy !== null} onClick={() => void save(true)}>Use as background</button>}
            </div>
          </>
        )}
        {busy && <p role="status" className="text-ink">{busy}</p>}
        {msg && <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'text-ok' : 'text-warn'}>{msg.text}</p>}
        <footer className="flex flex-wrap items-center gap-3 border-t border-line pt-2">
          <span>Photos and videos provided by <button className={link} onClick={() => void window.api.pexels.openPage(PEXELS_SITE)}>Pexels</button>. Free to use; credit stays in each file’s name.</span>
          {remaining !== null && <span className="ml-auto">{remaining.toLocaleString()} searches left this month</span>}
          <button className={`${btn} ${remaining === null ? 'ml-auto' : ''}`} onClick={onClose}>Close</button>
        </footer>
      </div>
    </Modal>
  )
}
