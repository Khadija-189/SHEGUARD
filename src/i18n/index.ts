import { useCallback, useSyncExternalStore } from 'react';
import {
  LANGUAGES,
  getDirection,
  getLanguage,
  setLanguage,
  subscribeLanguage,
  t as translate,
  type Language,
} from '../services/i18nService';

export { LANGUAGES, getDirection, getLanguage, setLanguage, type Language };

/** Reads and sets the current language; re-renders when it changes. */
export function useLanguage() {
  const language = useSyncExternalStore(subscribeLanguage, getLanguage, getLanguage);
  const t = useCallback((key: string) => translate(key, language), [language]);
  return { language, setLanguage, t, dir: getDirection(language) };
}
