import { create } from 'zustand'

/** Which "show" workspace is open: the countdown, timers, messages and props, the audience display or the stage display. */
export type ShowView = 'countdown' | 'overlays' | 'audience' | 'stage'
export const useShowView = create<{ view: ShowView; setView: (v: ShowView) => void }>((set) => ({ view: 'countdown', setView: (view) => set({ view }) }))
