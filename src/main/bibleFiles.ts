import { randomUUID } from 'crypto'
import { dialog, type BrowserWindow } from 'electron'
import { promises as fs } from 'fs'
import { basename } from 'path'
import type { SqlDb } from './migrate'
import { getTranslation, importBible } from './bibleRepo'
import { bookCount, parseBibleFile, parseNativeBible, validateMeta, type ParsedBible } from '@shared/bibleImport'
import { SAMPLE_BIBLE } from '@shared/bibleSample'
import type { BibleImportMeta, BibleImportPreview, BibleTranslation } from '@shared/types'

const MAX_BYTES = 60 * 1024 * 1024
let pending: { token: string; parsed: ParsedBible } | null = null

/** Reads and checks a Bible file. Nothing is installed until the operator confirms. */
export async function previewBibleFile(win: BrowserWindow): Promise<BibleImportPreview | null> {
  const r = await dialog.showOpenDialog(win, {
    title: 'Import a Bible translation', properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Bible files (.json, .xml, .osis, .usfx, .usfm, .txt)', extensions: ['json', 'xml', 'osis', 'usfx', 'xmm', 'usfm', 'sfm', 'ptx', 'txt', 'tsv'] }, { name: 'All files', extensions: ['*'] }]
  })
  if (r.canceled || r.filePaths.length === 0) return null
  // USFM comes one book per file, so several can be chosen together; every other format is one file.
  const usfm = r.filePaths.every((p) => /\.(usfm|sfm|ptx)$/i.test(p))
  if (r.filePaths.length > 1 && !usfm) throw new Error('Choose one Bible file, or several USFM book files (.usfm) of the same translation.')
  let total = 0
  const texts: string[] = []
  for (const path of r.filePaths.slice(0, 120)) {
    total += (await fs.stat(path)).size
    if (total > MAX_BYTES) throw new Error('The files are larger than 60 MB, which is more than any Bible text.')
    texts.push(await fs.readFile(path, 'utf8'))
  }
  const parsed = parseBibleFile(basename(r.filePaths[0]), texts.join('\n'))
  pending = { token: randomUUID(), parsed }
  return {
    token: pending.token, meta: parsed.meta, verseCount: parsed.verses.length, bookCount: bookCount(parsed.verses),
    warnings: parsed.warnings, needsMeta: parsed.needsMeta
  }
}

export function cancelBibleImport(): void { pending = null }

export async function commitBibleImport(db: SqlDb, token: string, meta: BibleImportMeta, rightsConfirmed: boolean): Promise<BibleTranslation> {
  if (!pending || pending.token !== token) throw new Error('That import is no longer available. Choose the file again.')
  if (!rightsConfirmed) throw new Error('Please confirm that you have the right to use this translation.')
  const problem = validateMeta(meta)
  if (problem) throw new Error(problem)
  const { verses } = pending.parsed
  pending = null
  return importBible(db, meta, verses)
}

/** The small King James sample used for testing (see bibleSample.ts for its status). */
export async function addSampleBible(db: SqlDb): Promise<BibleTranslation> {
  const parsed = parseNativeBible(JSON.stringify(SAMPLE_BIBLE))
  return getTranslation(db, parsed.meta.abbreviation) ?? importBible(db, parsed.meta, parsed.verses)
}
