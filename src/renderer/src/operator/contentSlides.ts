import { stripChords } from '@shared/chords'
import { buildScriptureSlides } from '@shared/scripture'
import { newPresSlide } from '@shared/slideElements'
import type { BackgroundMedia, BibleOptions, BibleVerse, MediaAsset, PresSlide, CameraInput } from '@shared/types'
import { usePresentations } from './presentationStore'
import { useOperator } from './store'
import type { AddTarget } from './addTarget'

let n = 0
const id = (): string => `c${Date.now().toString(36)}${(++n).toString(36)}`

/** A text slide: its first box holds the text. */
export function textSlide(name: string, text: string, extra: Partial<Pick<PresSlide, 'background' | 'media'>> = {}): PresSlide {
  const s = newPresSlide('text', id, name)
  let done = false
  return { ...s, ...extra, elements: s.elements.map((e) => (!done && e.kind === 'text' ? ((done = true), { ...e, text }) : e)) }
}

/** A picture filling the slide. */
export function imageSlide(a: Pick<MediaAsset, 'id' | 'name'>): PresSlide {
  const s = newPresSlide('image', id, a.name)
  return { ...s, elements: s.elements.map((e) => (e.kind === 'image' ? { ...e, assetId: a.id } : e)) }
}

/** A slide that plays a video or audio file when it goes live. */
export function playbackSlide(a: Pick<MediaAsset, 'id' | 'name'> & { type: string }): PresSlide {
  const s = newPresSlide('title', id, a.name)
  return { ...s, elements: [], playback: { id: a.id, kind: a.type === 'audio' ? 'audio' : 'video', title: a.name } }
}

/** A slide that shows a web page on the audience screen. */
export function webSlide(url: string, name: string): PresSlide {
  const s = newPresSlide('title', id, name)
  return { ...s, elements: [{ id: id(), kind: 'web', x: 0, y: 0, w: 100, h: 100, text: url, format: null, assetId: null, fit: 'contain' }] }
}

/** A full-screen live camera. The camera, its name and whether its sound is heard come from the Add camera dialog. */
export function cameraSlide(input: CameraInput): PresSlide {
  const s = newPresSlide('title', id, input.label || 'Camera')
  return { ...s, background: '#000000', elements: [{ id: id(), kind: 'camera', x: 0, y: 0, w: 100, h: 100, text: '', format: null, assetId: null, fit: 'cover', input }] }
}

export async function songSlides(songId: number): Promise<PresSlide[]> {
  const song = await window.api.songs.get(songId)
  if (!song) throw new Error('That song no longer exists.')
  return song.sections.flatMap((sec) => sec.slides.map((sl, i) => textSlide(sec.slides.length > 1 ? `${sec.label} ${i + 1}` : sec.label, stripChords(sl.body))))
}

export async function presentationSlides(presId: number): Promise<PresSlide[]> {
  const p = await window.api.presentations.get(presId)
  if (!p) throw new Error('That presentation no longer exists.')
  return p.slides.map((s) => ({ ...s, id: id(), elements: s.elements.map((e) => ({ ...e, id: id() })) }))
}

export function passageSlides(verses: BibleVerse[], abbr: string, options: BibleOptions, reference: string): PresSlide[] {
  return buildScriptureSlides(verses, abbr, options).map((s, i, all) => textSlide(all.length > 1 ? `${reference} (${i + 1}/${all.length})` : reference, s.text))
}

/** Adds slides to the open presentation. The slides are saved with it, like any other edit. */
export function appendToPresentation(slides: PresSlide[]): boolean {
  const P = usePresentations.getState()
  if (!P.pres) { useOperator.getState().setNotice('Open a presentation first, then add content to it.'); return false }
  if (P.pres.builtin) { useOperator.getState().setNotice('Built-in templates are read only. Duplicate it first.'); return false }
  if (slides.length === 0) return false
  P.addSlides(slides)
  return true
}

/** Why Add content cannot work right now, or null when it can. */
export function addBlocked(target: AddTarget): string | null {
  if (target === 'service') {
    const s = useOperator.getState()
    return s.playlist ? (s.playlistTrash ? 'This playlist is in Deleted. Restore it first.' : null) : 'Open or create a playlist first.'
  }
  const p = usePresentations.getState().pres
  return !p ? 'Open or create a presentation first.' : p.builtin ? 'Built-in templates are read only. Duplicate it first.' : null
}

export type { BackgroundMedia }
