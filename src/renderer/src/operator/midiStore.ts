import { useEffect } from 'react'
import { create } from 'zustand'
import { MidiEdge, parseMidi, triggersFor, type MidiAction, type MidiPress } from '@shared/midi'
import { useOperator } from './store'

interface MidiState {
  status: 'off' | 'unsupported' | 'denied' | 'ready'
  inputs: string[]
  last: { input: string; press: MidiPress; at: number } | null // the latest message, so Settings can show that a device is talking
  learning: ((input: string, press: MidiPress) => void) | null // Settings is waiting for a key or pad to assign
  setLearning: (fn: MidiState['learning']) => void
}

export const useMidi = create<MidiState>((set) => ({
  status: 'off', inputs: [], last: null, learning: null,
  setLearning: (learning) => set({ learning })
}))

/** Runs one MIDI action exactly as the matching button in the window would. */
export function runMidiAction(a: MidiAction): void {
  const s = useOperator.getState()
  switch (a.type) {
    case 'macro':
      window.api.macros.run(a.macroId)
        .then((r) => { if (r.warnings.length) s.setNotice(r.warnings[0]) })
        .catch((e: Error) => s.setNotice(`MIDI: the macro could not run: ${e.message}`))
      return
    // With nothing on air, Next puts the selected slide live, the same as the phone remote.
    case 'next': if (!s.live.current) s.goLive(); else s.step(1); return
    case 'previous': s.step(-1); return
    case 'goLive': s.goLive(); return
    case 'nextItem': s.stepItem(1); return
    case 'prevItem': s.stepItem(-1); return
    case 'black': s.cmd({ type: 'black' }); return
    case 'clearText': s.cmd({ type: 'clearText' }); return
    case 'clearAll': s.cmd({ type: 'clearAll' }); return // a hardware button is a deliberate press: no confirmation, like the shortcut
  }
}

let access: MIDIAccess | null = null
let asking: Promise<MIDIAccess | null> | null = null
const edge = new MidiEdge()

async function getAccess(): Promise<MIDIAccess | null> {
  if (access) return access
  if (!navigator.requestMIDIAccess) { useMidi.setState({ status: 'unsupported' }); return null }
  asking ??= navigator.requestMIDIAccess({ sysex: false }).then((a) => { access = a; return a }).catch(() => { useMidi.setState({ status: 'denied' }); return null })
  return asking
}

function onMessage(input: string, e: MIDIMessageEvent): void {
  const press = e.data ? parseMidi(e.data) : null
  if (!press || !edge.press(input, press)) return
  useMidi.setState({ last: { input, press, at: Date.now() } })
  const learn = useMidi.getState().learning
  if (learn) { learn(input, press); useMidi.setState({ learning: null }); return }
  const midi = useOperator.getState().settings.midi
  if (!midi.enabled) return
  for (const t of triggersFor(midi.triggers, input, press)) runMidiAction(t.action)
}

function attach(a: MIDIAccess): void {
  const names: string[] = []
  a.inputs.forEach((inp) => {
    const name = inp.name || inp.id
    names.push(name)
    inp.onmidimessage = (e) => onMessage(name, e)
  })
  useMidi.setState({ status: 'ready', inputs: names })
}

/** Starts listening when MIDI is turned on (or Settings asks for it), and follows devices being plugged in and out. */
export async function startMidi(): Promise<void> {
  const a = await getAccess()
  if (!a) return
  attach(a)
  a.onstatechange = () => attach(a)
}

export function stopMidi(): void {
  if (!access) return
  access.inputs.forEach((inp) => { inp.onmidimessage = null })
  access.onstatechange = null
  useMidi.setState({ status: 'off', inputs: [] })
}

/** Mounted once in the operator window. */
export function useMidiControl(): void {
  const enabled = useOperator((s) => s.settings.midi.enabled)
  useEffect(() => {
    if (enabled) void startMidi()
    else if (!useMidi.getState().learning) stopMidi()
  }, [enabled])
}
