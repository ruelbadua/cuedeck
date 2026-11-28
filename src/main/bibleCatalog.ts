import { net } from 'electron'
import type { SqlDb } from './migrate'
import { getTranslation, importBible } from './bibleRepo'
import { parseBibleFile } from '@shared/bibleImport'
import { BIBLE_CATALOG, catalogMeta, catalogUrl, CATALOG_HOST } from '@shared/bibleCatalog'
import type { BibleTranslation } from '@shared/types'

const MAX_BYTES = 40 * 1024 * 1024

export type Fetcher = (url: string) => Promise<{ ok: boolean; status: number; headers: { get(n: string): string | null }; body: ReadableStream<Uint8Array> | null; text(): Promise<string> }>

/**
 * Downloads one translation from the catalogue and adds it. Only catalogue entries can be fetched (never an address from the page),
 * from one host, with a size limit; the text is read by the same importer as a file you choose yourself. Progress goes from 0 to 1.
 */
export async function installCatalogBible(db: SqlDb, id: string, onProgress?: (p: number) => void, fetcher: Fetcher = (u) => net.fetch(u) as never): Promise<BibleTranslation> {
  const b = BIBLE_CATALOG.find((x) => x.id === id)
  if (!b) throw new Error('That Bible is not in the list.')
  const have = getTranslation(db, b.abbreviation)
  if (have) return have
  const url = catalogUrl(b.file)
  if (new URL(url).host !== CATALOG_HOST) throw new Error('Invalid address.')
  let res
  try { res = await fetcher(url) } catch { throw new Error('Could not reach the Bible download. Check the internet connection and try again.') }
  if (!res.ok) throw new Error(`The download failed (${res.status}). Try again later.`)
  const total = Number(res.headers.get('content-length') ?? 0)
  if (total > MAX_BYTES) throw new Error('This download is larger than expected, so it was stopped.')
  let text: string
  if (res.body) {
    const reader = res.body.getReader()
    const parts: Uint8Array[] = []
    let got = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      got += value.length
      if (got > MAX_BYTES) { await reader.cancel(); throw new Error('This download is larger than expected, so it was stopped.') }
      parts.push(value)
      if (total) onProgress?.(Math.min(0.95, (got / total) * 0.95))
    }
    const all = new Uint8Array(got)
    let at = 0
    for (const p of parts) { all.set(p, at); at += p.length }
    text = new TextDecoder('utf-8').decode(all)
  } else text = await res.text()
  const parsed = parseBibleFile(b.file, text)
  if (parsed.verses.length < 5000) throw new Error('The downloaded text looks incomplete, so it was not added. Try again later.')
  const t = await importBible(db, catalogMeta(b), parsed.verses)
  onProgress?.(1)
  return t
}
