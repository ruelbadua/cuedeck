import { useEffect } from 'react'
import { fontFaceCss, type FontFile } from '@shared/fonts'

/** Loads the fonts the app added for imported presentations into this window (every window: operator, screens, stage). */
export function AddedFonts() {
  useEffect(() => {
    const el = document.createElement('style')
    el.id = 'added-fonts'
    document.head.appendChild(el)
    const apply = (list: FontFile[] | null | undefined) => { el.textContent = fontFaceCss(list ?? [], (f) => `media://font/${f}`) }
    void window.api.fonts?.list().then(apply).catch(() => undefined)
    const off = window.api.fonts?.onChanged(apply)
    return () => { off?.(); el.remove() }
  }, [])
  return null
}
