import { Properties } from './Panels'
import { UpNext } from './UpNext'
import { useOperator } from './store'
import { ScriptureRail } from './ScriptureRail'
import { FoldedRail, FoldRailButton, MonitorDock } from './Monitors'
import { useRail } from './layoutStore'
import { ResizeHandle } from './SidebarFold'
import { ServiceClockPanel } from './ServiceTiming'
import { updateUi, useUi } from './uiPrefs'
import { RAIL_MAX, RAIL_MIN } from '@shared/uiPrefs'

/** The right side: what comes next on top, and the details of whatever is selected below it. */
export function RightRail() {
  const mode = useOperator((s) => s.mode)
  const docked = useOperator((s) => s.settings.monitorDock !== 'top')
  const folded = useRail((s) => s.collapsed)
  const ui = useUi()
  if (folded) return <FoldedRail />
  const width = ui.railWidth ?? (docked || mode === 'bible' ? 380 : 320)
  return (
    <div className="relative flex min-h-0 flex-col [&>*:last-child]:min-h-0 [&>*:last-child]:flex-1">
      <ResizeHandle side="left" cssVar="--rail-w" width={width} min={RAIL_MIN} max={RAIL_MAX} label="Width of the right column"
        onDone={(w) => updateUi((u) => ({ ...u, railWidth: w }), 0)} onReset={() => updateUi((u) => ({ ...u, railWidth: null }), 0)} />
      <RailBody />
    </div>
  )
}

function RailBody() {
  const mode = useOperator((s) => s.mode)
  const hidden = useUi().hidden
  const docked = useOperator((s) => s.settings.monitorDock !== 'top')
  const showsSlides = mode === 'songs' || mode === 'scratch' || mode === 'playlists' || mode === 'presentations'
  if (mode === 'bible') return <ScriptureRail />
  // With the monitors docked, the whole column scrolls (the monitors are never squeezed or clipped) and the properties keep a usable height.
  if (docked) return (
    <div className="flex min-h-0 flex-col overflow-y-auto overflow-x-hidden border-l border-line bg-panel">
      <MonitorDock />
      {mode === 'playlists' && !hidden.includes('serviceClock') && <ServiceClockPanel />}
      {showsSlides && !hidden.includes('upNext') && <UpNext />}
      {!hidden.includes('properties') && <div className="flex min-h-[420px] shrink-0 flex-col [&>*]:min-h-0 [&>*]:flex-1 [&_aside]:border-l-0"><Properties /></div>}
    </div>
  )
  return (
    <div className="flex min-h-0 flex-col overflow-hidden border-l border-line bg-panel">
      <div className="flex shrink-0 justify-start px-2 pt-1.5"><FoldRailButton /></div>
      {mode === 'playlists' && !hidden.includes('serviceClock') && <ServiceClockPanel />}
      {showsSlides && !hidden.includes('upNext') && <UpNext />}
      {!hidden.includes('properties') && <div className="flex min-h-0 flex-1 flex-col overflow-hidden [&>*]:min-h-0 [&>*]:flex-1 [&_aside]:border-l-0"><Properties /></div>}
    </div>
  )
}
