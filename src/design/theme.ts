/** Theme preference ('system' follows the OS). Stored under sheguard.theme; applied as data-theme on <html>. */
export type ThemePreference = 'system' | 'light' | 'dark';
export const THEME_KEY = 'sheguard.theme';
const listeners = new Set<() => void>();
export function getThemePreference(): ThemePreference {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === 'light' || v === 'dark' ? v : 'system';
  } catch {
    return 'system';
  }
}
function systemDark(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-color-scheme: dark)').matches;
}
export function resolveTheme(pref: ThemePreference = getThemePreference()): 'light' | 'dark' {
  return pref === 'system' ? (systemDark() ? 'dark' : 'light') : pref;
}
export function applyTheme(pref: ThemePreference = getThemePreference()): void {
  const resolved = resolveTheme(pref);
  document.documentElement.dataset.theme = resolved;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', resolved === 'dark' ? '#170a10' : '#480818');
  listeners.forEach((l) => l());
}
export function setThemePreference(pref: ThemePreference): void {
  try {
    if (pref === 'system') localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, pref);
  } catch {
    // Storage may be unavailable; the choice then lasts for this session only.
  }
  applyTheme(pref);
}
export function subscribeTheme(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
/** Apply the stored theme now and follow OS changes while the preference is 'system'. */
export function initTheme(): void {
  applyTheme();
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => {
    if (getThemePreference() === 'system') applyTheme();
  });
}
