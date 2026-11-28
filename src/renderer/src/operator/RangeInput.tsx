import { useEffect, useRef, useState, type InputHTMLAttributes } from 'react'

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange'> & {
  value: number
  onChange: (e: { target: { value: string } }) => void
  /** 'live' (default): reports every step while dragging. 'release': reports once, when the slider is let go (for a change that
   *  moves the window itself, like the interface scale, which would otherwise pull the slider out from under the pointer). */
  commit?: 'live' | 'release'
  /** Shows the value while dragging, before it is saved (for labels such as "Interface scale (120%)"). */
  onDraft?: (v: number) => void
}

/**
 * A slider that always follows the pointer. Most sliders save a setting; while that round trip is under way the saved value lags
 * behind the pointer, and a plain controlled slider snaps back to the old value, so it stutters or jumps. This keeps its own value
 * while it is being dragged and takes the saved one again afterwards.
 */
export function RangeInput({ value, onChange, commit = 'live', onDraft, ...rest }: Props) {
  const [draft, setDraft] = useState(value)
  const active = useRef(false)
  useEffect(() => { if (!active.current) setDraft(value) }, [value])
  const finish = () => {
    if (!active.current) return
    active.current = false
    if (commit === 'release' && draft !== value) onChange({ target: { value: String(draft) } })
  }
  return (
    <input {...rest} type="range" value={draft}
      onPointerDown={() => { active.current = true }}
      onKeyDown={() => { active.current = true }}
      onChange={(e) => {
        active.current = true
        const v = Number(e.target.value)
        setDraft(v)
        onDraft?.(v)
        if (commit === 'live') onChange(e)
      }}
      onPointerUp={finish} onKeyUp={finish} onBlur={finish} />
  )
}
