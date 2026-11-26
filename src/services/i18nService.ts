import en from '../i18n/en.json';
import ur from '../i18n/ur.json';
import urRoman from '../i18n/ur-Roman.json';
import type { ChatLanguage } from '../types';
import { getSettings, saveSettings } from '../store/localStorage';

export type Language = ChatLanguage;
export const LANGUAGES: readonly Language[] = ['en', 'ur', 'ur-roman'];

const resources: Record<Language, Record<string, string>> = {
  en,
  ur,
  'ur-roman': urRoman,
};

function isLanguage(value: unknown): value is Language {
  return typeof value === 'string' && (LANGUAGES as readonly string[]).includes(value);
}

/**
 * Looks up `key` in the given language (default: current language).
 * Falls back to English when the key is missing, then to the key itself.
 */
export function t(key: string, lang: Language = getLanguage()): string {
  const value = resources[lang]?.[key];
  if (typeof value === 'string' && value !== '') return value;
  return resources.en[key] ?? key;
}

/** Text direction for a language. Only Urdu script is right-to-left. */
export function getDirection(lang: Language): 'rtl' | 'ltr' {
  return lang === 'ur' ? 'rtl' : 'ltr';
}

export function getLanguage(): Language {
  const stored = getSettings().language;
  return isLanguage(stored) ? stored : 'en';
}

type Listener = (lang: Language) => void;
const listeners = new Set<Listener>();

/** Persists the language to LocalStorage and notifies subscribers. */
export function setLanguage(lang: Language): void {
  if (!isLanguage(lang)) return;
  saveSettings({ language: lang });
  listeners.forEach((l) => l(lang));
}

export function subscribeLanguage(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
