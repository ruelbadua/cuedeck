import type { SongSection, SongSlide } from './types'

export interface FlatSlide { slide: SongSlide; sectionId: string; sectionLabel: string; indexInSection: number }

export function flatten(sections: SongSection[]): FlatSlide[] {
  return sections.flatMap((sec) =>
    sec.slides.map((slide, indexInSection) => ({ slide, sectionId: sec.id, sectionLabel: sec.label, indexInSection }))
  )
}

const locate = (sections: SongSection[], slideId: string) => {
  for (let s = 0; s < sections.length; s++) {
    const i = sections[s].slides.findIndex((x) => x.id === slideId)
    if (i >= 0) return { s, i }
  }
  return null
}

const withSlides = (sections: SongSection[], s: number, slides: SongSlide[]): SongSection[] =>
  sections.map((sec, k) => (k === s ? { ...sec, slides } : sec))

export function updateSlide(sections: SongSection[], slideId: string, patch: Partial<Omit<SongSlide, 'id'>>): SongSection[] {
  return sections.map((sec) => ({ ...sec, slides: sec.slides.map((x) => (x.id === slideId ? { ...x, ...patch } : x)) }))
}

export function updateSection(sections: SongSection[], sectionId: string, patch: Partial<Pick<SongSection, 'label' | 'kind'>>): SongSection[] {
  return sections.map((sec) => (sec.id === sectionId ? { ...sec, ...patch } : sec))
}

/** Divide one slide into two at a character position (the text caret). Does nothing if either half would be empty. */
export function splitSlide(sections: SongSection[], slideId: string, at: number, newId: () => string): SongSection[] {
  const loc = locate(sections, slideId)
  if (!loc) return sections
  const cur = sections[loc.s].slides[loc.i]
  const a = cur.body.slice(0, at).trim()
  const b = cur.body.slice(at).trim()
  if (!a || !b) return sections
  const slides = [...sections[loc.s].slides]
  // The translation stays on the first half: there is no way to know where to cut it. The operator can move lines by hand.
  slides.splice(loc.i, 1, { ...cur, body: a }, { id: newId(), body: b, background: cur.background, media: cur.media, format: cur.format })
  return withSlides(sections, loc.s, slides)
}

/** Merge a slide with the next slide in the same section. */
export function mergeWithNext(sections: SongSection[], slideId: string): SongSection[] {
  const loc = locate(sections, slideId)
  if (!loc) return sections
  const list = sections[loc.s].slides
  if (loc.i >= list.length - 1) return sections
  const alt = [list[loc.i].alt ?? '', list[loc.i + 1].alt ?? ''].filter((x) => x.trim()).join('\n')
  const { alt: _old, ...first } = list[loc.i]
  const merged = { ...first, body: [list[loc.i].body, list[loc.i + 1].body].filter(Boolean).join('\n'), ...(alt ? { alt } : {}) }
  return withSlides(sections, loc.s, [...list.slice(0, loc.i), merged, ...list.slice(loc.i + 2)])
}

export function duplicateSlide(sections: SongSection[], slideId: string, newId: () => string): SongSection[] {
  const loc = locate(sections, slideId)
  if (!loc) return sections
  const list = sections[loc.s].slides
  return withSlides(sections, loc.s, [...list.slice(0, loc.i + 1), { ...list[loc.i], id: newId() }, ...list.slice(loc.i + 1)])
}

/** Remove a slide; a section left with no slides is removed too. */
export function deleteSlide(sections: SongSection[], slideId: string): SongSection[] {
  const loc = locate(sections, slideId)
  if (!loc) return sections
  const slides = sections[loc.s].slides.filter((x) => x.id !== slideId)
  return slides.length ? withSlides(sections, loc.s, slides) : sections.filter((_, k) => k !== loc.s)
}

/** Move a slide one step earlier/later; at a section edge it crosses into the neighbouring section. */
export function moveSlide(sections: SongSection[], slideId: string, dir: 1 | -1): SongSection[] {
  const loc = locate(sections, slideId)
  if (!loc) return sections
  const { s, i } = loc
  const list = sections[s].slides
  const j = i + dir
  if (j >= 0 && j < list.length) {
    const next = [...list]
    ;[next[i], next[j]] = [next[j], next[i]]
    return withSlides(sections, s, next)
  }
  const t = s + dir
  if (t < 0 || t >= sections.length) return sections
  const moving = list[i]
  const rest = list.filter((x) => x.id !== slideId)
  const target = dir === 1 ? [moving, ...sections[t].slides] : [...sections[t].slides, moving]
  const out = sections.map((sec, k) => (k === s ? { ...sec, slides: rest } : k === t ? { ...sec, slides: target } : sec))
  return out.filter((sec) => sec.slides.length > 0)
}

export function moveSection(sections: SongSection[], sectionId: string, dir: 1 | -1): SongSection[] {
  const i = sections.findIndex((x) => x.id === sectionId)
  const j = i + dir
  if (i < 0 || j < 0 || j >= sections.length) return sections
  const next = [...sections]
  ;[next[i], next[j]] = [next[j], next[i]]
  return next
}

export function deleteSection(sections: SongSection[], sectionId: string): SongSection[] {
  return sections.filter((x) => x.id !== sectionId)
}

/** Copy one slide's background (color and image/video) to the rest of its section, or to every slide in the song. */
export function applyBackground(sections: SongSection[], slideId: string, scope: 'section' | 'song'): SongSection[] {
  const found = flatten(sections).find((f) => f.slide.id === slideId)
  if (!found) return sections
  const { background, media } = found.slide
  return sections.map((sec) =>
    scope === 'song' || sec.id === found.sectionId ? { ...sec, slides: sec.slides.map((x) => ({ ...x, background, media })) } : sec
  )
}
