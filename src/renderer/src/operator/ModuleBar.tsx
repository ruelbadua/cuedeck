import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useFit } from './useFit'
import { Clapperboard, FolderOpen, Image as ImageIcon, Sparkles, Wallpaper, Smartphone, BookOpen, ChevronDown, MessageSquareText, Clock, Film, Layers, ListMusic, Megaphone, Monitor, Music, Palette, Presentation, Radio, Timer, Tv } from 'lucide-react'
import type { Key } from '@shared/i18n'
import { activeModule, MEDIA_FILTERS, openMode, openModule, type ModuleId } from './navigation'
import { useMedia } from './mediaStore'
import { usePresentations } from './presentationStore'
import { useShowView } from './showView'
import { useOperator } from './store'
import { useT } from './useT'

const tab = (on: boolean, tight = false) => `relative flex shrink-0 items-center gap-2 whitespace-nowrap ${tight ? 'px-2.5' : 'px-3.5'} py-2.5 text-sm transition-colors ${on ? 'font-semibold text-ink' : 'text-muted hover:text-ink'}`
const underline = <span aria-hidden className="absolute inset-x-2 bottom-0 h-[3px] rounded-t-full bg-preview" />

/** A button that opens a small list of choices under it. Closes on outside click or Escape. */
function DropMenu({ label, icon, on, align = 'left', iconOnly = false, tight = false, children }: { label: string; icon: ReactNode; on: boolean; align?: 'left' | 'right'; iconOnly?: boolean; tight?: boolean; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc) }
  }, [open])
  return (
    <div ref={ref} className="relative">
      <button aria-haspopup="menu" aria-expanded={open} aria-current={on ? 'page' : undefined} aria-label={label} title={label} onClick={() => setOpen((o) => !o)} className={tab(on, tight)}>
        {icon}{!iconOnly && <span>{label}</span>}<ChevronDown size={13} aria-hidden className={`transition-transform ${open ? 'rotate-180' : ''}`} />
        {on && underline}
      </button>
      {open && <div role="menu" className={`absolute ${align === 'right' ? 'right-0' : 'left-0'} top-full z-30 mt-0.5 min-w-[220px] max-w-[calc(100vw-16px)] whitespace-nowrap rounded-xl border border-line bg-panel p-1 shadow-pop`}>{children(() => setOpen(false))}</div>}
    </div>
  )
}
const menuItem = (on: boolean) => `flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm ${on ? 'bg-preview/15 font-medium text-ink' : 'text-muted hover:bg-raised hover:text-ink'}`

const MODULES: { id: Exclude<ModuleId, 'media'>; key: Key; icon: typeof Music }[] = [
  { id: 'playlist', key: 'nav.playlists', icon: ListMusic },
  { id: 'presentation', key: 'nav.presentations', icon: Presentation },
  { id: 'songs', key: 'nav.songs', icon: Music },
  { id: 'scripture', key: 'nav.bible', icon: BookOpen }
]
const SHOW_MODULES: { id: 'countdown' | 'overlays' | 'audience' | 'stage'; key: Key; icon: typeof Timer }[] = [
  { id: 'countdown', key: 'mod.countdown', icon: Timer },
  { id: 'overlays', key: 'mod.overlays', icon: MessageSquareText },
  { id: 'audience', key: 'mod.audience', icon: Monitor },
  { id: 'stage', key: 'mod.stage', icon: Tv }
]

/** The second bar: one tab for each workspace. Media Library holds its own kinds of media; More holds the workspaces used less often. */
/** An icon (in its colour) for each part of the media library. */
const MEDIA_ICONS: Record<string, { Icon: typeof Film; color: string }> = {
  all: { Icon: FolderOpen, color: 'var(--ic-orange)' }, images: { Icon: ImageIcon, color: 'var(--ic-blue)' }, videos: { Icon: Clapperboard, color: 'var(--ic-red)' },
  audio: { Icon: Music, color: 'var(--ic-green)' }, backgrounds: { Icon: Wallpaper, color: 'var(--ic-violet)' }, motion: { Icon: Sparkles, color: 'var(--ic-yellow)' }
}

export function ModuleBar() {
  const t = useT()
  const mode = useOperator((s) => s.mode)
  const view = useShowView((s) => s.view)
  const presCategory = usePresentations((s) => s.category)
  const mediaType = useMedia((s) => s.type)
  const mediaCategory = useMedia((s) => s.category)
  const current = activeModule(mode, view, presCategory)
  const mediaOn = current === 'media'
  const nav = useRef<HTMLElement>(null)
  // 0: every label · 1: Countdown, Audience and Stage as icons · 2: Songs and Scripture too · 3: every tab but the open one.
  const fit = useFit(nav, 3)
  const tight = fit >= 1
  const shows = (id: ModuleId | 'more', level: number) => current === id || fit < level
  const moduleTab = (m: { id: ModuleId; key: Key; icon: typeof Music }, level: number) => (
    <button key={m.id} aria-current={current === m.id ? 'page' : undefined} aria-label={t(m.key)} title={t(m.key)} onClick={() => void openModule(m.id)} className={tab(current === m.id, tight)}>
      <m.icon size={16} aria-hidden className={current === m.id ? 'text-preview' : ''} />{shows(m.id, level) && <span>{t(m.key)}</span>}{current === m.id && underline}
    </button>
  )
  return (
    <nav ref={nav} aria-label="Workspaces" data-tour="library" className="col-span-full flex min-w-0 items-stretch gap-0.5 border-b border-line bg-panel px-2">
      {MODULES.slice(0, 2).map((m) => moduleTab(m, 3))}
      {MODULES.slice(2).map((m) => moduleTab(m, 2))}
      <DropMenu label={t('nav.media')} on={mediaOn} tight={tight} iconOnly={!shows('media', 3)} icon={<Film size={16} aria-hidden className={mediaOn ? 'text-preview' : ''} />}>
        {(close) => MEDIA_FILTERS.map((f) => {
          const sel = mediaOn && f.filter.type === mediaType && f.filter.category === mediaCategory
          const { Icon, color } = MEDIA_ICONS[f.id] ?? MEDIA_ICONS.all
          return <button key={f.id} role="menuitem" onClick={() => { close(); void openModule('media', { media: f.filter }) }} className={menuItem(sel)}><Icon size={15} aria-hidden style={{ color }} /> {t(f.key)}</button>
        })}
      </DropMenu>
      {SHOW_MODULES.map((m) => moduleTab(m, 1))}
      <div className="ml-auto" />
      <DropMenu align="right" label={t('mod.more')} on={current === null} tight={tight} iconOnly={current !== null && fit >= 3} icon={<Layers size={16} aria-hidden className={current === null ? 'text-preview' : ''} />}>
        {(close) => (
          <>
            {([
              ['scratch', t('nav.scratch'), Layers, () => openMode('scratch')],
              ['announcements', t('nav.announcements'), Megaphone, () => openMode('presentations', { presCategory: 'announcements' })],
              ['themes', t('nav.themes'), Palette, () => openMode('themes')],
              ['control', t('nav.control'), Radio, () => openMode('control')],
              ['recent', t('nav.recent'), Clock, () => openMode('recent')],
              ['remote', 'Phone remote design', Smartphone, () => { useOperator.getState().setDialog('remoteDesign') }]
            ] as const).map(([id, label, Icon, go]) => {
              const sel = id === 'announcements' ? mode === 'presentations' && presCategory === 'announcements' : mode === id
              return <button key={id} role="menuitem" onClick={() => { close(); void go() }} className={menuItem(sel)}><Icon size={15} aria-hidden /> {label}</button>
            })}
          </>
        )}
      </DropMenu>
    </nav>
  )
}
