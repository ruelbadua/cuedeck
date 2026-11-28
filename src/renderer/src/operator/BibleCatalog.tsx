import { useEffect, useState } from 'react'
import { BookOpen, Check, Download, Globe, Search } from 'lucide-react'
import { catalogByLanguage } from '@shared/bibleCatalog'
import { Modal } from './Panels'
import { useBible } from './bibleStore'
import { useOperator } from './store'

/**
 * Download a Bible: public-domain translations in 16 languages, installed with one click (about 4–5 MB each, once). Translations
 * under copyright (NIV, ESV, NKJV…) are not offered: import those from a file you are licensed to use.
 */
export function BibleCatalogDialog({ onClose }: { onClose: () => void }) {
  const translations = useBible((s) => s.translations)
  const [q, setQ] = useState('')
  const [progress, setProgress] = useState<{ id: string; pct: number } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => window.api.bible.onInstallProgress?.((p) => setProgress(p)), [])
  const have = new Set(translations.map((t) => t.abbreviation.toUpperCase()))
  const groups = catalogByLanguage().map((g) => ({ ...g, bibles: g.bibles.filter((b) => !q.trim() || `${b.name} ${b.abbreviation} ${g.name} ${b.year}`.toLowerCase().includes(q.trim().toLowerCase())) })).filter((g) => g.bibles.length)
  const install = async (id: string, name: string) => {
    setBusy(id); setError(null)
    try {
      const t = await window.api.bible.install(id)
      await useBible.getState().load()
      await useBible.getState().selectTranslation(t.abbreviation)
      useOperator.getState().showInfo(`${name} is installed`)
    } catch (e) { setError((e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')) } finally { setBusy(null) }
  }
  return (
    <Modal title="Download a Bible" width={680} onClose={onClose}>
      <div className="flex flex-col gap-3">
        <p className="text-xs text-muted">Free, public-domain translations, ready in a few seconds. Each is downloaded once and then works without the internet. Copyrighted translations (NIV, ESV, NKJV…) are not offered here; use Import translation… with a file you are licensed to use.</p>
        <label className="flex items-center gap-2 rounded-lg border border-line bg-base px-3 py-2 text-sm focus-within:border-preview">
          <Search size={15} aria-hidden className="text-muted" />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a language or translation" aria-label="Find a language or translation" className="min-w-0 flex-1 bg-transparent text-ink outline-none placeholder:text-muted" />
        </label>
        {error && <p role="alert" className="rounded-lg border border-live/40 bg-live/10 px-3 py-2 text-xs text-live">{error}</p>}
        <div className="flex max-h-[min(460px,60vh)] flex-col gap-3 overflow-y-auto pr-1">
          {groups.map((g) => (
            <section key={g.language} aria-label={g.name}>
              <h3 className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted"><Globe size={12} aria-hidden /> {g.name}</h3>
              <ul className="grid grid-cols-2 gap-2">
                {g.bibles.map((b) => {
                  const installed = have.has(b.abbreviation.toUpperCase())
                  const going = busy === b.id
                  const pct = progress?.id === b.id ? progress.pct : 0
                  return (
                    <li key={b.id} className={`relative flex items-center gap-3 overflow-hidden rounded-xl border px-3 py-2.5 ${installed ? 'border-ok/40 bg-ok/5' : 'border-line bg-panel'}`}>
                      {going && <span aria-hidden className="absolute inset-y-0 left-0 bg-preview/15 transition-[width] duration-300" style={{ width: `${Math.max(4, pct)}%` }} />}
                      <span className="relative grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-raised text-muted"><BookOpen size={16} aria-hidden /></span>
                      <span className="relative min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-ink">{b.name}</span>
                        <span className="block truncate text-[11px] text-muted">{b.abbreviation} · {b.year}{b.testaments === 'nt' ? ' · New Testament' : ''}</span>
                      </span>
                      {installed
                        ? <span className="relative flex items-center gap-1 text-xs font-semibold text-ok"><Check size={14} aria-hidden /> Installed</span>
                        : <button disabled={busy !== null} onClick={() => void install(b.id, b.name)} aria-label={`Download ${b.name}`}
                            className="relative flex h-8 items-center gap-1.5 rounded-lg bg-preview px-3 text-xs font-semibold text-onaccent disabled:opacity-40">{going ? `${pct}%` : <><Download size={13} aria-hidden /> Get</>}</button>}
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
          {groups.length === 0 && <p className="py-6 text-center text-sm text-muted">Nothing matches “{q}”.</p>}
        </div>
      </div>
    </Modal>
  )
}
