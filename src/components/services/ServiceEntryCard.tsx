import { useState } from 'react';
import { AlertTriangle, BadgeCheck, Copy, ExternalLink, Phone } from 'lucide-react';
import { useLanguage } from '../../i18n';
import type { ServiceEntry } from '../../types';
import { Badge, Button, Card, focusRing } from '../ui';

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
  const source = safeHref(entry.source);

  async function copy() {
    try {
      await navigator.clipboard.writeText(entry.number);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  }

  return (
    <li data-testid="service-entry">
      <Card as="div" className="h-full">
      <h3 className="font-semibold">{entry.name}</h3>
      <p className="mt-1 text-sm text-brand-700">{entry.description}</p>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        {tel ? (
          <a
            href={tel}
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-full bg-brand-700 px-4 py-2 font-semibold text-white hover:bg-brand-800 ${focusRing}`}
          >
            <Phone aria-hidden="true" className="h-4 w-4" />
            <span className="sr-only">{t('services.call')} </span>
            {entry.number}
          </a>
        ) : (
          <>
            <span className="rounded-lg bg-blush-100 px-3 py-2 font-mono font-semibold break-all" data-testid="service-number">
              {entry.number}
            </span>
            <Button variant="secondary" onClick={copy}>
              <Copy aria-hidden="true" className="h-4 w-4" />
              {t('services.copy')}
            </Button>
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
          <AlertTriangle aria-hidden="true" className="h-4 w-4 text-red-700" />
        )}
        <Badge variant={verified ? 'success' : 'warning'}>{verified ? t('services.verifiedLabel') : t('services.unverifiedLabel')}</Badge>
      </p>
      <p className="text-sm text-brand-700">
        {t('services.lastVerified')}: {entry.lastVerifiedAt ?? t('services.neverVerified')}
      </p>

      {(map || site || source) && (
        <p className="mt-2 flex flex-wrap gap-4 text-sm">
          {map && (
            <a href={map} target="_blank" rel="noopener noreferrer" className={`inline-flex items-center gap-1 underline ${focusRing}`}>
              <ExternalLink aria-hidden="true" className="h-4 w-4" />
              {t('services.mapLink')}
            </a>
          )}
          {site && (
            <a href={site} target="_blank" rel="noopener noreferrer" className={`inline-flex items-center gap-1 underline ${focusRing}`}>
              <ExternalLink aria-hidden="true" className="h-4 w-4" />
              {t('services.website')}
            </a>
          )}
          {source && (
            <a href={source} target="_blank" rel="noopener noreferrer" className={`inline-flex items-center gap-1 underline ${focusRing}`}>
              <ExternalLink aria-hidden="true" className="h-4 w-4" />
              {t('services.source')}
            </a>
          )}
        </p>
      )}
      </Card>
    </li>
  );
}
