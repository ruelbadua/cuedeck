import { useMemo, useState } from 'react'
import { Plus, Tag, X } from 'lucide-react'
import { allTags, SUGGESTED_TAGS, tagList, tagText } from '@shared/songTags'
import { useOperator } from './store'

/** Tag colours, by name, so the same tag always looks the same in the editor and the song list. */
export const TAG_HUES = ['bg-ok/20 text-ok', 'bg-preview/20 text-preview', 'bg-warn/20 text-warn', 'bg-live/15 text-live', 'bg-raised text-ink']
export const tagHue = (t: string): string => { let h = 0; for (const c of t.toLowerCase()) h = (h * 31 + c.charCodeAt(0)) >>> 0; return TAG_HUES[h % TAG_HUES.length] }

/**
 * A song's tags as chips (Praise, Hymn, Christmas…), with × to remove one and "+ Add tag" offering the tags already used in the
 * library and common categories. Tags organise the song list (it can show one tag at a time).
 */
export function SongTags({ value, onChange }: { value: string; onChange: (tags: string) => void }) {
  const songs = useOperator((s) => s.songs)
  const tags = tagList(value)
  const [adding, setAdding] = useState(false)
  const [text, setText] = useState('')
  const known = useMemo(() => [...new Set([...allTags(songs), ...SUGGESTED_TAGS])], [songs])
  const offer = known.filter((t) => !tags.some((x) => x.toLowerCase() === t.toLowerCase()) && t.toLowerCase().includes(text.trim().toLowerCase())).slice(0, 10)
  const add = (t: string) => { if (t.trim()) onChange(tagText([...tags, t])); setText(''); setAdding(false) }
  return (
    <div className="relative flex flex-wrap items-center gap-1.5">
      <span className="mr-1 flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-muted"><Tag size={12} aria-hidden /> Tags</span>
      {tags.map((t) => (
        <span key={t} className={`flex items-center gap-1 rounded-full py-0.5 pl-2.5 pr-1 text-xs font-semibold ${tagHue(t)}`}>
          {t}<button aria-label={`Remove the tag ${t}`} className="grid h-4 w-4 place-items-center rounded-full hover:bg-black/20" onClick={() => onChange(tagText(tags.filter((x) => x !== t)))}><X size={11} /></button>
        </span>
      ))}
      {adding ? (
        <span className="relative">
          <input autoFocus aria-label="New tag" value={text} maxLength={30} placeholder="Tag name" onChange={(e) => setText(e.target.value.replace(/,/g, ''))}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(text) } if (e.key === 'Escape') { e.stopPropagation(); setAdding(false); setText('') } }}
            onBlur={() => setTimeout(() => setAdding(false), 150)}
            className="w-36 rounded-full border border-preview bg-base px-3 py-0.5 text-xs text-ink" />
          {offer.length > 0 && (
            <span role="listbox" className="pop-in absolute left-0 top-full z-20 mt-1 flex w-52 flex-col rounded-xl border border-line bg-panel p-1 shadow-pop">
              {offer.map((t) => <button key={t} role="option" aria-selected={false} onMouseDown={(e) => { e.preventDefault(); add(t) }} className="rounded-lg px-2.5 py-1.5 text-left text-xs text-ink hover:bg-raised">{t}</button>)}
            </span>
          )}
        </span>
      ) : <button className="flex items-center gap-1 rounded-full px-2 py-0.5 text-xs text-muted hover:bg-raised hover:text-ink" onClick={() => setAdding(true)}><Plus size={12} /> Add tag</button>}
    </div>
  )
}
