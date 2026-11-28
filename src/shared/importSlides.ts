import { DEFAULT_FORMAT } from './format'
import type { PresentationInput, PresSlide, SlideElement } from './types'
import type { SlideTransition } from './animation'

export interface PptxImportResult { presentationId: number; title: string; slides: number; pictures: number; picturesAlreadyHere: number; warnings: string[] }

export interface PictureRef { assetId: number; name: string }

/** One full-screen picture per slide: a PDF's pages, or a folder of photos shown as a slideshow. */
export function slidesFromPictures(title: string, pictures: PictureRef[], newId: () => string, opts: { advanceSec?: number | null } = {}): PresentationInput {
  const slides: PresSlide[] = pictures.map((p, i) => {
    const el: SlideElement = { id: newId(), kind: 'image', x: 0, y: 0, w: 100, h: 100, text: '', format: null, assetId: p.assetId, fit: 'contain' }
    return {
      id: newId(), name: pictures.length > 1 ? `${p.name || 'Slide'} ${i + 1}`.slice(0, 80) : (p.name || 'Slide').slice(0, 80), background: null, media: null,
      elements: [el], playback: null, notes: '', advanceSec: opts.advanceSec && opts.advanceSec >= 1 ? Math.min(3600, Math.round(opts.advanceSec)) : null
    }
  })
  return { title: title.trim().slice(0, 120) || 'Imported slides', category: 'other', isTemplate: false, background: '#000000', backgroundMedia: null, format: { ...DEFAULT_FORMAT }, slides }
}

/** How an imported PowerPoint should look and move: an exact picture of each slide or editable boxes, and whose transitions. */
export interface PptxImportOptions { look: 'exact' | 'editable'; transitions: 'app' | 'powerpoint' }
export const DEFAULT_PPTX_OPTIONS: PptxImportOptions = { look: 'exact', transitions: 'app' }
export function parsePptxOptions(x: unknown): PptxImportOptions {
  const o = (typeof x === 'object' && x !== null ? x : {}) as Record<string, unknown>
  return { look: o.look === 'editable' ? 'editable' : 'exact', transitions: o.transitions === 'powerpoint' ? 'powerpoint' : 'app' }
}

/** What renders the slides as pictures: PowerPoint itself (Windows), LibreOffice, or nothing (then the slides are rebuilt as boxes). */
export type SlideRenderer = 'powerpoint' | 'libreoffice' | 'none'

/** The reply to "import this PowerPoint": done, or the slides were drawn into a PDF the screen now turns into pictures. */
export type PptxStartResult =
  | ({ done: true; renderer: SlideRenderer } & PptxImportResult)
  | { done: false; renderer: 'libreoffice'; title: string; slides: number }

interface SlideMeta { name: string; notes: string; advanceSec?: number | null; transition?: SlideTransition | null }

/**
 * A presentation made of one exact picture per slide, carrying each slide's name, speaker notes, auto-advance time and (when asked)
 * PowerPoint's own transition. When the number of pictures differs from the slides read from the file (hidden slides the renderer
 * left out), the pictures are used alone, named Slide 1, 2…
 */
export function pictureDeckInput(title: string, meta: SlideMeta[], assetIds: number[], o: PptxImportOptions, newId: () => string): PresentationInput {
  const aligned = meta.length === assetIds.length
  return {
    title: title.slice(0, 120), category: 'powerpoint', isTemplate: false, background: '#000000', backgroundMedia: null, format: { ...DEFAULT_FORMAT },
    slides: assetIds.map((assetId, i) => {
      const m = aligned ? meta[i] : null
      return {
        id: newId(), name: (m?.name || `Slide ${i + 1}`).slice(0, 120), background: '#000000', media: { assetId, kind: 'image', dim: 0, fit: 'contain' },
        elements: [], playback: null, notes: (m?.notes ?? '').slice(0, 2000), advanceSec: m?.advanceSec ?? null,
        transition: o.transitions === 'powerpoint' ? m?.transition ?? null : null
      }
    })
  }
}
