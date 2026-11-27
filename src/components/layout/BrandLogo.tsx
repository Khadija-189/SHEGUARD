import { useLanguage } from '../../i18n';

/** Approved SHEGUARD logo (header derivative, with retina variant). */
export default function BrandLogo({ size = 40 }: { size?: number }) {
  const { t } = useLanguage();
  return (
    <img
      src="/brand/sheguard-logo-header.webp"
      srcSet="/brand/sheguard-logo-header.webp 1x, /brand/sheguard-logo-header@2x.webp 2x"
      width={size}
      height={size}
      alt={t('app.name')}
      className="shrink-0 rounded-full"
    />
  );
}
