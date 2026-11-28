/** A named point in a video or sound file, to jump to while it plays. */
export interface MediaMarker { id: string; name: string; ms: number }
export const MAX_MARKERS = 50

export function parseMarkers(x: unknown): MediaMarker[] {
  if (!Array.isArray(x)) return []
  const seen = new Set<string>()
  return x.filter((m): m is MediaMarker => {
    if (typeof m !== 'object' || m === null) return false
    const o = m as Record<string, unknown>
    return typeof o.id === 'string' && /^[\w-]{1,40}$/.test(o.id) && typeof o.name === 'string' && o.name.trim().length > 0 && o.name.length <= 60 &&
      typeof o.ms === 'number' && Number.isFinite(o.ms) && o.ms >= 0 && o.ms <= 86_400_000
  }).filter((m) => (seen.has(m.id) ? false : (seen.add(m.id), true))).slice(0, MAX_MARKERS)
    .map((m) => ({ id: m.id, name: m.name.trim(), ms: Math.round(m.ms) })).sort((a, b) => a.ms - b.ms)
}

/** Markers are valid exactly when reading them changes nothing. */
export const isMarkers = (x: unknown): x is MediaMarker[] => Array.isArray(x) && JSON.stringify(parseMarkers(x)) === JSON.stringify(x)

/** The marker just before the position (to go back to the start of the part playing now) and the next one. */
export function around(markers: MediaMarker[], ms: number): { previous: MediaMarker | null; next: MediaMarker | null } {
  let previous: MediaMarker | null = null, next: MediaMarker | null = null
  for (const m of markers) { if (m.ms <= ms + 400) previous = m; else if (!next) next = m }
  return { previous, next }
}
