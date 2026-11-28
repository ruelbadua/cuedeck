import type { LiveState, Slide, StageElement, StageFeed, StageLayout } from './types'

export const EMPTY_FEED: StageFeed = {
  hasLive: false, title: '', section: '', current: '', next: '', nextSection: '', nextItem: '', position: '', notes: '', chords: '', key: '', black: false, frozen: false, textCleared: false
}

/** A sample for previews while setting up a layout. */
export const SAMPLE_FEED: StageFeed = {
  hasLive: true, title: 'Morning Light', section: 'Chorus', current: 'Morning light, morning light\nYour kindness new at the break of day',
  next: 'Morning light, morning light\nI will sing as I walk Your way', nextSection: 'Verse 2', nextItem: 'Steadfast Love', position: '2 / 5', notes: 'Band: drop to keys only on the second line.\nPastor prays after this song.',
  chords: '[G]Morning light, [C]morning light\nYour [Em]kindness new at the [D]break of day', key: 'G',
  black: false, frozen: false, textCleared: false
}

const textOf = (s: Slide | undefined): string => s?.text ?? ''

/**
 * What the stage display shows: the live slide, the slide after it, and the next song or presentation in the list.
 * `list` is the list the live slide came from. The stage always shows the live lyrics, even if the audience text is cleared,
 * so musicians never lose their place.
 */
export function buildStageFeed(live: LiveState, list: Slide[]): StageFeed {
  const cur = live.current
  const base = { black: live.black, frozen: live.frozen !== null, textCleared: live.textCleared }
  if (!cur) return { ...EMPTY_FEED, ...base }
  const i = list.findIndex((s) => s.id === cur.id)
  const next = i >= 0 ? list[i + 1] : undefined
  const group = cur.group ?? ''
  let nextItem = ''
  let position = ''
  if (i >= 0) {
    for (let j = i + 1; j < list.length; j++) if ((list[j].group ?? '') !== group) { nextItem = list[j].group ?? ''; break }
    let start = i
    while (start > 0 && (list[start - 1].group ?? '') === group) start--
    let end = i
    while (end < list.length - 1 && (list[end + 1].group ?? '') === group) end++
    position = `${i - start + 1} / ${end - start + 1}`
  }
  const sameItem = next && (next.group ?? '') === group
  return {
    hasLive: true, title: group, section: cur.label ?? '', current: cur.text, next: sameItem ? textOf(next) : '',
    nextSection: sameItem ? next?.label ?? '' : '', nextItem: sameItem ? nextItem : nextItem || (next?.group ?? ''), position,
    // Notes and chords are read from the operator's list, not from the live slide, which never holds them.
    notes: i >= 0 ? list[i].notes ?? '' : '', chords: i >= 0 ? list[i].chords ?? '' : '', key: i >= 0 ? list[i].chordKey ?? '' : '',
    ...(i >= 0 && list[i].chordMode === 'numbers' ? { chordMode: 'numbers' as const } : {}),
    ...(live.zoom.scale > 1 ? { zoom: live.zoom } : {}), ...base
  }
}

const el = (id: string, kind: StageElement['kind'], x: number, y: number, w: number, h: number, o: Partial<StageElement> = {}): StageElement => ({
  id, kind, x, y, w, h, fontScale: 100, color: '#ffffff', align: 'left', bold: false, timerId: null, showLabel: false, ...o
})

/** Built-in layouts. They cannot be edited; duplicate one to make your own. */
export const BUILTIN_LAYOUTS: StageLayout[] = [
  {
    id: 'builtin:lyrics-next', name: 'Lyrics and next slide', background: '#000000', highContrast: false,
    elements: [
      el('t', 'title', 2, 2, 52, 8, { fontScale: 60, color: '#9aa4b8' }), el('s', 'section', 2, 10, 40, 7, { fontScale: 60, color: '#3aa6ff', bold: true }),
      el('tm', 'timer', 66, 2, 32, 12, { fontScale: 110, align: 'right', bold: true, timerId: null }),
      el('c', 'current', 2, 18, 96, 48, { fontScale: 150, align: 'center', bold: true }),
      el('n', 'next', 2, 70, 96, 20, { fontScale: 80, align: 'center', color: '#9aa4b8', showLabel: true }),
      el('m', 'message', 0, 91, 100, 9, { fontScale: 90, align: 'center', bold: true })
    ]
  },
  {
    id: 'builtin:current-large', name: 'Current lyrics, large', background: '#000000', highContrast: true,
    elements: [
      el('c', 'current', 2, 6, 96, 80, { fontScale: 200, align: 'center', bold: true }),
      el('m', 'message', 0, 88, 100, 12, { fontScale: 100, align: 'center', bold: true })
    ]
  },
  {
    id: 'builtin:band', name: 'Band cues (lyrics, next, timer, clock)', background: '#000000', highContrast: false,
    elements: [
      el('t', 'title', 2, 2, 40, 7, { fontScale: 60, color: '#9aa4b8' }), el('p', 'position', 2, 9, 12, 6, { fontScale: 55, color: '#9aa4b8' }),
      el('s', 'section', 16, 9, 30, 6, { fontScale: 60, color: '#3aa6ff', bold: true }),
      el('tm', 'timer', 50, 2, 26, 11, { fontScale: 100, align: 'center', bold: true }), el('cl', 'clock', 78, 2, 20, 11, { fontScale: 100, align: 'right', color: '#9aa4b8' }),
      el('c', 'current', 2, 17, 96, 40, { fontScale: 130, align: 'center', bold: true }),
      el('n', 'next', 2, 60, 96, 20, { fontScale: 75, align: 'center', color: '#9aa4b8', showLabel: true }),
      el('ni', 'nextItem', 2, 81, 96, 8, { fontScale: 65, color: '#ffd400', showLabel: true }),
      el('m', 'message', 0, 91, 100, 9, { fontScale: 90, align: 'center', bold: true }),
      el('st', 'status', 60, 9, 38, 6, { fontScale: 55, align: 'right', color: '#ff4d4d', bold: true })
    ]
  },
  {
    id: 'builtin:notes', name: 'Lyrics with presenter notes', background: '#000000', highContrast: false,
    elements: [
      el('t', 'title', 2, 2, 52, 8, { fontScale: 60, color: '#9aa4b8' }), el('s', 'section', 2, 10, 40, 7, { fontScale: 60, color: '#3aa6ff', bold: true }),
      el('tm', 'timer', 66, 2, 32, 12, { fontScale: 110, align: 'right', bold: true, timerId: null }),
      el('c', 'current', 2, 18, 60, 52, { fontScale: 130, align: 'center', bold: true }),
      el('no', 'notes', 64, 18, 34, 52, { fontScale: 70, color: '#ffd400', showLabel: true }),
      el('n', 'next', 2, 72, 96, 18, { fontScale: 75, align: 'center', color: '#9aa4b8', showLabel: true }),
      el('m', 'message', 0, 91, 100, 9, { fontScale: 90, align: 'center', bold: true })
    ]
  },
  {
    id: 'builtin:chords', name: 'Chords (chords over the words, next)', background: '#000000', highContrast: false,
    elements: [
      el('t', 'title', 2, 2, 50, 7, { fontScale: 60, color: '#9aa4b8' }), el('s', 'section', 2, 9, 40, 6, { fontScale: 60, color: '#3aa6ff', bold: true }),
      el('tm', 'timer', 66, 2, 32, 10, { fontScale: 100, align: 'right', bold: true }),
      el('ch', 'chords', 2, 17, 96, 52, { fontScale: 100, align: 'left', bold: true }),
      el('n', 'next', 2, 71, 96, 18, { fontScale: 65, align: 'left', color: '#9aa4b8', showLabel: true }),
      el('m', 'message', 0, 91, 100, 9, { fontScale: 90, align: 'center', bold: true })
    ]
  },
  {
    id: 'builtin:presenter', name: 'Presenter notes (lyrics, notes, next)', background: '#000000', highContrast: false,
    elements: [
      el('t', 'title', 2, 2, 50, 7, { fontScale: 60, color: '#9aa4b8' }), el('s', 'section', 2, 9, 40, 6, { fontScale: 60, color: '#3aa6ff', bold: true }),
      el('tm', 'timer', 66, 2, 32, 10, { fontScale: 100, align: 'right', bold: true }),
      el('c', 'current', 2, 17, 60, 50, { fontScale: 130, align: 'center', bold: true }),
      el('no', 'notes', 65, 17, 33, 50, { fontScale: 70, color: '#ffd400', showLabel: true }),
      el('n', 'next', 2, 70, 96, 19, { fontScale: 75, align: 'center', color: '#9aa4b8', showLabel: true }),
      el('m', 'message', 0, 91, 100, 9, { fontScale: 90, align: 'center', bold: true })
    ]
  },
  {
    // For the preacher: the sermon notes page large, with the clock and the time left; the slide on screen small.
    id: 'builtin:sermon', name: 'Sermon notes (notes, clock, timer, slide)', background: '#000000', highContrast: false,
    elements: [
      el('sn', 'sermon', 2, 2, 66, 86, { fontScale: 95, align: 'left', showLabel: true }),
      el('ck', 'clock', 70, 2, 28, 12, { fontScale: 100, align: 'right', bold: true }),
      el('tm', 'timer', 70, 15, 28, 14, { fontScale: 110, align: 'right', bold: true, color: '#ffd400' }),
      el('c', 'current', 70, 32, 28, 56, { fontScale: 60, align: 'center', color: '#9aa4b8' }),
      el('m', 'message', 0, 90, 100, 10, { fontScale: 90, align: 'center', bold: true })
    ]
  },
  {
    // Boxes with outlines and captions, like a broadcast multiview: the words now and next on the left, message, clock and timer on the right.
    id: 'builtin:framed', name: 'Framed: current, next, message, clock, timer', background: '#000000', highContrast: false,
    elements: [
      el('c', 'current', 3, 4, 60, 52, { fontScale: 170, frame: true, frameColor: '#d8dce4' }),
      el('n', 'next', 3, 62, 60, 33, { fontScale: 85, color: '#f5d742', frame: true, frameColor: '#f5d742' }),
      el('m', 'message', 67, 4, 30, 30, { fontScale: 80, align: 'center', bold: true, frame: true, frameColor: '#d8dce4' }),
      el('cl', 'clock', 67, 40, 30, 22, { fontScale: 130, align: 'center', frame: true, frameColor: '#d8dce4' }),
      el('tm', 'timer', 67, 68, 30, 27, { fontScale: 150, align: 'center', bold: true, color: '#ff4040', frame: true, frameColor: '#d8dce4' })
    ]
  },
  {
    id: 'builtin:framed-preview', name: 'Framed with live screen', background: '#000000', highContrast: false,
    elements: [
      el('lp', 'livePreview', 3, 4, 46, 46, { frame: true, frameColor: '#ef4444' }),
      el('c', 'current', 52, 4, 45, 46, { fontScale: 120, frame: true, frameColor: '#d8dce4' }),
      el('n', 'next', 3, 56, 46, 39, { fontScale: 80, color: '#f5d742', frame: true, frameColor: '#f5d742' }),
      el('cl', 'clock', 52, 56, 21, 18, { fontScale: 100, align: 'center', frame: true, frameColor: '#d8dce4' }),
      el('tm', 'timer', 76, 56, 21, 18, { fontScale: 100, align: 'center', bold: true, color: '#ff4040', frame: true, frameColor: '#d8dce4' }),
      el('m', 'message', 52, 79, 45, 16, { fontScale: 70, align: 'center', bold: true, frame: true, frameColor: '#d8dce4' })
    ]
  }
]

export const DEFAULT_STAGE_LAYOUT_ID = 'builtin:lyrics-next'

export const allLayouts = (custom: StageLayout[]): StageLayout[] => [...BUILTIN_LAYOUTS, ...custom]
export const layoutById = (custom: StageLayout[], id: string): StageLayout => allLayouts(custom).find((l) => l.id === id) ?? BUILTIN_LAYOUTS[0]

export const STAGE_KIND_LABELS: Record<StageElement['kind'], string> = {
  title: 'Song or presentation title', section: 'Section name', current: 'Current lyrics', next: 'Next slide', nextItem: 'Next song or item',
  timer: 'Timer', clock: 'Clock', message: 'Stage message', livePreview: 'Live screen (what the audience sees)', position: 'Slide position', status: 'Status (black, frozen)', videoTime: 'Video or audio time left', notes: 'Presenter notes (of the live slide, stage only)', sermon: 'Sermon notes (the page showing; stage only)', chords: 'Chords over the words (live slide; letters or numbers)'
}

/** The caption a framed box shows when none is typed, as in a broadcast multiview. */
export const FRAME_CAPTIONS: Record<StageElement['kind'], string> = {
  title: 'TITLE', section: 'SECTION', current: 'CURRENT SLIDE', next: 'NEXT SLIDE', nextItem: 'COMING UP NEXT', timer: 'TIME REMAINING', clock: 'CLOCK',
  message: 'STAGE MESSAGE', position: 'SLIDE', status: 'STATUS', videoTime: 'VIDEO COUNTDOWN', notes: 'NOTES', sermon: 'SERMON NOTES', chords: 'CHORDS', livePreview: 'LIVE PREVIEW'
}
export const frameCaption = (e: StageElement): string => (e.caption?.trim() || FRAME_CAPTIONS[e.kind]).toUpperCase()

export function statusText(f: StageFeed): string {
  return f.black ? 'BLACK SCREEN' : f.frozen ? 'FROZEN' : f.textCleared ? 'TEXT CLEARED' : ''
}
