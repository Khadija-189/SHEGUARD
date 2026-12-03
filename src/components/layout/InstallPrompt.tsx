import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { useLanguage } from '../../i18n';
import { BottomSheet, Button, focusRing } from '../ui';
import { useInstall } from '../../pwa/install';
/** iOS "Share → Add to Home Screen" instructions. */
export function IosInstallSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useLanguage();
  return (
    <BottomSheet open={open} title={t('install.iosTitle')} onClose={onClose}>
      <ol className="list-decimal space-y-2 ps-6 text-base">
        <li>
          {t('install.iosStep1')} <Share aria-hidden="true" className="inline h-4 w-4" />
        </li>
        <li>{t('install.iosStep2')}</li>
        <li>{t('install.iosStep3')}</li>
      </ol>
    </BottomSheet>
  );
}
/** Runs the right install flow for this device: native prompt (Chrome/Android) or the iOS instruction sheet. */
export function useInstallAction() {
  const install = useInstall();
  const [iosOpen, setIosOpen] = useState(false);
  const run = () => (install.canPrompt ? void install.promptInstall() : setIosOpen(true));
  const sheet = <IosInstallSheet open={iosOpen} onClose={() => setIosOpen(false)} />;
  return { ...install, run, sheet };
}
/** Dismissible banner offering to install the app. Never shown once installed or after dismissal. */
export default function InstallPrompt() {
  const { t } = useLanguage();
  const { available, canPrompt, dismissed, dismiss, run, sheet } = useInstallAction();
  if (!available || dismissed) return null;
  return (
    <>
      <section
        aria-label={t('install.title')}
        data-testid="install-prompt"
        className="mx-4 mt-3 flex items-start gap-3 rounded-card bg-white p-3 text-brand-800 shadow-card"
      >
        <Download aria-hidden="true" className="mt-1 h-5 w-5 shrink-0 text-brand-700" />
        <div className="min-w-0 flex-1 space-y-2">
          <p className="font-semibold">{t('install.title')}</p>
          <p className="text-sm">{t('install.body')}</p>
          <Button onClick={run} className="w-full sm:w-auto">
            {canPrompt ? t('install.button') : t('install.iosHow')}
          </Button>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label={t('install.dismiss')}
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-brand-700 hover:bg-blush-100 ${focusRing}`}
        >
          <X aria-hidden="true" className="h-5 w-5" />
        </button>
      </section>
      {sheet}
    </>
  );
}
/** Settings entry: install the app, or confirm it is installed. Hidden where installing is not possible. */
export function InstallCard() {
  const { t } = useLanguage();
  const { available, installed, run, sheet } = useInstallAction();
  if (!available && !installed) return null;
  return (
    <section aria-label={t('install.title')} data-testid="settings-install" className="space-y-2 rounded-card bg-white p-5 shadow-card">
      <h2 className="text-lg font-semibold text-brand-800">{t('install.title')}</h2>
      {installed ? (
        <p>{t('install.installed')}</p>
      ) : (
        <>
          <p className="text-sm">{t('install.body')}</p>
          <Button onClick={run}>{t('install.menuItem')}</Button>
        </>
      )}
      {sheet}
    </section>
  );
}
