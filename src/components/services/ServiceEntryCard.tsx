import { useState } from 'react';
import { AlertTriangle, BadgeCheck, Copy, ExternalLink, Phone } from 'lucide-react';
import { useLanguage } from '../../i18n';
import type { ServiceEntry } from '../../types';

/** Only http(s) links are rendered, so stored data cannot inject other schemes. */
function safeHref(url: string | undefined): string | null {
  if (!url) return null;
  return /^https?:\/\//i.test(url) ? url : null;
}

/** A `tel:` href for the number, or null when it has no dialable characters. */
export function buildTelHref(number: string): string | null {
  const digits = number.replace(/[^\d+]/g, '');
  return digits ? `tel:${digits}` : null;
}

/** Renders one Service_Entry following its Verification_Status (Req 10.2-10.5). */
export default function ServiceEntryCard({ entry }: { entry: ServiceEntry }) {
  const { t } = useLanguage();
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const verified = entry.verificationStatus === 'verified';
  const tel = verified ? buildTelHref(entry.number) : null;
  const map = safeHref(entry.mapLink);
  const site = safeHref(entry.website);

  async function copy() {
    try {
      await navigator.clipboard.writeText(entry.number);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  }

  return (
    <li className="rounded-card bg-white p-4 shadow-card" data-testid="service-entry">
      <h3 className="font-semibold">{entry.name}</h3>
      <p className="mt-1 text-sm text-plum-700">{entry.description}</p>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        {tel ? (
          <a
            href={tel}
            className="inline-flex items-center gap-2 rounded-full bg-brand-700 px-4 py-2 font-semibold text-white"
          >
            <Phone aria-hidden="true" className="h-4 w-4" />
            <span className="sr-only">{t('services.call')} </span>
            {entry.number}
          </a>
        ) : (
          <>
            <span className="rounded-lg bg-lavender-100 px-3 py-2 font-mono font-semibold" data-testid="service-number">
              {entry.number}
            </span>
            <button
              type="button"
              onClick={copy}
              className="inline-flex items-center gap-2 rounded-full border border-brand-700 px-4 py-2 text-brand-700"
            >
              <Copy aria-hidden="true" className="h-4 w-4" />
              {t('services.copy')}
            </button>
          </>
        )}
      </div>
      {copyState !== 'idle' && (
        <p role="status" className="mt-1 text-sm">
          {copyState === 'copied' ? t('services.copied') : t('services.copyFailed')}
        </p>
      )}

      <p className="mt-3 flex items-center gap-2 text-sm font-semibold">
        {verified ? (
          <BadgeCheck aria-hidden="true" className="h-4 w-4 text-brand-700" />
        ) : (
          <AlertTriangle aria-hidden="true" className="h-4 w-4 text-accent-700" />
        )}
        <span>{verified ? t('services.verifiedLabel') : t('services.unverifiedLabel')}</span>
      </p>
      <p className="text-sm text-plum-700">
        {t('services.lastVerified')}: {entry.lastVerifiedAt ?? t('services.neverVerified')}
      </p>

      {(map || site) && (
        <p className="mt-2 flex flex-wrap gap-4 text-sm">
          {map && (
            <a href={map} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline">
              <ExternalLink aria-hidden="true" className="h-4 w-4" />
              {t('services.mapLink')}
            </a>
          )}
          {site && (
            <a href={site} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline">
              <ExternalLink aria-hidden="true" className="h-4 w-4" />
              {t('services.website')}
            </a>
          )}
        </p>
      )}
    </li>
  );
}
