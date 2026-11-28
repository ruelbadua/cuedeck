/**
 * Ducking: background music gets quieter by itself while a video with sound or a camera's own sound is playing, and comes back
 * afterwards, with a short fade each way.
 */
export interface DuckingSettings { on: boolean; level: number; fadeMs: number } // level: percent of the music's volume while lowered
export const DEFAULT_DUCKING: DuckingSettings = { on: true, level: 25, fadeMs: 800 }

export function isDucking(x: unknown): x is DuckingSettings {
  if (typeof x !== 'object' || x === null) return false
  const d = x as Record<string, unknown>
  const n = (v: unknown, a: number, b: number) => typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b
  return typeof d.on === 'boolean' && n(d.level, 0, 90) && n(d.fadeMs, 100, 5000)
}

/** Whether something with sound is on air that the music should make room for. */
export function soundOnAir(o: { videoPlaying: boolean; videoMuted: boolean; videoVolume: number; cameraSound: boolean }): boolean {
  return (o.videoPlaying && !o.videoMuted && o.videoVolume > 0) || o.cameraSound
}

/** The music's volume now: its own volume, lowered to `level` percent while something else is heard. */
export function musicVolume(volume: number, muted: boolean, d: DuckingSettings, active: boolean): number {
  if (muted) return 0
  return d.on && active ? volume * (d.level / 100) : volume
}
