import { create } from 'zustand'

/** Where "Add content" puts things: into the open service (playlist) or as slides in the open presentation. */
export type AddTarget = 'service' | 'presentation'
export const useAddTarget = create<{ target: AddTarget; set: (t: AddTarget) => void }>((set) => ({ target: 'service', set: (target) => set({ target }) }))
