import { describe, expect, it } from 'vitest'
import { initialLive, reduceLive } from '../src/shared/liveReducer'
import { buildStageFeed, BUILTIN_LAYOUTS } from '../src/shared/stage'
import { buildStagePayload } from '../src/shared/stagePayload'
import { initialOverlay } from '../src/shared/overlays'
import { DEFAULT_FORMAT } from '../src/shared/format'
import { parseStageFeed } from '../src/shared/validate'
import type { Slide } from '../src/shared/types'

const slide = (id: string, notes?: string): Slide => ({ id, text: `text ${id}`, background: '#000000', format: DEFAULT_FORMAT, group: 'Talk', ...(notes ? { notes } : {}) })

describe('presenter notes', () => {
  it('never go live: the audience slide has no notes', () => {
    const s = reduceLive(initialLive, { type: 'goLive', slide: slide('a', 'Cue the band') })
    expect(s.current?.notes).toBeUndefined()
    expect(s.current?.text).toBe('text a')
  })
  it('reach the stage feed from the operator list', () => {
    const list = [slide('a', 'Cue the band'), slide('b')]
    const live = reduceLive(initialLive, { type: 'goLive', slide: list[0] })
    expect(buildStageFeed(live, list).notes).toBe('Cue the band')
    expect(buildStageFeed(reduceLive(live, { type: 'goLive', slide: list[1] }), list).notes).toBe('')
  })
  it('are drawn in a notes box on the stage display', () => {
    const layout = BUILTIN_LAYOUTS.find((l) => l.id === 'builtin:notes')!
    const feed = { ...buildStageFeed(reduceLive(initialLive, { type: 'goLive', slide: slide('a', 'Cue the band') }), [slide('a', 'Cue the band')]) }
    const item = buildStagePayload(feed, layout, initialOverlay, [], 0).items.find((i) => i.kind === 'notes')!
    expect(item.text).toBe('Cue the band')
    expect(item.caption).toBe('NOTES')
  })
  it('keep older stage feeds working', () => {
    const f = { hasLive: false, title: '', section: '', current: '', next: '', nextSection: '', nextItem: '', position: '', black: false, frozen: false, textCleared: false }
    expect(parseStageFeed(f)?.notes).toBe('')
  })
})
