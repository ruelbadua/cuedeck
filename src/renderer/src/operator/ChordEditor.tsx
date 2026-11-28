import { useState } from 'react'
import { diatonicChords, fromNashville, insertChordAt, parseKey, parseLine, removeChordAt, toNashville } from '@shared/chords'
import { Modal } from './Panels'
import { useOperator } from './store'

const field = 'rounded border border-line bg-base px-2 py-1.5 text-sm text-ink'
const chip = 'rounded border border-line bg-raised px-2.5 py-1.5 text-sm text-ink hover:border-muted'

interface Spot { slideId: string; line: number; at: number }

/**
 * Click the place in a line where a chord changes, then pick the chord. Chords are always saved as letters, so the song
 * can be shown as letters or as Nashville numbers at any time. Pure line editing lives in shared/chords.ts.
 */
export function ChordEditor() {
  const { song, editSlideText, editSong, setDialog } = useOperator()
  const [numbers, setNumbers] = useState(false)
  const [spot, setSpot] = useState<Spot | null>(null)
  const [custom, setCustom] = useState('')
  if (!song) return null
  const key = song.key ?? ''
  const keyOk = !!parseKey(key)
  const show = (chord: string): string => (numbers && keyOk ? toNashville(chord, key) : chord)
  const palette = diatonicChords(key)

  const apply = (s: Spot, edit: (line: string) => string) => {
    const slide = song.sections.flatMap((x) => x.slides).find((x) => x.id === s.slideId)
    if (!slide) return
    const lines = slide.body.split('\n')
    lines[s.line] = edit(lines[s.line] ?? '')
    editSlideText(s.slideId, { body: lines.join('\n') })
  }
  const place = (s: Spot, typed: string) => {
    const t = typed.trim()
    if (!t) return
    const letters = numbers && keyOk && /^[b#]?[1-7]/.test(t) ? fromNashville(t, key) : t // a number picked in numbers view is saved as the letter
    if (!/^[A-G][#b]?[^\][\s/]*(?:\/[A-G][#b]?)?$/.test(letters)) return
    apply(s, (line) => insertChordAt(line, s.at, letters))
    setCustom('')
  }
  const current = (s: Spot): string => {
    const slide = song.sections.flatMap((x) => x.slides).find((x) => x.id === s.slideId)
    const line = slide?.body.split('\n')[s.line] ?? ''
    return parseLine(line).chords.find((c) => c.at === s.at)?.chord ?? ''
  }

  return (
    <Modal title={`Chord Editor — ${song.title}`} width={920}>
      <div className="flex max-h-[76vh] flex-col gap-3 text-sm">
        <div className="flex flex-wrap items-end gap-3 text-xs text-muted">
          <label className="flex flex-col gap-1">Song key
            <select aria-label="Song key" value={key} onChange={(e) => editSong({ key: e.target.value })} className={field}>
              <option value="">Not set</option>
              {['C', 'C#', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'].flatMap((k) => [k, `${k}m`]).map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          </label>
          <div role="group" aria-label="Show chords as" className="flex overflow-hidden rounded border border-line">
            <button type="button" aria-pressed={!numbers} onClick={() => setNumbers(false)} className={`px-3 py-1.5 ${!numbers ? 'bg-preview/20 text-ink' : 'bg-raised'}`}>Letters</button>
            <button type="button" aria-pressed={numbers} disabled={!keyOk} title={keyOk ? 'Show Nashville numbers' : 'Choose the song key first'} onClick={() => setNumbers(true)} className={`px-3 py-1.5 ${numbers ? 'bg-preview/20 text-ink' : 'bg-raised'} disabled:opacity-40`}>Numbers</button>
          </div>
          <p className="min-w-[260px] flex-1">Click the word or letter where the chord changes, then choose a chord. Click a chord to change or remove it. The audience never sees chords.</p>
        </div>
        <div className="overflow-auto rounded border border-line bg-base p-3">
          {song.sections.map((sec) => (
            <div key={sec.id} className="mb-4">
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">{sec.label}</h3>
              {sec.slides.map((sl) => (
                <div key={sl.id} className="mb-3 rounded border border-line/60 p-2">
                  {sl.body.split('\n').map((raw, li) => {
                    const line = parseLine(raw)
                    const chordAt = new Map(line.chords.map((c) => [c.at, c.chord]))
                    const here = spot && spot.slideId === sl.id && spot.line === li ? spot : null
                    const cols = [...line.text.split(''), ''] // the last empty column is the end of the line
                    return (
                      <div key={li} className="mb-1">
                        <div className="flex flex-wrap items-end" style={{ fontSize: 16, lineHeight: 1.25 }}>
                          {cols.map((ch, at) => {
                            const chord = chordAt.get(at)
                            const sel = here?.at === at
                            return (
                              <button key={at} type="button" aria-label={chord ? `Chord ${chord} before “${ch || 'end of line'}”` : `Add a chord before “${ch || 'end of line'}”`}
                                onClick={() => { setSpot({ slideId: sl.id, line: li, at }); setCustom('') }}
                                className={`inline-flex flex-col items-start rounded-sm border-0 p-0 text-left hover:bg-preview/15 ${sel ? 'bg-preview/25' : ''}`}
                                style={{ minWidth: chord ? `${show(chord).length * 0.62 + 0.4}em` : at === cols.length - 1 ? '1.5em' : undefined }}>
                                <span style={{ height: '1.3em', fontWeight: 700, color: '#3aa6ff', whiteSpace: 'nowrap' }}>{chord ? show(chord) : ''}</span>
                                <span className="text-ink" style={{ whiteSpace: 'pre' }}>{ch === '' ? '\u00a0' : ch === ' ' ? '\u00a0' : ch}</span>
                              </button>
                            )
                          })}
                        </div>
                        {here && (
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 rounded border border-preview/60 bg-panel p-2" role="group" aria-label="Choose a chord">
                            {palette.length > 0
                              ? palette.map((c) => <button key={c} type="button" className={`${chip} ${current(here) === c ? 'border-preview' : ''}`} onClick={() => place(here, c)}>{show(c)}</button>)
                              : <span className="text-xs text-muted">Set the song key to see its chords, or type one.</span>}
                            <input aria-label="Other chord" value={custom} maxLength={12} placeholder={numbers ? 'Other, like 6m' : 'Other, like Dsus4'} onChange={(e) => setCustom(e.target.value)}
                              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); place(here, custom) } }} className={`${field} w-36`} />
                            <button type="button" className={chip} disabled={!custom.trim()} onClick={() => place(here, custom)}>Add</button>
                            {current(here) && <button type="button" className={`${chip} hover:border-live`} onClick={() => apply(here, (l) => removeChordAt(l, here.at))}>Remove chord</button>}
                            <button type="button" className={chip} onClick={() => setSpot(null)}>Done</button>
                          </div>
                        )}
                        {raw.trim() === '' && <span className="text-xs text-muted">(empty line)</span>}
                      </div>
                    )
                  })}
                </div>
              ))}
            </div>
          ))}
        </div>
        <div className="flex justify-end"><button className={chip} onClick={() => setDialog(null)}>Close</button></div>
      </div>
    </Modal>
  )
}
