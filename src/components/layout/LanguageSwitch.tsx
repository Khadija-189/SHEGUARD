import { LANGUAGES, useLanguage, type Language } from '../../i18n';

export default function LanguageSwitch() {
  const { language, setLanguage, t } = useLanguage();
  return (
    <label className="inline-flex items-center gap-2 text-sm">
      <span className="sr-only sm:not-sr-only">{t('language.switch')}</span>
      <select
        value={language}
        onChange={(e) => setLanguage(e.target.value as Language)}
        className="rounded-full border border-brand-700 bg-white px-3 py-1 text-brand-900"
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
