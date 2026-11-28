/** How the phone and tablet remote looks: colours, sizes, its title, and which sections show in which order. */
export type RemoteSectionId = 'live' | 'controls' | 'screen' | 'zoom' | 'camera' | 'slides' | 'macros' | 'timers' | 'messages' | 'props' | 'quick' | 'chat' | 'audio' | 'stream'
export type RemoteTheme = 'dark' | 'midnight' | 'light'

export interface RemoteDesign {
  theme: RemoteTheme
  accent: string // #rrggbb, the main buttons (Next, Connect, Send)
  buttonSize: 'compact' | 'normal' | 'large'
  textSize: number // percent, 80..140
  title: string // shown on the sign-in screen ('' = the church name)
  sections: { id: RemoteSectionId; show: boolean }[]
}

export const REMOTE_SECTIONS: { id: RemoteSectionId; label: string; hint: string }[] = [
  { id: 'live', label: 'What is live', hint: 'The words on screen now, and what comes next' },
  { id: 'controls', label: 'Back and Next', hint: 'The two big buttons' },
  { id: 'screen', label: 'Screen', hint: 'Black, Clear text, Clear all' },
  { id: 'zoom', label: 'Zoom', hint: 'Zoom into the live slide' },
  { id: 'camera', label: 'Camera on the stream', hint: 'Only when a camera is set up' },
  { id: 'slides', label: 'Slides', hint: 'Every slide of the open list, tap to go there' },
  { id: 'macros', label: 'Macros', hint: 'One-tap sequences' },
  { id: 'timers', label: 'Timers', hint: 'Start and pause timers' },
  { id: 'messages', label: 'Messages', hint: 'Show and hide messages' },
  { id: 'props', label: 'Props', hint: 'Logos, lower thirds, scoreboards…' },
  { id: 'quick', label: 'Announce on screen', hint: 'Only when allowed in Network settings' },
  { id: 'chat', label: 'Chat with the operator', hint: 'Messages both ways' },
  { id: 'audio', label: 'Audio', hint: 'Background music player' },
  { id: 'stream', label: 'Stream and recording', hint: 'Only when allowed in Network settings' }
]

export const DEFAULT_REMOTE_DESIGN: RemoteDesign = {
  theme: 'dark', accent: '#2a5db0', buttonSize: 'normal', textSize: 100, title: '',
  sections: REMOTE_SECTIONS.map((s) => ({ id: s.id, show: true }))
}

const HEX = /^#[0-9a-fA-F]{6}$/
export function isRemoteDesign(x: unknown): x is RemoteDesign {
  if (typeof x !== 'object' || x === null) return false
  const d = x as Record<string, unknown>
  const ids = REMOTE_SECTIONS.map((s) => s.id) as string[]
  return ['dark', 'midnight', 'light'].includes(d.theme as string) && typeof d.accent === 'string' && HEX.test(d.accent) &&
    ['compact', 'normal', 'large'].includes(d.buttonSize as string) && typeof d.textSize === 'number' && d.textSize >= 80 && d.textSize <= 140 &&
    typeof d.title === 'string' && d.title.length <= 60 && !/[<>]/.test(d.title) &&
    Array.isArray(d.sections) && d.sections.length <= ids.length &&
    d.sections.every((s: unknown) => { const o = s as Record<string, unknown>; return !!o && ids.includes(o.id as string) && typeof o.show === 'boolean' }) &&
    new Set((d.sections as { id: string }[]).map((s) => s.id)).size === d.sections.length
}

/** A design with every section present: sections added in later versions join at the end, shown. */
export function fullDesign(d: RemoteDesign | null | undefined): RemoteDesign {
  const base = d && isRemoteDesign(d) ? d : DEFAULT_REMOTE_DESIGN
  const have = new Set(base.sections.map((s) => s.id))
  return { ...base, sections: [...base.sections, ...REMOTE_SECTIONS.filter((s) => !have.has(s.id)).map((s) => ({ id: s.id, show: true }))] }
}

const THEMES: Record<RemoteTheme, { bg: string; card: string; btn: string; text: string; muted: string; head: string; border: string }> = {
  dark: { bg: '#0f1419', card: '#171e27', btn: '#243040', text: '#e8edf2', muted: '#8798a8', head: '#9fb0c0', border: '#243040' },
  midnight: { bg: '#05070d', card: '#0d1220', btn: '#18203a', text: '#eef2ff', muted: '#8a93b8', head: '#a5b4fc', border: '#1e2846' },
  light: { bg: '#f3f5f8', card: '#ffffff', btn: '#e3e8ef', text: '#121822', muted: '#5b6778', head: '#3c4a5c', border: '#d5dce5' }
}

/** The design as CSS that follows the page's own rules (only colours and sizes, all validated, so nothing can be injected). */
export function remoteDesignCss(design: RemoteDesign): string {
  const d = fullDesign(design)
  const t = THEMES[d.theme]
  const h = d.buttonSize === 'compact' ? 42 : d.buttonSize === 'large' ? 66 : 52
  const big = d.buttonSize === 'compact' ? 60 : d.buttonSize === 'large' ? 96 : 76
  const fs = (d.textSize / 100).toFixed(2)
  return `html,body{background:${t.bg};color:${t.text};font-size:${Math.round(16 * Number(fs))}px}
h1{color:${t.head}}
button{background:${t.btn};min-height:${h}px}button.big{min-height:${big}px}button.go{background:${d.accent};color:#fff}
.card{background:${t.card}}.muted,.cm b{color:${t.muted}}.next{color:${t.head};border-top-color:${t.border}}
input{background:${t.card};border-color:${t.border};color:${t.text}}.tag{background:${t.btn}}
button.on,.tag.green{background:${d.theme === 'light' ? '#15803d' : '#2f6f4f'};color:#fff}button.warn,.tag.red,#flash{background:${d.theme === 'light' ? '#b91c1c' : '#7a2b2b'};color:#fff}
button.on .muted,button.warn .muted{color:rgba(255,255,255,.78)}
.now{font-size:${(19 * Number(fs)).toFixed(1)}px}`
}
