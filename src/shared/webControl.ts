/** Remote control of a web page that is live on a slide (Canva, Google Slides, YouTube…), from the operator window. */
export type WebControlCommand =
  | { type: 'click'; x: number; y: number; keepHover?: boolean } // 0..1 across and down the page; keepHover: leave the pointer there (menus that open on hover)
  | { type: 'wheel'; x: number; y: number; dy: number; keepHover?: boolean } // pixels, + scrolls down
  | { type: 'key'; key: WebKey }
  | { type: 'reload' } | { type: 'back' } | { type: 'forward' }
  | { type: 'mute'; muted: boolean }
  | { type: 'media'; action: 'play' | 'pause' | 'restart' }

export const WEB_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', 'Space', 'Enter', 'Escape', 'Tab', 'Backspace',
  'k', 'f', 'm', 'j', 'l'] as const
export type WebKey = (typeof WEB_KEYS)[number]

export interface WebControlResult { ok: boolean; message?: string }
export interface WebSnapshot { image: string; width: number; height: number } // a JPEG data URL of the page as the audience sees it

const unit = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1

export function parseWebControl(x: unknown): WebControlCommand | null {
  if (typeof x !== 'object' || x === null) return null
  const c = x as Record<string, unknown>
  switch (c.type) {
    case 'click': return unit(c.x) && unit(c.y) ? { type: 'click', x: c.x, y: c.y, ...(c.keepHover === true ? { keepHover: true } : {}) } : null
    case 'wheel': return unit(c.x) && unit(c.y) && typeof c.dy === 'number' && Math.abs(c.dy) <= 5000 ? { type: 'wheel', x: c.x, y: c.y, dy: c.dy, ...(c.keepHover === true ? { keepHover: true } : {}) } : null
    case 'key': return (WEB_KEYS as readonly string[]).includes(c.key as string) ? { type: 'key', key: c.key as WebKey } : null
    case 'reload': case 'back': case 'forward': return { type: c.type }
    case 'mute': return typeof c.muted === 'boolean' ? { type: 'mute', muted: c.muted } : null
    case 'media': return c.action === 'play' || c.action === 'pause' || c.action === 'restart' ? { type: 'media', action: c.action } : null
    default: return null
  }
}

/** Chromium key details for each key the controls can send. */
export const KEY_INFO: Record<WebKey, { key: string; code: string; vk: number; text?: string }> = {
  ArrowLeft: { key: 'ArrowLeft', code: 'ArrowLeft', vk: 37 }, ArrowRight: { key: 'ArrowRight', code: 'ArrowRight', vk: 39 },
  ArrowUp: { key: 'ArrowUp', code: 'ArrowUp', vk: 38 }, ArrowDown: { key: 'ArrowDown', code: 'ArrowDown', vk: 40 },
  PageUp: { key: 'PageUp', code: 'PageUp', vk: 33 }, PageDown: { key: 'PageDown', code: 'PageDown', vk: 34 },
  Home: { key: 'Home', code: 'Home', vk: 36 }, End: { key: 'End', code: 'End', vk: 35 },
  Space: { key: ' ', code: 'Space', vk: 32, text: ' ' }, Enter: { key: 'Enter', code: 'Enter', vk: 13, text: '\r' },
  Escape: { key: 'Escape', code: 'Escape', vk: 27 }, Tab: { key: 'Tab', code: 'Tab', vk: 9 }, Backspace: { key: 'Backspace', code: 'Backspace', vk: 8 },
  k: { key: 'k', code: 'KeyK', vk: 75, text: 'k' }, f: { key: 'f', code: 'KeyF', vk: 70, text: 'f' }, m: { key: 'm', code: 'KeyM', vk: 77, text: 'm' },
  j: { key: 'j', code: 'KeyJ', vk: 74, text: 'j' }, l: { key: 'l', code: 'KeyL', vk: 76, text: 'l' }
}

/** Script run inside the web page's own frames: mute or unmute every video and audio, now and as new ones appear. */
export const muteScript = (muted: boolean): string => `(() => {
  window.__shepherdMuted = ${muted ? 'true' : 'false'};
  const apply = () => document.querySelectorAll('video,audio').forEach((m) => { m.muted = window.__shepherdMuted })
  apply()
  if (!window.__shepherdMuteObs) { window.__shepherdMuteObs = new MutationObserver(apply); window.__shepherdMuteObs.observe(document.documentElement, { childList: true, subtree: true }) }
  return true
})()`

export const mediaScript = (action: 'play' | 'pause' | 'restart'): string => `(() => {
  const list = [...document.querySelectorAll('video,audio')]
  for (const m of list) { if (${JSON.stringify(action)} === 'pause') m.pause(); else { if (${JSON.stringify(action)} === 'restart') m.currentTime = 0; m.play().catch(() => {}) } }
  return list.length
})()`
