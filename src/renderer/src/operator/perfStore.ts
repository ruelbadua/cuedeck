import { create } from 'zustand'
import type { Hardware, PerfSample } from '@shared/performance'

/**
 * Live measurements for the performance engine. Measuring runs only while something needs it (the Performance page, the meter in
 * the top bar, or Auto adapting), every two seconds, and keeps the last two minutes.
 */
interface Perf { hardware: Hardware | null; samples: PerfSample[]; users: number; refreshHardware: () => Promise<void>; use: () => () => void }
let timer: ReturnType<typeof setInterval> | null = null

export const usePerf = create<Perf>((set, get) => ({
  hardware: null,
  samples: [],
  users: 0,
  refreshHardware: async () => { try { set({ hardware: await window.api.perf.hardware() }) } catch { /* not available (browser preview) */ } },
  use: () => {
    set((s) => ({ users: s.users + 1 }))
    if (!get().hardware) void get().refreshHardware()
    if (!timer) {
      const tick = async () => { try { const s = await window.api.perf.sample(); set((p) => ({ samples: [...p.samples, s].slice(-60) })) } catch { /* ignore */ } }
      void tick()
      timer = setInterval(() => void tick(), 2000)
    }
    return () => {
      set((s) => ({ users: Math.max(0, s.users - 1) }))
      if (get().users === 0 && timer) { clearInterval(timer); timer = null }
    }
  }
}))
