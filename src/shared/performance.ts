/**
 * The performance engine: what this computer has (processor, memory, graphics), what the app is using right now, a profile that
 * trades smoothness of the operator's previews for lighter work, and plain-language recommendations, each with a button to apply it.
 * The audience screen always keeps full quality; the profiles only lighten the operator window.
 */

export type PerfProfile = 'auto' | 'quality' | 'balanced' | 'saver'
export interface PerformanceSettings {
  profile: PerfProfile
  reduceMotion: boolean // the operator window's own animations (sidebars, pop-ups) are switched off
  meter: boolean // a small CPU / memory meter in the top bar
  autoAdapt: boolean // in Auto: when the computer stays very busy during a service, previews are lightened by themselves
}
export const DEFAULT_PERFORMANCE: PerformanceSettings = { profile: 'auto', reduceMotion: false, meter: false, autoAdapt: true }

export function isPerformanceSettings(x: unknown): x is PerformanceSettings {
  if (typeof x !== 'object' || x === null) return false
  const p = x as Record<string, unknown>
  return ['auto', 'quality', 'balanced', 'saver'].includes(p.profile as string) && typeof p.reduceMotion === 'boolean' && typeof p.meter === 'boolean' && typeof p.autoAdapt === 'boolean'
}

export type GpuVendor = 'nvidia' | 'amd' | 'intel' | 'apple' | 'other' | 'none'
export interface Hardware {
  platform: string
  cpuModel: string
  cores: number
  totalMemMB: number
  gpuName: string
  gpuVendor: GpuVendor
  gpuAccelerated: boolean // the graphics card draws the windows and decodes video
  gpuEnabled: boolean // the "Use the graphics card" setting (needs a restart to change)
}

export interface PerfSample {
  at: number
  systemCpu: number // 0..100, the whole computer
  appCpu: number // 0..100 of the whole computer, all of the app's processes together
  memUsedMB: number
  memTotalMB: number
  appMemMB: number
  processes: number
}

/** The graphics card maker, from the vendor id or the name the system reports. */
export function gpuVendorOf(vendorId: number | null, name: string): GpuVendor {
  const n = name.toLowerCase()
  if (vendorId === 0x10de || /nvidia|geforce|quadro|rtx|gtx/.test(n)) return 'nvidia'
  if (vendorId === 0x1002 || vendorId === 0x1022 || /\bamd\b|radeon|ati /.test(n)) return 'amd'
  if (vendorId === 0x8086 || /intel|iris|uhd graphics|hd graphics|arc /.test(n)) return 'intel'
  if (vendorId === 0x106b || /apple|m1|m2|m3|m4/.test(n)) return 'apple'
  if (!name.trim() || /swiftshader|basic render|llvmpipe|software/.test(n)) return 'none'
  return 'other'
}

/** What Auto picks for this computer. */
export function suggestedProfile(hw: Pick<Hardware, 'cores' | 'totalMemMB' | 'gpuAccelerated'>): Exclude<PerfProfile, 'auto'> {
  if (hw.cores <= 4 || hw.totalMemMB <= 8 * 1024 || !hw.gpuAccelerated) return 'saver'
  if (hw.cores <= 6 || hw.totalMemMB <= 12 * 1024) return 'balanced'
  return 'quality'
}

/** What each profile turns on and off in the operator window. */
export function profileEffects(p: Exclude<PerfProfile, 'auto'>): { livePreviews: boolean; reduceMotion: boolean } {
  return p === 'quality' ? { livePreviews: true, reduceMotion: false } : p === 'balanced' ? { livePreviews: true, reduceMotion: false } : { livePreviews: false, reduceMotion: true }
}
export const PROFILE_INFO: Record<PerfProfile, { name: string; blurb: string }> = {
  auto: { name: 'Auto', blurb: 'Chooses for this computer, and lightens the previews by itself if the computer stays very busy.' },
  quality: { name: 'Best quality', blurb: 'Videos and motion loops play in every preview, with every animation.' },
  balanced: { name: 'Balanced', blurb: 'Moving previews and animations, for an ordinary computer.' },
  saver: { name: 'Light', blurb: 'Still pictures in the previews and no window animations. For older laptops; the audience screen is unchanged.' }
}

export const average = (xs: number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)

/** Whether Auto should lighten the previews now: the computer has been very busy for the last half minute or so. */
export function shouldLighten(recent: PerfSample[], livePreviews: boolean, threshold = 85): boolean {
  return livePreviews && recent.length >= 6 && average(recent.slice(-6).map((s) => s.systemCpu)) >= threshold
}

export type RecAction =
  | { kind: 'profile'; profile: Exclude<PerfProfile, 'auto'> }
  | { kind: 'setting'; key: 'livePreviews'; value: boolean }
  | { kind: 'encoder'; encoder: 'h264_nvenc' | 'h264_qsv' | 'h264_amf' | 'libx264' }
  | { kind: 'gpu'; on: boolean }
  | { kind: 'output'; width: number; height: number }
export interface Recommendation { id: string; level: 'good' | 'tip' | 'warn'; title: string; detail: string; action?: { label: string; do: RecAction } }

export interface RecContext {
  livePreviews: boolean
  reduceMotion: boolean
  encoder: string
  outputWidth: number
  outputHeight: number
  profile: PerfProfile
}

/** Plain-language advice for this computer and what it is doing now, most important first. */
export function recommendations(hw: Hardware, recent: PerfSample[], c: RecContext): Recommendation[] {
  const out: Recommendation[] = []
  const cpu = average(recent.slice(-6).map((s) => s.systemCpu))
  const last = recent[recent.length - 1]
  const freePct = last ? 100 * (1 - last.memUsedMB / Math.max(1, last.memTotalMB)) : 100
  const weak = suggestedProfile(hw) === 'saver'
  if (recent.length >= 3 && cpu >= 80) {
    out.push({ id: 'busy', level: 'warn', title: `The computer is very busy (${Math.round(cpu)}% of the processor)`, detail: 'Close programs you do not need during the service, and use the Light profile so the previews stop playing video.', action: c.livePreviews ? { label: 'Use Light', do: { kind: 'profile', profile: 'saver' } } : undefined })
  }
  if (last && freePct < 12) {
    out.push({ id: 'memory', level: 'warn', title: `Memory is nearly full (${Math.round(freePct)}% free)`, detail: 'Close web browsers and other programs. Very large videos and many open presentations use the most memory.', action: c.livePreviews ? { label: 'Still previews', do: { kind: 'setting', key: 'livePreviews', value: false } } : undefined })
  }
  if (!hw.gpuEnabled) {
    out.push({ id: 'gpu-off', level: 'tip', title: 'The graphics card is not being used', detail: 'Videos, motion loops and transitions are drawn by the processor, which is heavier. Turn it back on unless it caused problems on this computer.', action: { label: 'Use the graphics card', do: { kind: 'gpu', on: true } } })
  } else if (!hw.gpuAccelerated) {
    out.push({ id: 'gpu-missing', level: 'warn', title: 'No graphics acceleration', detail: 'The system is drawing without the graphics card (often an old or missing driver). Update the graphics driver from the computer maker’s website; until then, keep previews still.' })
  }
  const hwEncoder = hw.gpuVendor === 'nvidia' ? 'h264_nvenc' : hw.gpuVendor === 'intel' ? 'h264_qsv' : hw.gpuVendor === 'amd' ? 'h264_amf' : null
  if (hwEncoder && c.encoder === 'libx264' && hw.platform === 'win32') {
    out.push({ id: 'encoder', level: 'tip', title: 'Stream and record with the graphics card', detail: `This computer has ${hw.gpuName || 'a graphics card'} that can encode video, which takes most of the work of streaming off the processor.`, action: { label: 'Use it', do: { kind: 'encoder', encoder: hwEncoder } } })
  }
  if (weak && c.outputWidth * c.outputHeight > 1920 * 1080) {
    out.push({ id: 'output', level: 'tip', title: 'A 4K output is heavy for this computer', detail: 'Most projectors and TVs in churches look the same at 1920 × 1080, and the computer works far less.', action: { label: 'Use 1920 × 1080', do: { kind: 'output', width: 1920, height: 1080 } } })
  }
  if (weak && c.livePreviews && c.profile !== 'quality') {
    out.push({ id: 'previews', level: 'tip', title: 'Still previews would help', detail: `With ${hw.cores} processor cores and ${Math.round(hw.totalMemMB / 1024)} GB of memory, playing videos in every slide card can make the app feel slow.`, action: { label: 'Use Light', do: { kind: 'profile', profile: 'saver' } } })
  }
  if (out.length === 0) out.push({ id: 'ok', level: 'good', title: 'Everything looks fine', detail: recent.length ? `The computer is using ${Math.round(cpu)}% of the processor and ${last ? Math.round(100 - freePct) : 0}% of the memory.` : 'Measuring…' })
  return out
}
