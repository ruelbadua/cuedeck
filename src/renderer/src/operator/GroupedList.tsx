import { FoldButton } from './SidebarFold'
import { FloatingMenu, MenuDivider, MenuIcon, MenuLabel, menuDanger, menuItem, type MenuAnchor } from './FloatingMenu'
import { Fragment, useEffect, useMemo, useState, type DragEvent, type KeyboardEvent, type ReactNode } from 'react'
import { ChevronDown, ChevronRight, Copy, FolderMinus, FolderPlus, GripVertical, Image as ImageIcon, Layers, MoreHorizontal, Pencil, Trash2 } from 'lucide-react'
import { changedGroups, groupNames, planDrop, sectionsOf, type Arranged, type Dragged, type DropTarget } from '@shared/organize'
import { colorVar, type SlideColor } from '@shared/slideColors'
import { askName } from './prompt'
import { confirmAsk } from './confirm'

export interface ListEntry { id: number; title: string; subtitle: string; group: string; locked?: boolean }

interface Props {
  label: string
  heading: string
  storageKey: string
  entries: ListEntry[]
  activeId: number | null
  onOpen: (id: number) => void
  onRename?: (id: number, name: string) => void | Promise<void>
  onDuplicate?: (id: number) => void | Promise<void>
  onDelete?: (id: number) => void | Promise<void>
  onGroup?: (ids: number[], group: string) => void | Promise<void>
  /** One background for the picked entries (Ctrl+Click or Shift+Click several, then Background…). */
  onBackground?: (ids: number[]) => void | Promise<void>
  onReorder?: (ids: number[]) => void | Promise<void>
  /** Saves a drag in one step: the new order, and the entries whose group changed. Without it, onGroup and onReorder are used. */
  onArrange?: (next: Arranged<number>, changed: Map<string, number[]>) => void | Promise<void>
  deleteWord?: string
  empty: string
  /** 'sections' (default): entries with no group first, then each group. 'runs': the order is meaningful (a service), groups sit where they are. */
  mode?: 'sections' | 'runs'
  numbered?: boolean // show 1, 2, 3… in running order
  compact?: boolean // the service-order look: one line per entry, the icon in front
  icon?: (e: ListEntry) => ReactNode
  color?: (e: ListEntry) => SlideColor | null // shown as dots on a folded group, so colours stay visible when collapsed
  badge?: (e: ListEntry) => ReactNode
  onActivate?: (id: number) => void // double-click
  menuExtra?: (e: ListEntry, close: () => void) => ReactNode
  onKeyDown?: (e: KeyboardEvent) => void
  rowId?: (e: ListEntry) => string
  rowTone?: (e: ListEntry) => 'live' | 'selected' | null
  headerActions?: ReactNode
  count?: boolean // show the number of entries next to the heading
  fold?: boolean // the left column's fold button sits at the start of this heading
  /** The heading folds the list away (and back); remembered between runs. */
  collapsible?: boolean
}

const loadFold = (k: string): Record<string, boolean> => { try { return JSON.parse(localStorage.getItem(`shepherd.folded.${k}`) ?? '{}') } catch { return {} } }

export { menuItem } from './FloatingMenu'

type Block = { name: string; items: ListEntry[] }
type Hover = { key: string; pos: 'top' | 'bottom' | 'into' } | null
const LINE_TOP = 'shadow-[inset_0_2px_0_0_rgb(var(--accent-rgb))]'
const LINE_BOTTOM = 'shadow-[inset_0_-2px_0_0_rgb(var(--accent-rgb))]'

/**
 * The lists on the left of the Playlist and Presentation workspaces: entries under collapsible groups, with rename, duplicate, delete,
 * group and ungroup. Drag an entry above another, onto a group heading (to put it in the group), above a heading or to the end (to take
 * it out of its group), or drag a heading to move the whole group. Ctrl/Cmd+click picks several rows for one Group action.
 */
export function GroupedList(p: Props) {
  const mode = p.mode ?? 'sections'
  const [folded, setFolded] = useState(() => loadFold(p.storageKey))
  useEffect(() => setFolded(loadFold(p.storageKey)), [p.storageKey])
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const foldKey = `shepherd.folded.${p.storageKey}`
  const [listFolded, setListFolded] = useState(() => { if (!p.collapsible) return false; try { return localStorage.getItem(foldKey) === '1' } catch { return false } })
  const [menu, setMenu] = useState<{ id: number; anchor: MenuAnchor } | null>(null)
  const [drag, setDrag] = useState<Dragged<number> | null>(null)
  const [hover, setHover] = useState<Hover>(null)

  // What is shown, top to bottom: loose entries and group blocks.
  const blocks: Block[] = useMemo(() => {
    if (mode === 'sections') return sectionsOf(p.entries, (e) => e.group).filter((s) => s.items.length).flatMap((s) => (s.name ? [s] : s.items.map((e) => ({ name: '', items: [e] }))))
    const out: Block[] = []
    for (const e of p.entries) {
      const last = out[out.length - 1]
      if (e.group && last && last.name === e.group) last.items.push(e)
      else out.push({ name: e.group, items: [e] })
    }
    return out
  }, [p.entries, mode])
  const flat = useMemo(() => blocks.flatMap((b) => b.items), [blocks])
  const names = groupNames(p.entries, (e) => e.group)
  const canDrag = !!(p.onArrange || p.onReorder)
  const fold = (name: string) => setFolded((f) => { const n = { ...f, [name]: !f[name] }; try { localStorage.setItem(`shepherd.folded.${p.storageKey}`, JSON.stringify(n)) } catch { /* not remembered */ } return n })

  const regroup = async (ids: number[], group: string) => { await p.onGroup?.(ids, group) }
  const apply = async (next: Arranged<number>) => {
    const changed = changedGroups(flat, next)
    if (p.onArrange) { await p.onArrange(next, changed); return }
    for (const [g, ids] of changed) await p.onGroup?.(ids, g)
    await p.onReorder?.(next.order)
  }
  const reset = () => { setDrag(null); setHover(null) }

  /** Turns "the lower half of this row" into a target: above the next row, into the group it ends, or the end of the list. */
  const targetFor = (h: NonNullable<Hover>): DropTarget<number> => {
    if (h.key.startsWith('g:')) {
      const name = h.key.slice(2)
      return h.pos === 'top' ? { kind: 'beforeGroup', name } : { kind: 'into', name }
    }
    const id = Number(h.key.slice(2))
    if (h.pos === 'top') return { kind: 'before', id }
    const e = flat.find((x) => x.id === id)
    const i = flat.findIndex((x) => x.id === id)
    const next = flat[i + 1]
    if (e?.group && (!next || next.group !== e.group)) return { kind: 'into', name: e.group } // the last row of a group: stay in it, at its end
    if (!next) return { kind: 'end' }
    if (next.group && next.group !== e?.group) return { kind: 'beforeGroup', name: next.group }
    return { kind: 'before', id: next.id }
  }
  const drop = (ev: DragEvent, h: Hover) => {
    ev.preventDefault()
    const d = drag
    reset()
    if (!d || !h) return
    const target: DropTarget<number> = h.key === 'end' ? { kind: 'end' } : targetFor(h)
    // Several picked rows move together, in order.
    if (d.kind === 'item' && picked.has(d.id) && picked.size > 1) {
      let cur: { id: number; group: string }[] = flat
      let result: Arranged<number> | null = null
      for (const id of flat.filter((x) => picked.has(x.id)).map((x) => x.id)) {
        const r = planDrop(cur, { kind: 'item', id }, target.kind === 'before' && picked.has(target.id) ? { kind: 'end' } : target)
        if (r) { result = r; cur = r.order.map((x) => ({ id: x, group: r.groups.get(x) ?? '' })) }
      }
      if (result) void apply(result)
      setPicked(new Set())
      return
    }
    const r = planDrop(flat, d, target)
    if (r) void apply(r)
  }
  const overHandler = (key: string, groupHeading: boolean) => (ev: DragEvent<HTMLElement>) => {
    if (!drag) return
    ev.preventDefault()
    ev.dataTransfer.dropEffect = 'move'
    const r = ev.currentTarget.getBoundingClientRect()
    const y = (ev.clientY - r.top) / r.height
    const pos: 'top' | 'bottom' | 'into' = groupHeading ? (y < 0.3 ? 'top' : 'into') : (y < 0.5 ? 'top' : 'bottom')
    if (!hover || hover.key !== key || hover.pos !== pos) setHover({ key, pos })
  }
  const startDrag = (d: Dragged<number>) => (ev: DragEvent) => { setDrag(d); ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', d.kind === 'item' ? String(d.id) : d.name) }

  const click = (e: React.MouseEvent, id: number) => {
    if (e.ctrlKey || e.metaKey) { setPicked((s) => { const n = new Set(s); if (n.size === 0 && p.activeId !== null && p.activeId !== id && p.entries.some((x) => x.id === p.activeId)) n.add(p.activeId); if (n.has(id)) n.delete(id); else n.add(id); return n }); return } // the open entry counts as the first pick
    if (e.shiftKey && p.activeId !== null) {
      const a = flat.findIndex((x) => x.id === p.activeId), b = flat.findIndex((x) => x.id === id)
      setPicked(new Set(flat.slice(Math.min(a, b), Math.max(a, b) + 1).map((x) => x.id))); return
    }
    setPicked(new Set()); p.onOpen(id)
  }
  const targetsFor = (id: number): number[] => (picked.has(id) ? [...picked] : [id])
  const doGroup = async (ids: number[]) => {
    const name = await askName({ title: `Group ${ids.length} item${ids.length === 1 ? '' : 's'}`, label: 'Group name', suggestions: names, confirm: 'Group' })
    if (name) { await regroup(ids, name); setPicked(new Set()) }
  }
  const doRename = async (id: number, current: string) => { const n = await askName({ title: 'Rename', initial: current, confirm: 'Rename' }); if (n && n !== current) await p.onRename?.(id, n) }
  const doDelete = async (e: ListEntry) => { if (await confirmAsk(`Move “${e.title}” to Deleted? You can restore it later.`)) await p.onDelete?.(e.id) }
  const renameGroup = async (name: string) => { const n = await askName({ title: 'Rename group', initial: name, confirm: 'Rename' }); if (n && n !== name) await regroup(p.entries.filter((x) => x.group === name).map((x) => x.id), n) }

  const line = (key: string) => (hover?.key === key ? (hover.pos === 'top' ? LINE_TOP : hover.pos === 'bottom' ? LINE_BOTTOM : '') : '')
  const numberOf = (id: number) => flat.findIndex((x) => x.id === id) + 1

  const row = (e: ListEntry, nested: boolean) => {
    const active = p.activeId === e.id, isPicked = picked.has(e.id)
    const tone = p.rowTone?.(e)
    const key = `e:${e.id}`
    const dragging = drag?.kind === 'item' && (drag.id === e.id || (picked.has(drag.id) && isPicked))
    return (
      <li key={e.id} draggable={canDrag} onDragStart={startDrag({ kind: 'item', id: e.id })} onDragEnd={reset}
        onDragOver={overHandler(key, false)} onDrop={(ev) => drop(ev, hover)} className={`group relative ${line(key)} ${dragging ? 'opacity-40' : ''}`}>
        <button id={p.rowId?.(e)} onClick={(ev) => click(ev, e.id)} onDoubleClick={() => p.onActivate?.(e.id)} aria-current={active} aria-pressed={isPicked}
          className={`flex w-full items-center gap-2 text-left transition-colors ${p.compact ? 'px-2.5 py-2' : 'rounded-lg px-2 py-1.5'} ${tone === 'live' ? 'bg-live/10 ring-1 ring-inset ring-live/60' : active || tone === 'selected' ? 'bg-preview/15' : isPicked ? 'bg-raised ring-1 ring-inset ring-preview/60' : 'hover:bg-raised/60'} ${p.compact ? 'rounded-md' : ''}`}>
          {p.numbered && <span className="w-5 shrink-0 text-right text-xs tabular-nums text-muted">{numberOf(e.id)}</span>}
          {canDrag && <GripVertical size={13} aria-hidden className={`shrink-0 cursor-grab text-muted ${p.compact ? 'opacity-50 group-hover:opacity-100' : 'opacity-0 group-hover:opacity-100'}`} />}
          {p.icon?.(e)}
          <span className="min-w-0 flex-1">
            <span className={`block truncate text-sm ${active ? 'font-medium text-ink' : 'text-ink'}`}>{e.title}</span>
            {e.subtitle && <span className="block truncate text-xs text-muted">{e.subtitle}</span>}
          </span>
          {p.badge?.(e)}
        </button>
        <button aria-label={`Actions for ${e.title}`} aria-haspopup="menu" onClick={(ev) => { ev.stopPropagation(); setMenu({ id: e.id, anchor: { rect: (ev.currentTarget as HTMLElement).getBoundingClientRect() } }) }}
          className="absolute right-1 top-1/2 -translate-y-1/2 rounded-md bg-panel/80 p-1 text-muted opacity-0 hover:bg-raised hover:text-ink focus:opacity-100 group-hover:opacity-100"><MoreHorizontal size={15} /></button>
        {nested && <span aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-0.5 bg-preview/50" />}
      </li>
    )
  }

  const groupBlock = (b: Block, bi: number) => {
    const key = `g:${b.name}`
    const isFolded = !!folded[b.name]
    const draggingThis = drag?.kind === 'group' && drag.name === b.name
    const colors = p.color ? b.items.map((e) => p.color!(e)).filter((c): c is SlideColor => !!c) : []
    return (
      <li key={`${key}:${bi}`} className={draggingThis ? 'opacity-40' : ''}>
        <div draggable={canDrag} onDragStart={startDrag({ kind: 'group', name: b.name })} onDragEnd={reset}
          onDragOver={overHandler(key, true)} onDrop={(ev) => drop(ev, hover)}
          className={`group/h flex items-center rounded-md ${line(key)} ${hover?.key === key && hover.pos === 'into' ? 'bg-preview/20 ring-1 ring-inset ring-preview' : 'bg-raised/40'}`}>
          <button onClick={() => fold(b.name)} aria-expanded={!isFolded} title={isFolded ? 'Show the items in this group' : 'Fold this group away'}
            className="flex min-w-0 flex-1 items-center gap-2 px-2 py-2 text-left">
            <ChevronDown size={14} aria-hidden className={`shrink-0 text-muted transition-transform ${isFolded ? '-rotate-90' : ''}`} />
            {canDrag && <GripVertical size={13} aria-hidden className="shrink-0 cursor-grab text-muted opacity-50 group-hover/h:opacity-100" />}
            <Layers size={15} aria-hidden className="shrink-0" style={{ color: colorVar('violet') }} />
            <span className="truncate text-sm font-semibold text-ink">{b.name}</span>
            <span className="grid h-5 min-w-5 place-items-center rounded-full bg-base px-1.5 text-[11px] font-semibold text-muted">{b.items.length}</span>
            {/* Folded: the colours of what is inside stay visible. */}
            {isFolded && colors.length > 0 && <span aria-label="Colours in this group" className="ml-1 flex min-w-0 gap-0.5 overflow-hidden">{colors.slice(0, 12).map((c, i) => <span key={i} className="h-2 w-2 shrink-0 rounded-full" style={{ background: colorVar(c) }} />)}</span>}
          </button>
          {p.onGroup && (
            <span className="flex pr-1 opacity-0 group-hover/h:opacity-100">
              <button aria-label={`Rename group ${b.name}`} title="Rename group" onClick={() => void renameGroup(b.name)} className="rounded p-1 text-muted hover:text-ink"><Pencil size={13} /></button>
              <button aria-label={`Ungroup ${b.name}`} title="Ungroup: keep the items, remove the group" onClick={() => void regroup(b.items.map((x) => x.id), '')} className="rounded p-1 text-muted hover:text-ink"><FolderMinus size={13} /></button>
            </span>
          )}
        </div>
        {!isFolded && <ul className="ml-3 mt-0.5 flex flex-col gap-0.5">{b.items.map((e) => row(e, true))}</ul>}
      </li>
    )
  }

  const menuEntry = menu ? p.entries.find((e) => e.id === menu.id) : null
  const mt = menu ? targetsFor(menu.id) : []
  const closeMenu = () => setMenu(null)

  const toggleFolded = () => { const f = !listFolded; setListFolded(f); try { localStorage.setItem(foldKey, f ? '1' : '0') } catch { /* only a convenience */ } }
  return (
    <div className={`flex min-h-0 flex-col ${listFolded ? '' : 'flex-1'}`} aria-label={p.label}>
      <div className={`flex shrink-0 items-center gap-2 pb-1 pt-2 ${p.fold ? 'pl-1.5 pr-3' : 'px-3'}`}>
        {p.fold && <FoldButton />}
        {p.collapsible ? (
          <button onClick={toggleFolded} aria-expanded={!listFolded} title={listFolded ? `Show ${p.heading}` : `Hide ${p.heading}`}
            className="-ml-1 flex min-w-0 items-center gap-1 rounded-md px-1 py-0.5 text-[11px] font-bold uppercase tracking-wider text-muted hover:bg-raised hover:text-ink">
            {listFolded ? <ChevronRight size={13} aria-hidden /> : <ChevronDown size={13} aria-hidden />}<span className="truncate">{p.heading}</span>
            {listFolded && <span className="ml-1 rounded-full bg-raised px-1.5 text-[10px] tabular-nums">{p.entries.length}</span>}
          </button>
        ) : <h3 className="text-[11px] font-bold uppercase tracking-wider text-muted">{p.heading}</h3>}
        {p.count && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-preview px-1.5 text-[11px] font-bold text-onaccent">{p.entries.length}</span>}
        <span className="ml-auto flex items-center gap-1">{!listFolded && p.headerActions}</span>
      </div>
      {!listFolded && <>
      <div className="min-h-0 flex-1 overflow-auto px-2 pb-2" onKeyDown={p.onKeyDown}>
        {p.entries.length === 0 && <p className="px-2 py-2 text-xs text-muted">{p.empty}</p>}
        <ul className="flex flex-col gap-0.5">
          {blocks.map((b, bi) => (b.name ? groupBlock(b, bi) : <Fragment key={`e${b.items[0].id}`}>{row(b.items[0], false)}</Fragment>))}
        </ul>
        {drag && (
          <div onDragOver={(ev) => { ev.preventDefault(); if (hover?.key !== 'end') setHover({ key: 'end', pos: 'into' }) }} onDrop={(ev) => drop(ev, { key: 'end', pos: 'into' })}
            className={`mt-1 rounded-md border border-dashed px-3 py-2 text-center text-xs ${hover?.key === 'end' ? 'border-preview bg-preview/10 text-preview' : 'border-line text-muted'}`}>
            {drag.kind === 'group' ? 'Drop here to move the group to the end' : 'Drop here: end of the list, out of any group'}
          </div>
        )}
      </div>
      </>}
      {picked.size > 1 && (p.onGroup || p.onBackground) && (
        <div className="mx-2 mb-2 flex flex-wrap items-center gap-2 rounded-lg border border-line bg-panel p-2 text-xs shadow-pop">
          <span className="text-muted">{picked.size} picked</span>
          <span className="ml-auto" />
          {p.onBackground && <button className="flex items-center gap-1 rounded-md border border-line px-2.5 py-1 text-ink hover:border-muted" onClick={() => void p.onBackground!([...picked])}><ImageIcon size={12} aria-hidden /> Background…</button>}
          {p.onGroup && <button className="rounded-md bg-preview px-2.5 py-1 font-semibold text-onaccent" onClick={() => void doGroup([...picked])}>Group…</button>}
          {p.onGroup && <button className="rounded-md border border-line px-2.5 py-1 text-ink" onClick={() => { void regroup([...picked], ''); setPicked(new Set()) }}>Ungroup</button>}
          <button className="rounded-md px-1.5 py-1 text-muted hover:text-ink" onClick={() => setPicked(new Set())} aria-label="Clear picks">✕</button>
        </div>
      )}
      {menu && menuEntry && (
        <FloatingMenu anchor={menu.anchor} onClose={closeMenu} label={`Actions for ${menuEntry.title}`}>
          <MenuLabel>{mt.length > 1 ? `${mt.length} items picked` : menuEntry.title}</MenuLabel>
          {p.menuExtra?.(menuEntry, closeMenu)}
          {p.onRename && mt.length === 1 && <button role="menuitem" className={menuItem} disabled={menuEntry.locked} onClick={() => { closeMenu(); void doRename(menuEntry.id, menuEntry.title) }}><MenuIcon><Pencil size={14} aria-hidden /></MenuIcon> Rename…</button>}
          {p.onDuplicate && mt.length === 1 && <button role="menuitem" className={menuItem} onClick={() => { closeMenu(); void p.onDuplicate!(menuEntry.id) }}><MenuIcon><Copy size={14} aria-hidden /></MenuIcon> Duplicate</button>}
          {p.onBackground && <button role="menuitem" className={menuItem} onClick={() => { closeMenu(); void p.onBackground!(mt) }}><MenuIcon><ImageIcon size={14} aria-hidden /></MenuIcon> {mt.length > 1 ? `Background for ${mt.length} items…` : 'Background…'}</button>}
          {p.onGroup && <button role="menuitem" className={menuItem} onClick={() => { closeMenu(); void doGroup(mt) }}><MenuIcon><FolderPlus size={14} aria-hidden /></MenuIcon> {menuEntry.group && mt.length === 1 ? 'Move to group…' : `Group${mt.length > 1 ? ` ${mt.length} items` : ''}…`}</button>}
          {p.onGroup && p.entries.some((e) => mt.includes(e.id) && e.group) && <button role="menuitem" className={menuItem} onClick={() => { closeMenu(); void regroup(mt, ''); setPicked(new Set()) }}><MenuIcon><FolderMinus size={14} aria-hidden /></MenuIcon> Remove from group</button>}
          {p.onDelete && mt.length === 1 && !menuEntry.locked && <><MenuDivider /><button role="menuitem" className={`${menuItem} ${menuDanger}`} onClick={() => { closeMenu(); void doDelete(menuEntry) }}><MenuIcon tone="danger"><Trash2 size={14} aria-hidden /></MenuIcon> {p.deleteWord ?? 'Delete'}</button></>}
        </FloatingMenu>
      )}
    </div>
  )
}
