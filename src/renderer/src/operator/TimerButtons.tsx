import { Pause, Play, RotateCcw } from 'lucide-react'
import { runtimeOf } from '@shared/overlays'
import type { TimerDef } from '@shared/types'
import { useOverlays } from './overlayStore'

/**
 * Start / Pause / Resume and Reset for one timer. Every place that controls a timer uses this, and they all read the same running
 * state, so pausing the countdown in the Countdown editor shows as paused in Timers, on timer props and in the strip at once.
 * Clocks and "count down to a time" timers run by themselves and get no buttons.
 */
export function TimerButtons({ timer, size = 'normal', labels = false }: { timer: TimerDef | undefined; size?: 'small' | 'normal'; labels?: boolean }) {
  const state = useOverlays((s) => s.state)
  const cmd = useOverlays((s) => s.cmd)
  if (!timer || (timer.kind !== 'countdown' && timer.kind !== 'countup')) return null
  const rt = runtimeOf(state, timer.id)
  const running = rt.status === 'running'
  const word = running ? 'Pause' : rt.status === 'paused' ? 'Resume' : 'Start'
  const cls = size === 'small' ? 'rounded border border-line bg-raised p-1.5 hover:border-muted' : 'flex items-center gap-1.5 rounded-lg border border-line bg-raised px-2.5 py-1.5 text-xs text-ink hover:border-muted'
  const i = size === 'small' ? 13 : 14
  return (
    <span className="flex shrink-0 gap-1">
      <button className={`${cls} ${running ? 'border-ok/60 text-ok' : ''}`} aria-label={`${word} ${timer.name}`} title={word} aria-pressed={running}
        onClick={() => void cmd({ type: running ? 'timerPause' : 'timerStart', id: timer.id })}>{running ? <Pause size={i} /> : <Play size={i} />}{labels && word}</button>
      <button className={cls} aria-label={`Reset ${timer.name}`} title="Back to the start" onClick={() => void cmd({ type: 'timerReset', id: timer.id })}><RotateCcw size={i} />{labels && 'Reset'}</button>
    </span>
  )
}
