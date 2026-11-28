export interface TargetResult {
  displayId: number
  fullscreen: boolean
  warning: string | null
}

/**
 * Decides where the audience screen goes. Pure, so every projector plug/unplug case is unit tested.
 * - A chosen display that is connected: full screen there (unless it is the operator's main display, or full screen is turned off).
 * - No choice (automatic): the first display that is not the main one.
 * - A chosen display that is missing: a window on the main display, with a warning. Live state is never touched.
 */
export function chooseAudienceTarget(
  displays: { id: number }[], primaryId: number, wantedId: number | null, forceWindowed: boolean
): TargetResult {
  let d = wantedId !== null ? displays.find((x) => x.id === wantedId) : undefined
  let warning: string | null = null
  if (wantedId !== null && !d) {
    warning = 'The chosen audience display is not connected. The audience screen is in a window on the main display; your playlist and live state are unchanged.'
  }
  if (!d && wantedId === null) d = displays.find((x) => x.id !== primaryId)
  if (d && d.id !== primaryId) return { displayId: d.id, fullscreen: !forceWindowed, warning }
  return { displayId: primaryId, fullscreen: false, warning }
}
