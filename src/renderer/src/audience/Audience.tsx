import { OutputSoundContext } from '../components/LiveInput'
import { useAudioOutput } from '../lib/audioOutput'
import { DEFAULT_CAMERA } from '@shared/camera'
import { lyricsOf } from '@shared/browserOutput'
import { useCameraPlacement } from '../components/CameraLayer'
import { useEffect, useRef, useState } from 'react'
import { describeMediaError } from '@shared/media'
import { computeView } from '@shared/liveReducer'
import type { LiveState, MediaState, Settings } from '@shared/types'
import { AudienceLayoutContext, mediaUrl, OutputView, Stage } from '../components/OutputView'
import { DEFAULT_AUDIENCE_LAYOUT } from '@shared/audienceLayout'
import { OverlayLayer, useNow } from '../components/OverlayLayer'
import { initialOverlay } from '@shared/overlays'
import type { OverlayState } from '@shared/types'
import { DEFAULT_KEY_STYLE, isKeyLook, type KeyStyle } from '@shared/output2'
import { DEFAULT_OUTPUT_MAPPING, type Part } from '@shared/outputMap'
import { MappedOutput, needsMapping } from '../components/MappedOutput'

/** Full-screen video, or background audio. The operator drives it; this component plays it and reports back. */
/** `follower`: the second screen plays the same video in step, always muted (the sound comes from the main audience screen), and never reports back. */
function Foreground({ state, black, follower = false, sink = '' }: { state: MediaState; black: boolean; follower?: boolean; sink?: string }) {
  const ref = useRef<HTMLVideoElement>(null)
  // The room's videos and sounds go to the chosen output (a new element for each file, so it is set again for each).
  useAudioOutput(ref, follower ? '' : sink, undefined, [state.asset?.id])
  const lastToken = useRef(0)
  const lastReport = useRef(0)
  const asset = state.asset
  const report = (status: MediaState['status'], error: string | null = null) => {
    const el = ref.current
    if (!el || follower) return
    void window.api.media.report({
      positionMs: Math.round(el.currentTime * 1000), durationMs: Number.isFinite(el.duration) ? Math.round(el.duration * 1000) : 0, status, error
    })
  }

  // Volume, mute and loop. Black screen silences a video (a music file keeps playing).
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.volume = state.volume
    el.muted = follower || state.muted || (black && asset?.kind === 'video')
    el.loop = state.loop
  }, [state.volume, state.muted, state.loop, black, asset])

  // Play or pause on request. A refusal to play is reported, never ignored.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (state.playing) {
      el.play().catch((e: Error) => { if (e.name !== 'AbortError') report('error', e.name === 'NotSupportedError' ? describeMediaError(4) : describeMediaError(el.error?.code)) })
    } else el.pause()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.playing, asset?.id])

  // A fresh playback session starts its seek numbering again.
  useEffect(() => { if (!state.asset) lastToken.current = 0 }, [state.asset])

  useEffect(() => {
    const el = ref.current
    if (!el || !state.seek || state.seek.token === lastToken.current) return
    lastToken.current = state.seek.token
    el.currentTime = state.seek.ms / 1000
  }, [state.seek])

  if (!asset) return null
  const shared = {
    ref,
    src: mediaUrl('asset', asset.id),
    preload: 'auto' as const,
    onLoadedMetadata: () => {
      // Opened while the video is already playing: start where the main screen is.
      if (follower && ref.current && state.positionMs > 0) ref.current.currentTime = state.positionMs / 1000
      report(state.playing ? 'loading' : 'paused')
    },
    onPlaying: () => report('playing'),
    onPause: () => { const el = ref.current; if (el && !el.ended) report('paused') },
    onEnded: () => report('ended'),
    onError: () => report('error', describeMediaError(ref.current?.error?.code)),
    onTimeUpdate: () => {
      const now = Date.now()
      if (now - lastReport.current > 250) { lastReport.current = now; report(ref.current?.paused ? 'paused' : 'playing') }
    }
  }
  return asset.kind === 'video'
    ? <video key={asset.id} {...shared} playsInline style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', background: '#000' }} />
    : <audio key={asset.id} {...(shared as object)} />
}

/** "Words only" on the second screen: the live words in large plain text on black. */
function WordsOnly({ frame, w, h, scale, altColor }: { frame: ReturnType<typeof computeView>; w: number; h: number; scale: number; altColor: string }) {
  const words = frame.black || frame.test ? '' : lyricsOf(frame)
  const size = Math.round((h / 11) * (scale / 100))
  return (
    <div style={{ position: 'absolute', inset: 0, width: w, height: h, background: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '5%', boxSizing: 'border-box', textAlign: 'center', fontFamily: '"Segoe UI", "Nirmala UI", "Malgun Gothic", "Microsoft YaHei", system-ui, sans-serif' }}>
      <div>
        <div style={{ color: '#fff', fontSize: size, fontWeight: 700, lineHeight: 1.25, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{words}</div>
        {words && frame.alt && <div style={{ color: altColor, fontSize: Math.round(size * 0.7), fontStyle: 'italic', lineHeight: 1.25, marginTop: '0.4em', whiteSpace: 'pre-wrap' }}>{frame.alt}</div>}
      </div>
    </div>
  )
}

/**
 * Graphics for a vision mixer. Fill: the live words (and, if chosen, the lower thirds and messages) on black, without backgrounds or
 * video. Key: exactly the same shapes, turned white, on black: the matte that tells the mixer where the fill shows and how much
 * (a band at 70% gives a 70% grey key, so it stays see-through on the stream as it is here).
 */
function KeyGraphics({ frame, w, h, ks, matte, overlay, settings, now }: {
  frame: ReturnType<typeof computeView>; w: number; h: number; ks: KeyStyle; matte: boolean; overlay: OverlayState; settings: Settings; now: number
}) {
  const words = frame.black || frame.test ? '' : lyricsOf(frame)
  const size = Math.round((h / (ks.layout === 'lower' ? 16 : 11)) * (ks.size / 100))
  const lower = ks.layout === 'lower'
  const text = words && (
    <div data-key-words style={{
      position: 'absolute', left: lower ? '6%' : '8%', right: lower ? '6%' : '8%', ...(lower ? { bottom: '6%' } : { top: '50%', transform: 'translateY(-50%)' }),
      padding: ks.band ? `${Math.round(size * 0.35)}px ${Math.round(size * 0.7)}px` : 0, borderRadius: Math.round(size * 0.25),
      background: ks.band ? `rgba(0,0,0,${ks.bandOpacity / 100})` : 'transparent', textAlign: 'center',
      fontFamily: '"Segoe UI", "Nirmala UI", "Malgun Gothic", "Microsoft YaHei", system-ui, sans-serif'
    }}>
      <div style={{ color: '#fff', fontSize: size, fontWeight: 700, lineHeight: 1.2, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', textShadow: ks.band ? 'none' : '0 2px 6px rgba(0,0,0,.8)' }}>{words}</div>
      {frame.alt && <div style={{ color: settings.secondLanguage?.color ?? '#ffe08a', fontSize: Math.round(size * 0.7), fontStyle: 'italic', lineHeight: 1.2, marginTop: '0.3em', whiteSpace: 'pre-wrap' }}>{frame.alt}</div>}
    </div>
  )
  return (
    <div style={{ position: 'absolute', inset: 0, width: w, height: h, background: '#000', overflow: 'hidden' }}>
      {/* The key is the fill with every colour turned to white, keeping how see-through each part is. */}
      <div style={{ position: 'absolute', inset: 0, filter: matte ? 'brightness(0) invert(1)' : undefined }}>
        {text}
        {ks.props && !frame.black && <OverlayLayer overlay={overlay} settings={settings} w={w} h={h} now={now} still={false} />}
      </div>
    </div>
  )
}

/** The main audience screen, or (with `second`) the second audience screen in the look chosen in Settings. */
export function Audience({ second = false }: { second?: boolean }) {
  const [live, setLive] = useState<LiveState | null>(null)
  const [settings, setSettings] = useState<Settings | null>(null)
  const [media, setMedia] = useState<MediaState | null>(null)
  const [overlay, setOverlay] = useState<OverlayState>(initialOverlay)
  const now = useNow(250)

  useEffect(() => {
    // Ignore stale states: only accept a revision at least as new as what we hold.
    const accept = (s: LiveState) => setLive((p) => (!p || s.revision >= p.revision ? s : p))
    const off1 = window.api.live.onState(accept)
    const off2 = window.api.settings.onChanged(setSettings)
    const off3 = window.api.media.onState(setMedia)
    const off4 = window.api.overlay.onState((s) => setOverlay((p) => (s.revision >= p.revision ? s : p)))
    void window.api.overlay.state().then((s) => setOverlay((p) => (s.revision >= p.revision ? s : p)))
    void window.api.live.get().then(accept)
    void window.api.settings.get().then(setSettings)
    // The main screen owns playback (it comes back paused: nothing restarts by itself); the second screen only follows it.
    if (second) void window.api.media.state().then(setMedia)
    else void window.api.media.audienceReady().then(setMedia)
    // Esc leaves full screen only. It never closes the screen or changes what is shown.
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') void (second ? window.api.output2.requestWindowed() : window.api.audience.requestWindowed()) }
    window.addEventListener('keydown', onKey)
    return () => { off1(); off2(); off3(); off4(); window.removeEventListener('keydown', onKey) }
  }, [second])

  // The camera is opened only while the projector's scene needs it, and released again when it does not.
  const cam = settings?.camera ?? DEFAULT_CAMERA
  const look = second ? settings?.output2?.look ?? 'mirror' : 'mirror'
  const camOn = !!settings && (look === 'mirror' || !!settings.outputMapping?.blend.on)
  const camera = useCameraPlacement(cam, camOn, settings?.outputWidth ?? 1920, settings?.outputHeight ?? 1080, live ? lyricsOf(computeView(live)) : '')

  if (!live || !settings) return <div className="h-screen w-screen bg-black" />
  const { outputWidth: w, outputHeight: h } = settings
  const frame = computeView(live)
  const mapping = settings.outputMapping ?? DEFAULT_OUTPUT_MAPPING
  // Edge blending: one wide picture across both projectors; the audience screen is the left one, the second screen the right one.
  const part: Part = mapping.blend.on ? (second ? 'right' : 'left') : 'whole'
  const shown = mapping.blend.on ? 'mirror' : look
  const map = second ? mapping.screen2 : mapping.audience
  const fg = media?.asset ? <Foreground state={media} black={live.black} follower={second} sink={settings.audioOutput?.media ?? ''} /> : null
  const ks = settings.output2.key ?? DEFAULT_KEY_STYLE
  const keyProps = { frame, ks, overlay, settings, now }
  const picture = isKeyLook(shown)
    ? (shown === 'keyFill'
      ? <><div style={{ position: 'absolute', left: 0, top: 0, width: w / 2, height: h }}><KeyGraphics {...keyProps} w={w / 2} h={h} matte={false} /></div>
          <div style={{ position: 'absolute', left: w / 2, top: 0, width: w / 2, height: h }}><KeyGraphics {...keyProps} w={w / 2} h={h} matte /></div></>
      : <KeyGraphics {...keyProps} w={w} h={h} matte={shown === 'key'} />)
    : shown === 'words'
      ? <WordsOnly frame={frame} w={w} h={h} scale={settings.output2.wordsScale} altColor={settings.secondLanguage?.color ?? '#ffe08a'} />
      : <OutputView frame={frame} camera={camera} w={w} h={h} fadeMs={settings.transitionMs} mode={settings.transitionType} cut={live.cut} zoom={live.zoom}
          watermark={shown === 'mirror' ? settings.watermark : undefined} creditScale={settings.ccli?.creditScale} altStyle={settings.secondLanguage}
          foreground={<>{fg}{shown === 'mirror' && <OverlayLayer overlay={overlay} settings={settings} w={w} h={h} now={now} still={false} />}</>} />
  const stage = <Stage w={w} h={h}>{picture}</Stage>
  return (
    <AudienceLayoutContext.Provider value={settings.audienceLayout ?? DEFAULT_AUDIENCE_LAYOUT}>
    <OutputSoundContext.Provider value={{ play: !second, muted: settings.cameraAudioMuted ?? true, sink: settings.audioOutput?.media ?? '' }}>
    {needsMapping(map, part)
      ? <div className="relative h-screen w-screen overflow-hidden bg-black" style={{ cursor: 'none' }} data-output-mapped={part}>
          <MappedOutput map={map} part={part} blend={mapping.blend} aspect={w / h} maskUrl={map.maskAssetId ? mediaUrl('asset', map.maskAssetId) : null}>{stage}</MappedOutput>
        </div>
      : <div className="flex h-screen w-screen items-center justify-center bg-black" style={{ cursor: 'none' }}>
          <div style={{ width: `min(100vw, calc(100vh * ${w / h}))` }}>{stage}</div>
        </div>}
    </OutputSoundContext.Provider>
    </AudienceLayoutContext.Provider>
  )
}
