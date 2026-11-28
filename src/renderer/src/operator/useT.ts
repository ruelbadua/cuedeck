import { useCallback } from 'react'
import { translate, type Key } from '@shared/i18n'
import { useOperator } from './store'

/** Text in the operator's chosen language. Changing the language in Settings updates every screen that uses this at once. */
export function useT(): (key: Key, params?: Record<string, string | number>) => string {
  const lang = useOperator((s) => s.settings.language)
  return useCallback((key, params) => translate(lang, key, params), [lang])
}
