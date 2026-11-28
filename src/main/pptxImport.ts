import type { FontLibrary } from './fontLibrary'
import type { Fill } from '@shared/design'
import { randomUUID } from 'crypto'
import { promises as fs } from 'fs'
import { basename, extname, join } from 'path'
import { unzipSync } from 'fflate'
import type { SqlDb } from './migrate'
import { importFile, type MediaDirs } from './mediaFiles'
import { createPresentation } from './presentationRepo'
import { readPptx, type ImportedDeck } from '@shared/pptx'
import { pictureDeckInput, type PptxImportOptions, type PptxImportResult } from '@shared/importSlides'
import { DEFAULT_FORMAT } from '@shared/format'
import { parsePresentationInput, MAX_SLIDE_ELEMENTS } from '@shared/validate'
import type { PresentationInput, PresSlide, SlideElement } from '@shared/types'

const MAX_FILE = 400 * 1024 * 1024
const MAX_ENTRIES = 8000
const MAX_ENTRY = 150 * 1024 * 1024
const MAX_TOTAL = 1024 * 1024 * 1024


/** Unzips only what a deck needs, refusing files that would expand to something unreasonable (a "zip bomb"). */
export function unzipDeck(data: Uint8Array): Map<string, Uint8Array> {
  let count = 0, total = 0
  const out = unzipSync(data, {
    filter: (f) => {
      if (++count > MAX_ENTRIES) throw new Error('This file has too many parts to be a normal presentation.')
      if (!/^(ppt\/.+|docProps\/core\.xml)$/.test(f.name) || f.name.endsWith('/')) return false
      if (f.originalSize > MAX_ENTRY) throw new Error('This presentation holds a part that is too large to open.')
      total += f.originalSize
      if (total > MAX_TOTAL) throw new Error('This presentation is too large to open.')
      return true
    }
  })
  return new Map(Object.entries(out))
}

/** Opens a .pptx file and reads its slides (with safety limits on size). */
export async function readDeckFile(path: string): Promise<{ files: Map<string, Uint8Array>; deck: ImportedDeck }> {
  const stat = await fs.stat(path)
  if (stat.size > MAX_FILE) throw new Error('This file is larger than the app will open (400 MB).')
  let files: Map<string, Uint8Array>
  try { files = unzipDeck(new Uint8Array(await fs.readFile(path))) } catch (e) {
    if (e instanceof Error && /too (many|large)|too large/.test(e.message)) throw e
    throw new Error('This file could not be opened as a PowerPoint (.pptx) presentation. If it is an old .ppt file, open it in PowerPoint and use Save As > PowerPoint Presentation (.pptx).')
  }
  return { files, deck: readPptx(files, basename(path, extname(path))) }
}

/** Saves pictures of the slides into the media library and makes a presentation of them, one picture per slide. */
export async function importSlidePictures(db: SqlDb, dirs: MediaDirs, deck: ImportedDeck, pictures: string[], o: PptxImportOptions): Promise<PptxImportResult> {
  const ids: number[] = []
  let added = 0, reused = 0
  for (const p of pictures) {
    const r = await importFile(db, dirs, p, true)
    ids.push(r.asset.id)
    if (r.duplicateOf) reused++; else added++
  }
  return createPictureDeck(db, deck, ids, o, added, reused)
}

export function createPictureDeck(db: SqlDb, deck: ImportedDeck, assetIds: number[], o: PptxImportOptions, added = assetIds.length, reused = 0): PptxImportResult {
  if (assetIds.length === 0) throw new Error('No slides were drawn.')
  const ok = parsePresentationInput(pictureDeckInput(deck.title, deck.slides, assetIds, o, () => randomUUID().slice(0, 12)))
  if (!ok.ok) throw new Error(`The slides could not be created: ${ok.error}`)
  const made = createPresentation(db, ok.value)
  const warnings: string[] = []
  if (deck.slides.length !== assetIds.length) warnings.push(`The file has ${deck.slides.length} slides but ${assetIds.length} were drawn (hidden slides may have been left out), so speaker notes were not brought across.`)
  return { presentationId: made.id, title: made.title, slides: assetIds.length, pictures: added, picturesAlreadyHere: reused, warnings }
}

export async function importPptx(db: SqlDb, dirs: MediaDirs, path: string, tmpDir: string, fonts?: FontLibrary, o: PptxImportOptions = { look: 'editable', transitions: 'powerpoint' }): Promise<PptxImportResult> {
  const { files, deck } = await readDeckFile(path)
  if (o.transitions === 'app') for (const s of deck.slides) s.transition = null

  // The deck's fonts: ones this computer may not have are fetched from Google Fonts once, so the slides look as designed.
  if (fonts && deck.fonts?.length) {
    try {
      const r = await fonts.ensure(deck.fonts)
      if (r.missing.length) deck.warnings.push(`The font${r.missing.length === 1 ? '' : 's'} ${r.missing.map((f) => `“${f}”`).join(', ')} could not be added (not on Google Fonts, or no internet). If ${r.missing.length === 1 ? 'it is' : 'they are'} not installed on this computer, a standard font is used instead.`)
    } catch { /* the slides still import with standard fonts */ }
  }

  // Save each picture into the media library (the same picture is never added twice).
  const ids = new Map<string, number>()
  let added = 0, reused = 0
  await fs.mkdir(tmpDir, { recursive: true })
  for (const [i, m] of deck.media.entries()) {
    const bytes = files.get(m)
    if (!bytes) continue
    const tmp = join(tmpDir, `${deck.title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').trim().slice(0, 60) || 'Slides'} picture ${i + 1}${extname(m).toLowerCase()}`)
    try {
      await fs.writeFile(tmp, bytes)
      const r = await importFile(db, dirs, tmp, true)
      ids.set(m, r.asset.id)
      if (r.duplicateOf) reused++; else added++
    } catch (e) {
      deck.warnings.push(`A picture could not be used: ${(e as Error).message}`)
    } finally { await fs.rm(tmp, { force: true }) }
  }

  const newId = (): string => randomUUID().slice(0, 12)
  const slides: PresSlide[] = deck.slides.map((s) => {
    const elements: SlideElement[] = s.elements.flatMap((e): SlideElement[] => {
      const fx = e.fx ? { fx: e.fx } : {}
      if (e.kind === 'image') {
        const assetId = e.media ? ids.get(e.media) : undefined
        return assetId === undefined ? [] : [{ id: newId(), kind: 'image', x: e.x, y: e.y, w: e.w, h: e.h, text: '', format: null, assetId, fit: e.fit ?? 'contain', ...(e.crop ? { crop: e.crop } : {}), animation: e.anim ?? null, ...fx }]
      }
      if (e.kind === 'shape' && e.fill) {
        const f = e.fill
        let fill: Fill
        if (f.type === 'image') {
          const assetId = ids.get(f.media)
          if (assetId === undefined) return []
          fill = { type: 'image', assetId, fit: f.fit }
        } else fill = f
        return [{ id: newId(), kind: 'shape', x: e.x, y: e.y, w: e.w, h: e.h, text: '', format: null, assetId: null, fit: 'cover', shape: e.shape ?? 'rect', fill, animation: e.anim ?? null, ...fx }]
      }
      if (e.kind === 'shape') return []
      return [{ id: newId(), kind: 'text', x: e.x, y: e.y, w: e.w, h: e.h, text: e.text.slice(0, 4000), format: e.format, assetId: null, fit: 'contain', animation: e.anim ?? null, ...fx }]
    })
    if (elements.length > MAX_SLIDE_ELEMENTS) {
      // Keep the top of the stack (the slide's own content); the bottom is the layout's decoration.
      deck.warnings.push(`${s.name} has more than ${MAX_SLIDE_ELEMENTS} objects; the ${elements.length - MAX_SLIDE_ELEMENTS} at the back were left out.`)
      elements.splice(0, elements.length - MAX_SLIDE_ELEMENTS)
    }
    const bgId = s.backgroundMedia ? ids.get(s.backgroundMedia) : undefined
    return {
      id: newId(), name: s.name, background: s.background, media: bgId !== undefined ? { assetId: bgId, kind: 'image', dim: 0, fit: 'cover' } : null,
      elements, playback: null, notes: s.notes.slice(0, 2000), advanceSec: s.advanceSec ?? null, transition: s.transition ?? null
    }
  })
  const input: PresentationInput = { title: deck.title.slice(0, 120), category: 'powerpoint', isTemplate: false, background: '#ffffff', backgroundMedia: null, format: { ...DEFAULT_FORMAT }, slides }
  const ok = parsePresentationInput(input)
  if (!ok.ok) throw new Error(`The slides could not be created: ${ok.error}`)
  const made = createPresentation(db, ok.value)
  return { presentationId: made.id, title: made.title, slides: slides.length, pictures: added, picturesAlreadyHere: reused, warnings: deck.warnings }
}
