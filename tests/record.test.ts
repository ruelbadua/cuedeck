import { describe, expect, it } from 'vitest'
import { DEFAULT_RECORD, buildRecordArgs, initialRecord, isRecordSettings, isRecording, megabytesPerMinute, recordFileName, reduceRecord, type RecordStatus } from '../src/shared/record'

describe('recording settings and files', () => {
  it('validates settings', () => {
    expect(isRecordSettings(DEFAULT_RECORD)).toBe(true)
    expect(isRecordSettings({ ...DEFAULT_RECORD, width: 1921 })).toBe(false)
    expect(isRecordSettings({ ...DEFAULT_RECORD, quality: 'ultra' })).toBe(false)
    expect(isRecordSettings({ ...DEFAULT_RECORD, folder: 'C:\\x\u0000y' })).toBe(false)
    expect(isRecordSettings({ ...DEFAULT_RECORD, encoder: 'hevc' })).toBe(false)
  })
  it('names files by date and time, and never reuses a name', () => {
    const d = new Date(2026, 10, 8, 9, 5)
    expect(recordFileName(d, () => false)).toBe('CueDeck-2026-11-08-0905.mkv')
    const taken = new Set(['CueDeck-2026-11-08-0905.mkv', 'CueDeck-2026-11-08-0905-2.mkv'])
    expect(recordFileName(d, (n) => taken.has(n))).toBe('CueDeck-2026-11-08-0905-3.mkv')
  })
  it('records raw frames into Matroska with the chosen quality, audio device and file', () => {
    const a = buildRecordArgs(DEFAULT_RECORD, 'Mixer', 'win32', 'D:\\Rec\\a.mkv')
    const j = a.join(' ')
    expect(j).toContain('-video_size 1920x1080 -framerate 30 -i pipe:0')
    expect(j).toContain('-f dshow -i audio=Mixer')
    expect(a[a.indexOf('-crf') + 1]).toBe('23')
    expect(a.slice(-3)).toEqual(['-f', 'matroska', 'D:\\Rec\\a.mkv'])
    expect(buildRecordArgs({ ...DEFAULT_RECORD, quality: 'high' }, '', 'win32', 'x.mkv')).toContain('19')
    expect(buildRecordArgs({ ...DEFAULT_RECORD, quality: 'high' }, '', 'win32', 'x.mkv').join(' ')).toContain('anullsrc')
    expect(buildRecordArgs({ ...DEFAULT_RECORD, encoder: 'h264_nvenc' }, '', 'win32', 'x.mkv')).toContain('h264_nvenc')
  })
  it('overwrite is allowed only because the name is already unique', () => {
    expect(buildRecordArgs(DEFAULT_RECORD, '', 'win32', 'x.mkv')).toContain('-y')
  })
  it('estimates size for a warning', () => {
    expect(megabytesPerMinute(DEFAULT_RECORD)).toBe(55)
    expect(megabytesPerMinute({ ...DEFAULT_RECORD, quality: 'small', height: 720, width: 1280 })).toBeLessThan(28)
  })
})

describe('recording status', () => {
  const frame = { type: 'progress' as const, now: 500, progress: { frame: 10, fps: 30, bitrateKbps: 5000, speed: 1, dropped: 0, sizeKb: 2048 } }
  const run = (events: Parameters<typeof reduceRecord>[1][], from: RecordStatus = initialRecord) => events.reduce(reduceRecord, from)
  it('start -> recording on the first frame, with the size growing', () => {
    expect(run([{ type: 'start', file: 'a.mkv' }]).state).toBe('starting')
    const s = run([{ type: 'start', file: 'a.mkv' }, frame])
    expect(s).toMatchObject({ state: 'recording', startedAt: 500, sizeKb: 2048, file: 'a.mkv' })
    expect(reduceRecord(s, { ...frame, now: 900, progress: { ...frame.progress, sizeKb: 4096 } })).toMatchObject({ startedAt: 500, sizeKb: 4096 })
    expect(isRecording(s)).toBe(true)
  })
  it('stopping returns to idle and keeps the name of the saved file', () => {
    const s = run([{ type: 'start', file: 'a.mkv' }, frame, { type: 'stop' }, { type: 'exit', stderr: '', stopping: true }])
    expect(s).toMatchObject({ state: 'idle', file: 'a.mkv', message: null })
  })
  it('an unexpected exit is an error that says the file is safe, with advice when the cause is known', () => {
    const s = run([{ type: 'start', file: 'a.mkv' }, frame, { type: 'exit', stderr: 'Could not find audio only device with name [x]', stopping: false }])
    expect(s.state).toBe('error')
    expect(s.message).toMatch(/audio device/)
    expect(s.message).toMatch(/saved/)
    expect(run([{ type: 'start', file: 'a.mkv' }, { type: 'exit', stderr: 'weird', stopping: false }]).message).toMatch(/stopped unexpectedly/)
  })
  it('a second start while recording does nothing; failing to start is an error; stop clears an error', () => {
    const s = run([{ type: 'start', file: 'a.mkv' }, frame])
    expect(reduceRecord(s, { type: 'start', file: 'b.mkv' })).toBe(s)
    const f = run([{ type: 'fail', message: 'Disk is full' }])
    expect(f).toMatchObject({ state: 'error', message: 'Disk is full' })
    expect(reduceRecord(f, { type: 'stop' }).state).toBe('idle')
  })
})
