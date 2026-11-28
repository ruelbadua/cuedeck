import { useEffect, useRef } from 'react'
import { currentTrack } from '@shared/audioBin'
import { useControl } from './controlStore'
import { useOperator } from './store'
import { useAudioOutput } from '../lib/audioOutput'
import { DEFAULT_DUCKING, musicVolume, soundOnAir } from '@shared/ducking'
import { useMedia } from './mediaStore'

const report = (r: Parameters<typeof window.api.audio.report>[0]): void => { window.api.audio.report(r).catch(() => undefined) }

/**
 * The audio bin's speaker. It has no picture: it plays whatever the main process says is playing, and reports its position,
 * when a track ends, and when a track cannot be played. It lives in the operator window, which is always open.
 */
export function AudioPlayer() {
  const audio = useControl((s) => s.audio)
  const el = useRef<HTMLAudioElement>(null)
  const track = currentTrack(audio)
  const lastReport = useRef(0)
  const prevDuck = useRef(false)
  // Background music can go to its own output (for example a sound card feeding the mixer).
  const sink = useOperator((s) => s.settings.audioOutput?.music ?? '')
  useAudioOutput(el, sink, (m) => useOperator.getState().setNotice(`Background music: ${m}`))

  // A new track (or the same one started again): load it and play from the start.
  useEffect(() => {
    const a = el.current
    if (!a) return
    if (!track || audio.status === 'stopped') { a.pause(); a.removeAttribute('src'); a.load(); return }
    a.src = `media://asset/${track.id}`
    a.currentTime = 0
    if (audio.status === 'playing' || audio.status === 'fading') a.play().catch((e: Error) => report({ type: 'failed', message: e.message }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audio.trackToken, track?.id])

  // Pause, resume, stop.
  useEffect(() => {
    const a = el.current
    if (!a || !track) return
    if (audio.status === 'playing') { if (a.paused && a.src) a.play().catch((e: Error) => report({ type: 'failed', message: e.message })) }
    else if (audio.status === 'paused') a.pause()
    else if (audio.status === 'stopped') { a.pause(); a.removeAttribute('src'); a.load() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audio.status])

  // Volume (not while a fade-out is in charge of it). While a video with sound or a camera's sound is on air, the music glides down to
  // the ducking level and back up afterwards.
  const duck = useOperator((s) => s.settings.ducking ?? DEFAULT_DUCKING)
  const ducked = useDuckActive()
  useEffect(() => {
    const a = el.current
    if (!a || audio.status === 'fading') return
    const target = musicVolume(audio.volume, audio.muted, duck, ducked)
    const from = a.volume
    if (Math.abs(from - target) < 0.005) { a.volume = target; return }
    const start = performance.now(), ms = ducked !== prevDuck.current ? duck.fadeMs : 120
    prevDuck.current = ducked
    let raf = 0
    const step = (t: number) => { const k = Math.min(1, (t - start) / ms); a.volume = Math.max(0, Math.min(1, from + (target - from) * k)); if (k < 1) raf = requestAnimationFrame(step) }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [audio.volume, audio.muted, audio.status, ducked, duck.on, duck.level, duck.fadeMs])

  useEffect(() => { if (el.current) el.current.loop = audio.loop === 'one' }, [audio.loop])
  useEffect(() => { if (el.current && audio.seek) el.current.currentTime = audio.seek.ms / 1000 }, [audio.seek?.token]) // eslint-disable-line react-hooks/exhaustive-deps

  // Fade out: lower the volume to nothing over the requested time, then tell the main process it is done.
  useEffect(() => {
    const a = el.current
    if (!a || audio.status !== 'fading' || audio.fadeOutMs <= 0) return
    const from = a.volume
    const t0 = performance.now()
    const id = setInterval(() => {
      const t = (performance.now() - t0) / audio.fadeOutMs
      if (t >= 1) { clearInterval(id); a.volume = 0; report({ type: 'fadeDone' }) } else a.volume = from * (1 - t)
    }, 50)
    return () => clearInterval(id)
  }, [audio.status, audio.fadeOutMs])

  return (
    <audio ref={el} preload="auto" hidden
      onTimeUpdate={(e) => {
        const now = Date.now()
        if (now - lastReport.current < 500) return
        lastReport.current = now
        const a = e.currentTarget
        report({ type: 'report', positionMs: Math.round(a.currentTime * 1000), durationMs: Number.isFinite(a.duration) ? Math.round(a.duration * 1000) : 0 })
      }}
      onLoadedMetadata={(e) => { const a = e.currentTarget; report({ type: 'report', positionMs: 0, durationMs: Number.isFinite(a.duration) ? Math.round(a.duration * 1000) : 0 }) }}
      onEnded={() => report({ type: 'ended' })}
      onError={(e) => { const a = e.currentTarget; if (a.getAttribute('src')) report({ type: 'failed', message: a.error?.message || 'the file may be missing or in a format this computer cannot play' }) }}
    />
  )
}

/** True while a video with sound plays on the audience screen, or a camera's own sound is on. */
export function useDuckActive(): boolean {
  const pb = useMedia((s) => s.playback)
  const cameraSound = useOperator((s) => !s.settings.cameraAudioMuted && !!s.live.current?.elements?.some((e) => e.kind === 'camera' && e.input?.audio) && !s.live.black)
  const video = !!pb.asset && pb.status === 'playing'
  return soundOnAir({ videoPlaying: video, videoMuted: pb.muted, videoVolume: pb.volume, cameraSound })
}
