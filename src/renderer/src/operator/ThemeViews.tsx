import { FoldButton } from './SidebarFold'
import { contrastRatio } from '@shared/themes'
import type { Theme } from '@shared/types'
import { BackgroundPicker } from './BackgroundPicker'
import { FormatControls } from './FormatControls'
import { useThemes } from './themeStore'
import { useOperator } from './store'
import { confirmAsk } from './confirm'

const field = 'rounded border border-line bg-base px-2 py-1.5 text-sm text-ink'
const btn = 'rounded border border-line bg-raised px-3 py-2 text-xs hover:border-muted disabled:opacity-45'

function Group({ title, items }: { title: string; items: Theme[] }) {
  const { selectedId, select, dirty } = useThemes()
  const defaultId = useOperator((s) => s.settings.defaultThemeId)
  if (!items.length) return null
  return (
    <li>
      <h3 className="px-2 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wide text-muted">{title}</h3>
      <ul>
        {items.map((t) => (
          <li key={t.id}>
            <button aria-current={selectedId === t.id}
              onClick={async () => { if (!dirty || selectedId === t.id || await confirmAsk('Discard your unsaved changes to this theme?')) select(t.id) }}
              className={`flex w-full items-center gap-2.5 rounded px-2 py-1.5 text-left ${selectedId === t.id ? 'bg-raised' : 'hover:bg-raised/60'}`}>
              <span className="grid h-7 w-10 shrink-0 place-items-center rounded border border-line text-xs font-bold" style={{ background: t.data.background, color: t.data.format.color }}>Aa</span>
              <span className="min-w-0">
                <span className="block truncate text-sm">{t.name}</span>
                {defaultId === t.id && <span className="block text-xs text-ok">Default for new songs</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </li>
  )
}

export function ThemeList() {
  const { themes, create } = useThemes()
  return (
    <section aria-label="Themes" className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-1.5 p-2">
        <FoldButton />
        <button onClick={() => void create()} className="min-w-0 flex-1 rounded bg-preview px-2 py-1.5 text-xs font-semibold text-onaccent">New theme</button>
      </div>
      <ul className="min-h-0 flex-1 overflow-auto px-2 pb-2">
        <Group title="Your themes" items={themes.filter((t) => !t.builtin)} />
        <Group title="Presets" items={themes.filter((t) => t.builtin)} />
        {themes.length === 0 && <li className="px-2 py-3 text-xs text-muted">No themes yet.</li>}
      </ul>
    </section>
  )
}

export function ThemeBody() {
  const { themes, selectedId, draft, dirty, error, save, duplicate, remove } = useThemes()
  const { song, applyThemeToSong, settings, saveSetting } = useOperator()
  const theme = themes.find((t) => t.id === selectedId)
  if (!theme || !draft) return <p className="text-sm text-muted">Select a theme to see it in the Preview above, or choose New theme.</p>
  const ratio = contrastRatio(draft.data.format.color, draft.data.background)
  const isDefault = settings.defaultThemeId === theme.id
  const hasOverrides = !!song && song.sections.some((s) => s.slides.some((x) => x.background || x.media || x.format))
  return (
    <section aria-label="Theme" className="flex flex-col gap-3">
      <div>
        <h2 className="text-[15px] font-semibold">{draft.name}{dirty ? <span className="ml-2 text-xs font-normal text-warn">unsaved changes</span> : null}</h2>
        <p className="text-xs text-muted">{theme.builtin ? 'Built-in preset. Duplicate it to make your own version.' : 'Your theme. Edit it in the panel on the right, then save.'} The Preview above shows sample text with this theme.</p>
      </div>
      <p className={`text-sm ${ratio >= 4.5 ? 'text-ok' : 'text-warn'}`} role={ratio >= 4.5 ? 'status' : 'alert'}>
        Text contrast against the background color: {ratio.toFixed(1)} to 1 — {ratio >= 7 ? 'excellent' : ratio >= 4.5 ? 'good for reading at a distance' : 'low: lyrics may be hard to read'}.
        {draft.data.media ? ' A background image or video changes this; use Darken to keep text readable.' : ''}
      </p>
      {error && <p role="alert" className="text-sm text-live">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button className={`${btn} border-preview text-preview`} disabled={!dirty || theme.builtin} onClick={() => void save()}>Save theme</button>
        <button className={btn} onClick={() => void duplicate()}>Duplicate</button>
        <button className={btn} disabled={!song} title={song ? '' : 'Open a song first'} onClick={async () => {
          if (!song) return
          if (dirty && !await confirmAsk('This applies the theme as shown, including unsaved changes. Continue?')) return
          if (hasOverrides && !await confirmAsk('Slides in this song have their own background or text format. Applying the theme resets them. Continue?')) return
          applyThemeToSong(draft.data)
        }}>{song ? `Apply to “${song.title}”` : 'Apply to open song'}</button>
        <button className={btn} aria-pressed={isDefault} disabled={dirty} onClick={() => void saveSetting('defaultThemeId', isDefault ? null : theme.id)}>
          {isDefault ? 'Default for new songs ✓' : 'Use for new songs'}
        </button>
        <button className={`${btn} ml-auto hover:border-live`} disabled={theme.builtin} onClick={async () => {
          if (await confirmAsk(`Delete the theme “${theme.name}”? Songs that already use its look are not changed.`)) void remove()
        }}>Delete</button>
      </div>
    </section>
  )
}

export function ThemeProperties() {
  const { selectedId, themes, draft, edit } = useThemes()
  const theme = themes.find((t) => t.id === selectedId)
  const shell = 'border-l border-line bg-panel p-4 text-sm text-muted'
  if (!theme || !draft) return <aside className={shell}>Select a theme to edit it.</aside>
  return (
    <aside className="flex flex-col gap-4 overflow-auto border-l border-line bg-panel p-4" aria-label="Properties">
      {theme.builtin && <p className="rounded border border-line bg-base p-2 text-xs">Built-in preset (read only). Choose Duplicate to change a copy.</p>}
      <fieldset disabled={theme.builtin} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1 text-xs text-muted">Name
          <input value={draft.name} maxLength={80} className={field} onChange={(e) => edit({ name: e.target.value })} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">Category
          <input value={draft.category} maxLength={40} className={field} onChange={(e) => edit({ category: e.target.value })} />
        </label>
        <label className="flex items-center justify-between text-xs text-muted">Background color
          <input type="color" value={draft.data.background} className="h-8 w-14 cursor-pointer rounded border border-line bg-base" onChange={(e) => edit({ data: { background: e.target.value } })} />
        </label>
        <BackgroundPicker value={draft.data.media} onChange={(media) => edit({ data: { media } })} />
        <div className="border-t border-line pt-4">
          <FormatControls value={draft.data.format} onChange={(p) => edit({ data: { format: { ...draft.data.format, ...p } } })} />
        </div>
      </fieldset>
    </aside>
  )
}
