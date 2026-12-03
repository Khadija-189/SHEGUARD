import { useLanguage } from '../../i18n';
import { useAiProvider } from '../../hooks/useAiProvider';
import { isGemini, providerDisplayName } from '../../services/aiProvider';

/** Plain-English disclosure of where AI messages go. `variant` picks the key set. */
export function useAiDisclosure(key: 'girlAi' | 'image' | 'privacy' | 'settings' | 'faq'): string {
  const { t } = useLanguage();
  const id = useAiProvider();
  const provider = providerDisplayName(id);
  const text = t(`ai.disclosure.${key}`).split('{provider}').join(provider);
  return isGemini(id) ? `${text} ${t('ai.disclosure.freeTier')}` : text;
}

export default function AiDisclosure({ variant, className = 'text-sm' }: { variant: 'girlAi' | 'image' | 'privacy' | 'settings' | 'faq'; className?: string }) {
  const text = useAiDisclosure(variant);
  return (
    <p data-testid={`ai-disclosure-${variant}`} className={className}>
      {text}
    </p>
  );
}
