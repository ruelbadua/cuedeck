import { useState } from 'react'
import { ChevronDown, Plus, Video, BookOpen, Film, Globe, Images, Music, Presentation, Type, Volume2, FileUp, Hourglass, Image as ImageIcon } from 'lucide-react'
import { DEFAULT_FORMAT } from '@shared/format'
import { normalizeWebUrl, webLabel } from '@shared/web'
import type { MediaType } from '@shared/types'
import { Modal } from './Panels'
import { FloatingMenu, MenuIcon, MenuLabel, menuItem, type MenuAnchor } from './FloatingMenu'
import { useAddTarget, type AddTarget } from './addTarget'
import { addBlocked, appendToPresentation, imageSlide, playbackSlide, webSlide } from './contentSlides'
import { useMedia } from './mediaStore'
import { usePresentations } from './presentationStore'
import { useOperator, type Dialog } from './store'

const field = 'rounded border border-line bg-base px-2 py-1.5 text-sm text-ink'

interface Action { id: string; label: string; icon: typeof Music; hint: string }
/** Always in view: the four things added most. Everything is in the Add menu. */
const QUICK = ['song', 'bible', 'slide', 'image']
const GROUPS: { name: string; ids: string[] }[] = [
  { name: 'Words', ids: ['song', 'bible', 'slide', 'presentation'] },
  { name: 'Service', ids: ['countdown'] },
  { name: 'Media', ids: ['image', 'video', 'audio', 'camera'] },
  { name: 'Bring in', ids: ['import', 'photos', 'web'] }
]
const ACTIONS: Action[] = [
  { id: 'song', label: 'Song', icon: Music, hint: 'Add a song from the library' },
  { id: 'slide', label: 'Text slide', icon: Type, hint: 'Add a slide with your own words' },
  { id: 'presentation', label: 'Presentation', icon: Presentation, hint: 'Add a presentation' },
  { id: 'bible', label: 'Bible', icon: BookOpen, hint: 'Add a Bible passage' },
  { id: 'image', label: 'Image', icon: ImageIcon, hint: 'Add a picture from the media library' },
  { id: 'video', label: 'Video', icon: Film, hint: 'Add a video from the media library' },
  { id: 'audio', label: 'Audio', icon: Volume2, hint: 'Add an audio file from the media library' },
  { id: 'import', label: 'PowerPoint or PDF', icon: FileUp, hint: 'Bring in a PowerPoint or PDF file as a new presentation' },
  { id: 'countdown', label: 'Countdown', icon: Hourglass, hint: 'Start the countdown screen when this item goes live' },
  { id: 'camera', label: 'Camera', icon: Video, hint: 'Show a live camera or capture card' },
  { id: 'web', label: 'Web content', icon: Globe, hint: 'Show a web page on the audience screen' },
  { id: 'photos', label: 'Photo slideshow', icon: Images, hint: 'Turn photos into a slideshow presentation' }
]

/**
 * One Add content toolbar for both workspaces. In Playlist it adds items to the open service; in Presentation it adds slides
 * to the open presentation. Every choice uses the same pickers and dialogs, so nothing is built twice.
 */
export function AddContentBar({ target, compact = false }: { target: AddTarget; compact?: boolean }) {
  const { setDialog, addMediaItem } = useOperator()
  const openPicker = useMedia((s) => s.openPicker)
  // These are read so the buttons enable and disable when a playlist or presentation is opened.
  useOperator((s) => s.playlist); useOperator((s) => s.playlistTrash); usePresentations((s) => s.pres)
  const blocked = addBlocked(target)
  const place = target === 'service' ? 'the service' : 'the presentation'
  const pickMedia = (type: MediaType) => openPicker({
    title: `Add ${type === 'image' ? 'a picture' : type === 'video' ? 'a video' : 'an audio file'} to ${place}`, types: [type],
    onPick: (a) => { if (target === 'service') void addMediaItem(a.id); else appendToPresentation([type === 'image' ? imageSlide(a) : playbackSlide(a)]) }
  })
  const run = (id: string) => {
    useAddTarget.getState().set(target)
    const open = (d: Dialog) => setDialog(d)
    switch (id) {
      case 'song': return open('addSong')
      case 'slide': return open('addSlide')
      case 'presentation': return open('addPresentation')
      case 'bible': return open('addBible')
      case 'image': return pickMedia('image')
      case 'video': return pickMedia('video')
      case 'audio': return pickMedia('audio')
      case 'web': return open('addWeb')
      case 'camera': return open('addCamera')
      case 'countdown': return open('addCountdown')
      // Importing makes a new presentation (opened for you). It is added to the open service too, when that is where you were adding.
      case 'import': case 'photos': return open('importSlides')
    }
  }
  const off = (a: Action) => (a.id === 'countdown' && target !== 'service') || (!(a.id === 'import' || a.id === 'photos') && !!blocked) // importing makes a presentation of its own
  const [anchor, setAnchor] = useState<MenuAnchor | null>(null)
  const quick = ACTIONS.filter((a) => QUICK.includes(a.id))
  return (
    <div role="toolbar" aria-label={target === 'service' ? 'Add content to the service' : 'Add content to the presentation'} className="flex flex-wrap items-center gap-1.5">
      <button aria-haspopup="menu" aria-expanded={!!anchor} onClick={(e) => setAnchor(anchor ? null : { rect: e.currentTarget.getBoundingClientRect() })}
        className="flex h-8 items-center gap-1.5 rounded-lg bg-preview px-3 text-xs font-semibold text-onaccent shadow-sm transition hover:brightness-110">
        <Plus size={15} aria-hidden /> Add <ChevronDown size={14} aria-hidden className={`transition-transform ${anchor ? 'rotate-180' : ''}`} />
      </button>
      <span className="mx-0.5 h-5 w-px bg-line" aria-hidden />
      {quick.map((a) => (
        <button key={a.id} disabled={off(a)} onClick={() => run(a.id)} title={off(a) ? (blocked ?? '') : a.hint} aria-label={a.label}
          className="flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-xs text-ink transition-colors hover:bg-raised disabled:opacity-40 disabled:hover:bg-transparent">
          <a.icon size={15} aria-hidden /> <span className={compact ? 'hidden xl:inline' : ''}>{a.label}</span>
        </button>
      ))}
      {anchor && (
        <FloatingMenu anchor={anchor} below onClose={() => setAnchor(null)} label="Add content" width={460}>
          <div className="grid grid-cols-2 gap-x-1">
            {GROUPS.map((g) => (
              <div key={g.name} className="flex flex-col gap-0.5">
                <MenuLabel>{g.name}</MenuLabel>
                {ACTIONS.filter((a) => g.ids.includes(a.id)).map((a) => (
                  <button key={a.id} role="menuitem" disabled={off(a)} title={off(a) ? (a.id === 'countdown' && target !== 'service' ? 'A countdown is added to a service' : blocked ?? '') : undefined} className={`${menuItem} items-start`} onClick={() => { setAnchor(null); run(a.id) }}>
                    <MenuIcon><a.icon size={15} aria-hidden /></MenuIcon>
                    <span className="min-w-0"><span className="block font-medium">{a.label}</span><span className="block text-[11px] leading-snug text-muted">{a.hint}</span></span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        </FloatingMenu>
      )}
    </div>
  )
}

/** Web content: shows a page on the audience screen. In a service it becomes a one-slide presentation, so it plays like everything else. */
export function WebContentDialog() {
  const { setDialog, addPresentationItem } = useOperator()
  const target = useAddTarget((t) => t.target)
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const url = normalizeWebUrl(text)
  const submit = async () => {
    if (!url) { setError('Use a full https address, like https://example.com/page.'); return }
    setBusy(true)
    try {
      const name = `Web: ${webLabel(url)}`
      if (target === 'presentation') appendToPresentation([webSlide(url, name)])
      else {
        const made = await window.api.presentations.create({ title: name, category: 'other', isTemplate: false, background: 'transparent', backgroundMedia: null, format: { ...DEFAULT_FORMAT }, slides: [webSlide(url, name)] })
        await usePresentations.getState().load()
        await addPresentationItem(made.id)
      }
      setDialog(null)
    } catch (e) { setError((e as Error).message); setBusy(false) }
  }
  return (
    <Modal title="Add web content" width={500}>
      <div className="flex flex-col gap-3 text-xs text-muted">
        <label className="flex flex-col gap-1">Web address (https)
          <input autoFocus value={text} placeholder="https://example.com/page" spellCheck={false} maxLength={500} onChange={(e) => { setText(e.target.value); setError(null) }}
            onKeyDown={(e) => { if (e.key === 'Enter') void submit() }} className={field} />
        </label>
        <p>The page appears on the audience screen when this slide goes live. The preview shows its address instead of loading it. A few sites refuse to appear inside another page; those stay blank, so try it on the audience screen first.</p>
        {error && <p role="alert" className="text-live">{error}</p>}
        <div className="flex justify-end gap-2">
          <button className="rounded border border-line bg-raised px-3 py-2 text-xs hover:border-muted" onClick={() => setDialog(null)}>Cancel</button>
          <button disabled={busy || !url} className="rounded bg-preview px-4 py-2 text-xs font-semibold text-onaccent disabled:opacity-45" onClick={() => void submit()}>{target === 'service' ? 'Add to service' : 'Add slide'}</button>
        </div>
      </div>
    </Modal>
  )
}

