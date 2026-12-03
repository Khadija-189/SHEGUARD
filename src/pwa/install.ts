import { useCallback, useSyncExternalStore } from 'react';
/** Install-to-home-screen support: Chrome/Android beforeinstallprompt and iOS Safari instructions. */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
export const INSTALL_DISMISSED_KEY = 'sheguard.installPromptDismissed';
let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
let version = 0;
const listeners = new Set<() => void>();
const emit = () => {
  version += 1;
  listeners.forEach((l) => l());
};
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    installed = true;
    emit();
  });
}
export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const mq = typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches;
  return mq || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}
export function isIosSafari(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return ios && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
}
function readDismissed(): boolean {
  try {
    return localStorage.getItem(INSTALL_DISMISSED_KEY) !== null;
  } catch {
    return false;
  }
}
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};
export interface InstallState {
  /** The browser can show its native install prompt now (Chrome/Android/desktop). */
  canPrompt: boolean;
  /** iOS Safari: show Share → Add to Home Screen instructions. */
  showIosHelp: boolean;
  /** Already running as an installed app, or just installed. */
  installed: boolean;
  /** An install option exists on this device and the app is not installed. */
  available: boolean;
  dismissed: boolean;
  promptInstall: () => Promise<void>;
  dismiss: () => void;
}
export function useInstall(): InstallState {
  useSyncExternalStore(subscribe, () => version, () => 0);
  const standalone = isStandalone();
  const canPrompt = deferred !== null && !standalone && !installed;
  const showIosHelp = isIosSafari() && !standalone && !installed;
  const dismissed = readDismissed();
  const promptInstall = useCallback(async () => {
    if (!deferred) return;
    const ev = deferred;
    deferred = null;
    emit();
    await ev.prompt();
    const choice = await ev.userChoice;
    if (choice.outcome === 'accepted') installed = true;
    emit();
  }, []);
  const dismiss = useCallback(() => {
    try {
      localStorage.setItem(INSTALL_DISMISSED_KEY, String(Date.now()));
    } catch {
      // Storage unavailable: the prompt simply returns next visit.
    }
    emit();
  }, []);
  return { canPrompt, showIosHelp, installed: installed || standalone, available: canPrompt || showIosHelp, dismissed, promptInstall, dismiss };
}
