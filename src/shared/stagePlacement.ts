import type { TargetResult } from './audienceTarget'

/**
 * Where the stage display goes. It never takes the audience's display or the operator's main display by default.
 * - A chosen display that is connected and free: full screen there.
 * - No choice (automatic): the first display that is neither the main display nor the audience's.
 * - A chosen display that is missing, or is the audience's display: a window on the main display, with a warning.
 */
export function chooseStageTarget(
  displays: { id: number }[], primaryId: number, audienceId: number | null, wantedId: number | null, forceWindowed: boolean
): TargetResult {
  const windowed = (warning: string | null): TargetResult => ({ displayId: primaryId, fullscreen: false, warning })
  if (wantedId !== null) {
    const d = displays.find((x) => x.id === wantedId)
    if (!d) return windowed('The chosen stage display is not connected. The stage screen is in a window on the main display; everything else is unchanged.')
    if (audienceId !== null && d.id === audienceId) return windowed('The stage display is set to the same screen as the audience output, so it is in a window on the main display. Choose a different display in Settings.')
    if (d.id === primaryId) return windowed(null)
    return { displayId: d.id, fullscreen: !forceWindowed, warning: null }
  }
  const free = displays.find((x) => x.id !== primaryId && x.id !== audienceId)
  return free ? { displayId: free.id, fullscreen: !forceWindowed, warning: null } : windowed(null)
}
