import { FoldButton } from './SidebarFold'
import { ListMusic, Music } from 'lucide-react'
import { useOperator } from './store'

export function RecentList() {
  const { recent, openRecent } = useOperator()
  return (
    <section aria-label="Recently used" className="min-h-0 flex-1 overflow-auto p-2">
      <div className="mb-1 flex items-center gap-2"><FoldButton /><h3 className="text-[11px] font-bold uppercase tracking-wider text-muted">Recently used</h3></div>
      <ul>
        {recent.map((r) => (
          <li key={`${r.type}:${r.id}`}>
            <button onClick={() => void openRecent(r)} className="flex w-full items-center gap-2.5 rounded px-2 py-1.5 text-left hover:bg-raised/60">
              {r.type === 'song' ? <Music size={15} className="shrink-0 text-muted" aria-hidden /> : <ListMusic size={15} className="shrink-0 text-muted" aria-hidden />}
              <span className="min-w-0">
                <span className="block truncate text-sm">{r.title}</span>
                <span className="block truncate text-xs text-muted">{r.subtitle}</span>
              </span>
            </button>
          </li>
        ))}
        {recent.length === 0 && <li className="px-2 py-3 text-xs text-muted">Songs and playlists you open will show up here.</li>}
      </ul>
    </section>
  )
}
