import { useLanguage } from '../../i18n';

interface Props {
  /** Called on a single tap. Pocket-tap protection is the optional countdown in Settings, not a second tap. */
  onConfirmed: () => void;
}

export default function SosButton({ onConfirmed }: Props) {
  const { t } = useLanguage();
  return (
    <button
      type="button"
      aria-label={t('sos.buttonAria')}
      onClick={onConfirmed}
      className="sos-pulse h-56 w-56 max-w-full rounded-full bg-gradient-to-br from-[#c81e1e] to-[#8f1414] px-4 text-4xl font-bold text-white shadow-[inset_0_2px_0_rgba(255,255,255,0.25),0_20px_40px_-12px_rgba(143,20,20,0.6)] ring-8 ring-red-700/10 transition-transform active:scale-95 focus:outline-none focus-visible:ring-4 focus-visible:ring-gold-600"
    >
      {t('sos.button')}
    </button>
  );
}
