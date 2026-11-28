import type { OutlineSlide } from '@shared/remote'
import type { Slide } from '@shared/types'
import { computePlayable, useOperator } from './store'

let lastList: Slide[] = []
let lastSent = ''

/** The slide a phone asked for, looked up in the list the outline was built from. */
export const outlineSlide = (id: string): Slide | undefined => lastList.find((s) => s.id === id)

const outlineOf = (list: Slide[]): OutlineSlide[] =>
  list.map((s) => ({ id: s.id, label: s.label ?? '', group: s.group ?? '', text: s.text }))

/**
 * Publishes the slide list to the phone remote. Like the stage display it follows the list the live slide came from,
 * so browsing or editing elsewhere does not change what a phone can pick from. Only real changes are sent.
 */
export function startRemoteOutlineSync(): () => void {
  const push = (s: ReturnType<typeof useOperator.getState>): void => {
    const list = computePlayable(s.mode, s.slides, s.song, s.playlist, s.extraSlides)
    const cur = s.live.current
    if ((cur && list.some((x) => x.id === cur.id)) || lastList.length === 0) lastList = list
    const outline = outlineOf(lastList)
    const key = JSON.stringify(outline)
    if (key === lastSent) return
    lastSent = key
    window.api.remote.setOutline(outline).catch(() => { lastSent = '' })
  }
  push(useOperator.getState())
  return useOperator.subscribe((s) => push(s))
}
