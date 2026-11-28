import { join } from 'path'

/**
 * The app is called CueDeck. Earlier versions were called Worship Presenter (worship-presenter while developing), and kept the
 * library, media, settings and keys in a folder of that name. That folder keeps being used when it is there, so renaming the app
 * never loses anyone's songs, services or media.
 */
export const APP_NAME = 'CueDeck'
export const LEGACY_DATA_FOLDERS = ['Worship Presenter', 'worship-presenter']

/** The folder to keep using: an earlier one that holds a library, or null for the new CueDeck folder. */
export function legacyDataFolder(appData: string, exists: (p: string) => boolean): string | null {
  if (exists(join(appData, APP_NAME, 'library.db'))) return null
  for (const name of LEGACY_DATA_FOLDERS) if (exists(join(appData, name, 'library.db'))) return join(appData, name)
  return null
}

