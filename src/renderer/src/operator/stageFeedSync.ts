import { sermonFeed, useSermon } from './sermonStore'
import { buildStageFeed } from '@shared/stage'
import type { Slide } from '@shared/types'
import { computePlayable, useOperator } from './store'

let lastList: Slide[] = []
let lastSent = ''

/**
 * Keeps the stage display informed. The stage always follows the list the live slide came from, so browsing songs or editing
 * elsewhere never changes what the band sees as "next". Only real changes are sent.
 */
export function startStageFeedSync(): () => void {
  const push = (s: ReturnType<typeof useOperator.getState>) => {
    if (s.live.rehearsal) return // the stage display stays as it was until rehearsal ends
    const list = computePlayable(s.mode, s.slides, s.song, s.playlist, s.extraSlides)
    const cur = s.live.current
    if (cur && list.some((x) => x.id === cur.id)) lastList = list
    const feed = { ...buildStageFeed(s.live, lastList), ...sermonFeed(useSermon.getState()) }
    const key = JSON.stringify(feed)
    if (key === lastSent) return
    lastSent = key
    window.api.stage.setFeed(feed).catch(() => { lastSent = '' }) // try again on the next change
  }
  push(useOperator.getState())
  const a = useOperator.subscribe((s) => push(s))
  const b = useSermon.subscribe(() => push(useOperator.getState())) // turning a page updates the stage at once
  return () => { a(); b() }
}
