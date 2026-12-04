import { LANGUAGES, useLanguage, type Language } from '../../i18n';
/** `compact` hides the visible label (kept for screen readers) and narrows the select for tight headers. */
export default function LanguageSwitch({ compact = false }: { compact?: boolean }) {
  const { language, setLanguage, t } = useLanguage();
  return (
    <label className="inline-flex items-center gap-2 text-sm">
      <span className={compact ? 'sr-only' : 'sr-only sm:not-sr-only'}>{t('language.switch')}</span>
      <select
        value={language}
        onChange={(e) => setLanguage(e.target.value as Language)}
        className={
          compact
            ? 'max-w-[7.5rem] rounded-full border border-brand-700 bg-white px-2 py-1 text-xs text-brand-900 sm:max-w-none sm:px-3 sm:text-sm'
            : 'rounded-full border border-brand-700 bg-white px-3 py-1 text-brand-900'
        }
      >
        {LANGUAGES.map((l) => (
          <option key={l} value={l}>
            {t(`language.${l}`)}
          </option>
        ))}
      </select>
    </label>
  );
}
