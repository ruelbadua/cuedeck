import { create } from 'zustand'
import type { AccentThemeId, AppearanceId } from '@shared/appearance'

/**
 * A look being tried but not saved yet: pointing at a style or accent in Settings shows it on the whole window at once,
 * and leaving puts the saved look back. Each field is independent, so trying an accent never touches the window style.
 */
interface Preview {
  appearance: AppearanceId | null
  accentTheme: AccentThemeId | null
  accentColor: string | null
  set: (p: Partial<Pick<Preview, 'appearance' | 'accentTheme' | 'accentColor'>>) => void
  clear: () => void
}
export const useAppearancePreview = create<Preview>((set) => ({
  appearance: null, accentTheme: null, accentColor: null,
  set: (p) => set(p),
  clear: () => set({ appearance: null, accentTheme: null, accentColor: null })
}))
