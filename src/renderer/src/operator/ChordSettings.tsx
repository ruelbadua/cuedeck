import { useMemo, useRef, useState } from 'react'
import { CHORD_KEYS, canonicalKey, convertText, guessKey, hasAnyChords, keyChords, preferFlats, semitonesBetween, stageChordText, stripChords, transposeKey, transposeText } from '@shared/chords'
import { flatten } from '@shared/songOps'
import { Modal } from './Panels'
import { useOperator } from './store'
import { confirmAsk } from './confirm'

const field = 'rounded border border-line bg-base px-2 py-1.5 text-sm text-ink'
const btn = 'flex items-center justify-center gap-1.5 rounded border border-line bg-raised px-2.5 py-1.5 text-xs hover:border-muted disabled:opacity-40'
const chip = 'rounded border border-line bg-raised px-2 py-1 font-mono text-xs hover:border-preview'
const flatsFor = (key: string, fallbackText: string): boolean => preferFlats(key || guessKey(fallbackText) || '')

/**
 * The chord settings of a song: where its chords are written, checked and moved. The chords live in the slide text like [G]Amazing [C]grace;
 * the audience never sees them (they are stripped when a slide goes live). The stage shows them over the words in the
 * key the band plays today, as letters or as numbers, without changing what is stored here.
 */
export function ChordSettings() {
  const { song, editSong, editSlideText, transformSongBodies, setDialog } = useOperator()
  const flat = useMemo(() => (song ? flatten(song.sections) : []), [song])
  const [selected, setSelected] = useState<string | null>(null)
  const area = useRef<HTMLTextAreaElement>(null)
  if (!song) return null
  const key = canonicalKey(song.key ?? '')
  const stageKey = canonicalKey(song.stageKey ?? '')
  const sel = flat.find((f) => f.slide.id === selected) ?? flat[0]
  const allText = flat.map((f) => f.slide.body).join('\n')
  const anyChords = hasAnyChords(allText)
  const palette = keyChords(key || guessKey(allText) || '')
  const settings = { key, stageKey, chordMode: song.chordMode ?? 'letters' }

  const insert = (chord: string): void => {
    if (!sel) return
    const el = area.current
    const body = sel.slide.body
    const start = el?.selectionStart ?? body.length
    const end = el?.selectionEnd ?? start
    editSlideText(sel.slide.id, { body: `${body.slice(0, start)}[${chord}]${body.slice(end)}` })
    requestAnimationFrame(() => { el?.focus(); const p = start + chord.length + 2; el?.setSelectionRange(p, p) })
  }
  const moveSong = (semitones: number, toKey: string): void => {
    const flats = flatsFor(toKey, allText)
    // The key the band plays today is their choice, so it stays as it is; it is cleared only when it now matches the written key.
    transformSongBodies((b) => transposeText(b, semitones, flats), { key: toKey, stageKey: stageKey === toKey ? '' : stageKey })
  }
  const transposeBy = (n: number): void => moveSong(n, key ? transposeKey(key, n) : '')
  const changeKeyTo = async (to: string): Promise<void> => {
    const n = semitonesBetween(key, to)
    if (n === null || n === 0) return
    if (await confirmAsk(`Move every chord in “${song.title}” from ${key} to ${to}? The written chords change; you can undo it with Undo.`)) moveSong(n, to)
  }
  const convert = async (mode: 'letters' | 'numbers'): Promise<void> => {
    if (!key) return
    if (await confirmAsk(`Rewrite every chord in “${song.title}” as ${mode === 'numbers' ? 'Nashville numbers' : 'letters'} in the key of ${key}? You can undo it with Undo.`)) transformSongBodies((b) => convertText(b, mode, key))
  }
  const removeAll = async (): Promise<void> => {
    if (await confirmAsk(`Remove every chord from “${song.title}”? The words stay. You can undo it with Undo.`)) transformSongBodies((b) => stripChords(b))
  }
  const stagePreview = sel ? stageChordText(sel.slide.body, settings) : ''

  return (
    <Modal title="Chords" width={940}>
      <div className="flex max-h-[78vh] flex-col gap-3 overflow-auto text-xs text-muted">
        <p>Write chords in the words like <span className="font-mono text-ink">[G]Amazing [C]grace</span>. The audience never sees them. The stage display shows them over the words when its layout has a Chords box.</p>
        <div className="grid grid-cols-4 gap-3">
          <label className="flex flex-col gap-1">Key the chords are written in
            <select value={key} onChange={(e) => editSong({ key: e.target.value })} className={field} aria-label="Written key">
              <option value="">Not set</option>
              {CHORD_KEYS.map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1">The band plays it in
            <select value={stageKey} onChange={(e) => editSong({ stageKey: e.target.value })} className={field} aria-label="Stage key" disabled={!key}>
              <option value="">Same as written</option>
              {CHORD_KEYS.filter((k) => k !== key).map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1">The stage shows
            <select value={song.chordMode ?? 'letters'} onChange={(e) => editSong({ chordMode: e.target.value as 'letters' | 'numbers' })} className={field} aria-label="Stage chord display" disabled={!key}>
              <option value="letters">Letters (G C D)</option>
              <option value="numbers">Numbers (1 4 5)</option>
            </select>
          </label>
          <div className="flex items-end"><button className={btn} disabled={!anyChords} onClick={() => { const g = guessKey(allText); if (g) editSong({ key: g }) }} title="Looks at the chords to suggest a key">Guess the key</button></div>
        </div>
        {!key && anyChords && <p className="rounded border border-warn bg-warn/15 p-2 text-warn">Set the key to play in another key or show numbers on the stage. Until then the stage shows the chords as written.</p>}

        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
          <span className="font-semibold text-ink">Change the written chords</span>
          <button className={btn} disabled={!anyChords} onClick={() => transposeBy(-1)} aria-label="Transpose down one semitone">− 1 semitone</button>
          <button className={btn} disabled={!anyChords} onClick={() => transposeBy(1)} aria-label="Transpose up one semitone">+ 1 semitone</button>
          <label className="flex items-center gap-1">Move to key
            <select value="" disabled={!key || !anyChords} onChange={(e) => { if (e.target.value) changeKeyTo(e.target.value) }} className={field} aria-label="Move to key">
              <option value="">Choose…</option>
              {CHORD_KEYS.filter((k) => k !== key && (k.endsWith('m') === key.endsWith('m'))).map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          </label>
          <button className={btn} disabled={!key || !anyChords} onClick={() => convert('numbers')}>Rewrite as numbers</button>
          <button className={btn} disabled={!key || !anyChords} onClick={() => convert('letters')}>Rewrite as letters</button>
          <button className={`${btn} hover:border-live`} disabled={!anyChords} onClick={removeAll}>Remove all chords</button>
        </div>

        <div className="grid grid-cols-[220px_1fr] gap-4 border-t border-line pt-3">
          <ul className="flex max-h-[38vh] flex-col gap-1 overflow-auto" aria-label="Slides">
            {flat.map((f) => (
              <li key={f.slide.id}>
                <button onClick={() => setSelected(f.slide.id)} aria-pressed={sel?.slide.id === f.slide.id}
                  className={`block w-full truncate rounded border px-2 py-1 text-left ${sel?.slide.id === f.slide.id ? 'border-preview text-ink' : 'border-line hover:border-muted'}`}>
                  <span className="text-muted">{f.sectionLabel}</span> {hasAnyChords(f.slide.body) ? '♪ ' : ''}{stripChords(f.slide.body).split('\n')[0]}
                </button>
              </li>
            ))}
          </ul>
          {sel ? (
            <div className="flex min-w-0 flex-col gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span>Add a chord at the cursor:</span>
                {palette.map((c) => <button key={c} className={chip} onClick={() => insert(c)} aria-label={`Insert ${c}`}>{c}</button>)}
                {palette.length === 0 && <span>Set the key to see its chords.</span>}
              </div>
              <textarea ref={area} value={sel.slide.body} rows={6} maxLength={5000} spellCheck={false} aria-label="Slide text with chords"
                onChange={(e) => editSlideText(sel.slide.id, { body: e.target.value })} className={`${field} w-full resize-y font-mono leading-relaxed`} />
              <div className="grid grid-cols-2 gap-3">
                <div><div className="mb-1 font-semibold text-ink">On the stage</div>
                  <pre className="min-h-[5rem] overflow-auto rounded border border-line bg-black p-2 font-mono text-sm text-white" aria-label="Stage preview">{stagePreview || stripChords(sel.slide.body)}</pre></div>
                <div><div className="mb-1 font-semibold text-ink">On the audience screen</div>
                  <pre className="min-h-[5rem] overflow-auto whitespace-pre-wrap rounded border border-line bg-black p-2 text-sm text-white" aria-label="Audience preview">{stripChords(sel.slide.body)}</pre></div>
              </div>
            </div>
          ) : <p>This song has no slides yet.</p>}
        </div>
        <div className="flex justify-end"><button className={btn} onClick={() => setDialog(null)}>Done</button></div>
      </div>
    </Modal>
  )
}
