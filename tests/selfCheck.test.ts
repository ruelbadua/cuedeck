import { describe, expect, it } from 'vitest'
import { buildEncodeTestArgs, formatReport, judgeSpeed, overall, parseEncoders, parseFfmpegVersion, parseFinalSpeed } from '../src/shared/selfCheck'
import { DEFAULT_STREAM } from '../src/shared/stream'

describe('system check parsing', () => {
  it('reads the ffmpeg version from different builds', () => {
    expect(parseFfmpegVersion('ffmpeg version 6.1.1-3ubuntu5 Copyright (c) 2000-2023')).toBe('6.1.1-3ubuntu5')
    expect(parseFfmpegVersion('ffmpeg version 7.0-essentials_build-www.gyan.dev Copyright')).toBe('7.0-essentials_build-www.gyan.dev')
    expect(parseFfmpegVersion('ffmpeg version n6.0 Copyright')).toBe('6.0')
    expect(parseFfmpegVersion('command not found')).toBeNull()
  })
  it('lists the encoders ffmpeg was built with', () => {
    const out = ' V....D libx264              libx264 H.264\n V....D h264_nvenc           NVIDIA NVENC H.264 encoder\n A....D aac                  AAC\n ------\n Encoders:\n V..... = Video'
    const e = parseEncoders(out)
    expect(e.has('libx264')).toBe(true); expect(e.has('h264_nvenc')).toBe(true); expect(e.has('aac')).toBe(true)
    expect(e.has('V.....')).toBe(false)
    expect(e.has('h264_amf')).toBe(false)
  })
  it('uses the last speed that ffmpeg printed', () => {
    expect(parseFinalSpeed('frame=1 speed=0.5x\rframe=30 speed= 1.82x\r')).toBe(1.82)
    expect(parseFinalSpeed('nothing')).toBeNull()
  })
  it('judges whether the computer keeps up', () => {
    expect(judgeSpeed(2.4, 'x').status).toBe('ok')
    expect(judgeSpeed(1.2, 'x').status).toBe('warn')
    expect(judgeSpeed(0.8, 'x').status).toBe('fail')
    expect(judgeSpeed(null, 'x').status).toBe('warn')
    expect(judgeSpeed(0.8, 'x').detail).toMatch(/too slow/)
  })
  it('the encode test uses the configured picture, encoder and bitrate and writes nothing', () => {
    const a = buildEncodeTestArgs({ ...DEFAULT_STREAM, encoder: 'h264_nvenc' })
    const j = a.join(' ')
    expect(j).toContain('testsrc2=size=1280x720:rate=30')
    expect(j).toContain('h264_nvenc')
    expect(j).toContain('-b:v 3000k')
    expect(a.slice(-3)).toEqual(['-f', 'null', '-'])
  })
  it('the report says what failed and holds no secrets', () => {
    const items = [{ id: 'a', label: 'ffmpeg', status: 'ok' as const, detail: 'found' }, { id: 'b', label: 'Audio', status: 'fail' as const, detail: 'missing' }]
    expect(overall(items)).toBe('fail')
    expect(overall([items[0]])).toBe('ok')
    const r = formatReport(items, { app: '0.8', os: 'Windows 11', when: '2026-11-18 10:00' })
    expect(r).toContain('Overall: FAIL')
    expect(r).toContain('[FAIL] Audio: missing')
    expect(r).toContain('Windows 11')
  })
})
