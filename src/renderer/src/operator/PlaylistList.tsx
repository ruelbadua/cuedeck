import { FoldButton } from './SidebarFold'
import { CalendarDays, LayoutTemplate, ListMusic, ListOrdered, Plus, Trash2 } from 'lucide-react'
import { ServiceOrderList } from './PlaylistBody'
import { GroupedList, type ListEntry } from './GroupedList'
import { useOperator } from './store'
import { usePlaylistTab, type PlaylistTab as Tab } from './layoutStore'

/** SERVICES: the plans for each Sunday and the reusable templates, with groups, rename, duplicate, delete and drag-and-drop order. */
export function PlaylistList({ onOpen }: { onOpen?: (id: number) => void | Promise<void> } = {}) {
  const { playlists, playlist, playlistTrash, setPlaylistTrash, setDialog, openPlaylist, renamePlaylistById, duplicatePlaylistById, deletePlaylistById, setPlaylistGroup, reorderPlaylists } = useOperator()
  const entry = (p: (typeof playlists)[number]): ListEntry => ({ id: p.id, title: p.name, subtitle: `${p.serviceDate ?? 'No date'} · ${p.itemCount} item${p.itemCount === 1 ? '' : 's'}`, group: p.group })
  const services = playlists.filter((p) => !p.isTemplate || playlistTrash).map(entry)
  const templates = playlists.filter((p) => p.isTemplate && !playlistTrash).map(entry)
  const edit = !playlistTrash
  return (
    <section aria-label="Services" className="flex min-h-0 flex-1 flex-col">
      <div className="flex gap-2 p-2">
        <button onClick={() => setDialog('newPlaylist')} className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-preview px-2 py-1.5 text-xs font-semibold text-onaccent">
          <Plus size={14} aria-hidden /> New service
        </button>
        <button onClick={() => setPlaylistTrash(!playlistTrash)} aria-pressed={playlistTrash} title="Show deleted playlists"
          className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs ${playlistTrash ? 'border-warn text-warn' : 'border-line text-muted hover:text-ink'}`}>
          <Trash2 size={14} aria-hidden /> Deleted
        </button>
      </div>
      <GroupedList icon={(e) => <ListMusic size={15} aria-hidden className="shrink-0" style={{ color: e.locked ? 'var(--ic-violet)' : 'var(--ic-blue)' }} />} label="Services" heading={playlistTrash ? 'Deleted' : 'Services'} storageKey="services" entries={services} activeId={playlist?.id ?? null}
        onOpen={(id) => void (onOpen ?? openPlaylist)(id)} onRename={edit ? renamePlaylistById : undefined} onDuplicate={edit ? duplicatePlaylistById : undefined}
        onDelete={edit ? deletePlaylistById : undefined} onGroup={edit ? setPlaylistGroup : undefined} onReorder={edit ? reorderPlaylists : undefined}
        empty={playlistTrash ? 'No deleted playlists.' : 'No playlists yet. Choose New service to plan one.'} />
      {!playlistTrash && templates.length > 0 && (
        <div className="flex max-h-[34%] min-h-0 flex-col border-t border-line">
          <GroupedList icon={() => <LayoutTemplate size={15} aria-hidden className="shrink-0" style={{ color: 'var(--ic-violet)' }} />} collapsible label="Templates" heading="Templates" storageKey="service-templates" entries={templates} activeId={playlist?.id ?? null}
            onOpen={(id) => void (onOpen ?? openPlaylist)(id)} onRename={renamePlaylistById} onDuplicate={duplicatePlaylistById} onDelete={deletePlaylistById}
            onGroup={setPlaylistGroup} onReorder={reorderPlaylists} empty="" />
        </div>
      )}
    </section>
  )
}

/**
 * The left column in Playlists: the open service's running order (the everyday view during a service), or the list of services.
 * Opening a service from the list switches to its order.
 */
export function PlaylistSidebar() {
  const playlist = useOperator((s) => s.playlist)
  const { tab, setTab } = usePlaylistTab()
  const shown: Tab = playlist ? tab : 'services'
  const tabBtn = (t: Tab, label: string, Icon: typeof Plus) => (
    <button role="tab" aria-selected={shown === t} disabled={t === 'order' && !playlist} onClick={() => setTab(t)}
      className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-semibold disabled:opacity-40 ${shown === t ? 'bg-preview text-onaccent' : 'text-muted hover:text-ink'}`}>
      <Icon size={14} aria-hidden /> {label}
    </button>
  )
  return (
    <section aria-label="Playlists" className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-1.5 px-2 pt-2">
        <FoldButton />
        <div role="tablist" aria-label="Show" className="flex min-w-0 flex-1 gap-1 rounded-lg border border-line bg-raised p-1">
          {tabBtn('order', 'Service order', ListOrdered)}{tabBtn('services', 'Services', CalendarDays)}
        </div>
      </div>
      {shown === 'order' ? <ServiceOrderList /> : <PlaylistListWithOpen onOpened={() => setTab('order')} />}
    </section>
  )
}

/** The list of services; opening one shows its running order. */
function PlaylistListWithOpen({ onOpened }: { onOpened: () => void }) {
  const openPlaylist = useOperator((s) => s.openPlaylist)
  const wrapped = async (id: number) => { await openPlaylist(id); onOpened() }
  return <PlaylistList onOpen={wrapped} />
}
