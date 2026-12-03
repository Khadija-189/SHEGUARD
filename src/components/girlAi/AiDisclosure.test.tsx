import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import AiDisclosure from './AiDisclosure';
import { resetAiProviderCache } from '../../services/aiProvider';

afterEach(() => {
  resetAiProviderCache();
  vi.unstubAllGlobals();
});
const stubHealth = (body: unknown) =>
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => body })));

describe('AiDisclosure', () => {
  it('names Google Gemini and the free-tier data use when the provider is gemini', async () => {
    stubHealth({ configured: true, aiProvider: 'gemini' });
    render(<AiDisclosure variant="privacy" />);
    const el = await screen.findByText(/Google Gemini/);
    expect(el.textContent).toMatch(/free tier, Google may use this data to improve its products/);
    expect(el.textContent).toMatch(/identifying details/);
    expect(el.textContent).toMatch(/built-in safety replies/);
  });
  it('uses generic wording when no provider is reported', async () => {
    stubHealth({ configured: true });
    render(<AiDisclosure variant="girlAi" />);
    expect((await screen.findByTestId('ai-disclosure-girlAi')).textContent).toMatch(/the configured AI provider/);
  });
});
