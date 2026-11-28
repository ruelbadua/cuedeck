import { useEffect, useState } from 'react'
import { initialOverlay } from '@shared/overlays'
import { EMPTY_FEED, layoutById } from '@shared/stage'
import type { LiveState, MediaState, OverlayState, Settings, StageFeed } from '@shared/types'
import { useNow } from '../components/OverlayLayer'
import { StageSurface } from './StageView'
import { Watermark } from '../components/OutputView'

/** The stage display window. It only listens: nothing typed or clicked here can change what the audience sees. */
export function StageWindow() {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [feed, setFeed] = useState<StageFeed>(EMPTY_FEED)
  const [overlay, setOverlay] = useState<OverlayState>(initialOverlay)
  const [media, setMedia] = useState<MediaState | null>(null)
  const [live, setLive] = useState<LiveState | null>(null)
  const now = useNow(250)

  useEffect(() => {
    const accept = (x: LiveState) => setLive((p) => (!p || x.revision >= p.revision ? x : p))
    void window.api.live.get().then(accept)
    const offs = [window.api.live.onState(accept), window.api.settings.onChanged(setSettings), window.api.stage.onFeed(setFeed), window.api.media.onState(setMedia), window.api.overlay.onState((s) => setOverlay((p) => (s.revision >= p.revision ? s : p)))]
    void window.api.settings.get().then(setSettings)
    void window.api.stage.getFeed().then(setFeed)
    void window.api.media.state().then(setMedia)
    void window.api.overlay.state().then((s) => setOverlay((p) => (s.revision >= p.revision ? s : p)))
    // Esc leaves full screen only.
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') void window.api.stage.requestWindowed() }
    window.addEventListener('keydown', onKey)
    return () => { offs.forEach((f) => f()); window.removeEventListener('keydown', onKey) }
  }, [])

  if (!settings) return <div className="h-screen w-screen bg-black" />
  return (
    <div className="relative h-screen w-screen bg-black" style={{ cursor: 'none' }}>
      <StageSurface feed={feed} layout={layoutById(settings.stageLayouts, settings.stageLayoutId)} overlay={overlay} settings={settings} now={now} media={media} live={live} />
      {settings.watermark?.showOnStage && <Watermark cfg={settings.watermark} />}
    </div>
  )
}
