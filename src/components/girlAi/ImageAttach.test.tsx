import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ImageAttach from './ImageAttach';
import { validateVisionFile } from '../../services/visionService';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
let consent: 'granted' | 'not_set';
let analyzeResponse: () => Response;
const calls: string[] = [];

beforeEach(() => {
  consent = 'granted';
  analyzeResponse = () => json(200, { analysis: 'A desk with a laptop.' });
  calls.length = 0;
  document.cookie = 'sg_csrf=tok';
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }));
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? 'GET'} ${url}`);
      if (url === '/api/users/consents' && (init?.method ?? 'GET') === 'GET') {
        return json(200, { consents: [{ purpose: 'image_analysis', state: consent, policyVersion: null, updatedAt: null }] });
      }
      if (url === '/api/users/consents') {
        consent = 'granted';
        return json(200, { consent: {} });
      }
      if (url === '/api/vision/analyze') return analyzeResponse();
      return json(404, {});
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

const png = () => new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'a.png', { type: 'image/png' });

describe('validateVisionFile', () => {
  it('rejects wrong type and oversize with messages naming allowed types and size', () => {
    const t = validateVisionFile({ type: 'image/gif', size: 10 });
    expect(t).toMatchObject({ ok: false, problem: 'type' });
    expect(t.message).toMatch(/JPEG, PNG or WebP/);
    const s = validateVisionFile({ type: 'image/png', size: 5 * 1024 * 1024 });
    expect(s).toMatchObject({ ok: false, problem: 'size' });
    expect(s.message).toMatch(/4 MB/);
    expect(validateVisionFile({ type: 'image/webp', size: 100 }).ok).toBe(true);
  });
});

describe('ImageAttach', () => {
  it('rejects an unsupported file without calling the API', async () => {
    render(<ImageAttach />);
    await userEvent.upload(screen.getByTestId('image-input'), new File(['x'], 'a.gif', { type: 'image/gif' }), { applyAccept: false });
    expect(await screen.findByText(/not supported/i)).toHaveTextContent(/JPEG, PNG or WebP/);
    expect(calls).toEqual([]);
  });

  it('asks for consent first, then previews, analyzes and removes', async () => {
    consent = 'not_set';
    const onAnalysis = vi.fn();
    render(<ImageAttach onAnalysis={onAnalysis} />);
    await userEvent.upload(screen.getByTestId('image-input'), png());
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent(/sent to the configured AI provider/i);
    expect(dialog).toHaveTextContent(/not stored/i);
    expect(calls).not.toContain('POST /api/vision/analyze');
    await userEvent.click(screen.getByRole('button', { name: 'Allow and attach' }));
    expect(await screen.findByAltText(/Preview/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Analyze image' }));
    expect(await screen.findByTestId('image-analysis')).toHaveTextContent('A desk with a laptop.');
    expect(onAnalysis).toHaveBeenCalledWith('A desk with a laptop.', expect.any(File));
    await userEvent.click(screen.getByRole('button', { name: /Remove image/ }));
    expect(screen.queryByAltText(/Preview/)).toBeNull();
    expect(screen.getByRole('button', { name: /Attach image/ })).toBeInTheDocument();
  });

  it('declining consent discards the file', async () => {
    consent = 'not_set';
    render(<ImageAttach />);
    await userEvent.upload(screen.getByTestId('image-input'), png());
    await userEvent.click(await screen.findByRole('button', { name: 'No, cancel' }));
    expect(screen.queryByAltText(/Preview/)).toBeNull();
    expect(calls.some((c) => c.includes('/api/vision/analyze'))).toBe(false);
  });

  it('shows "Not configured" and invents nothing when the server has no vision provider', async () => {
    analyzeResponse = () => json(503, { error: 'vision_not_configured' });
    render(<ImageAttach />);
    await userEvent.upload(screen.getByTestId('image-input'), png());
    await userEvent.click(await screen.findByRole('button', { name: 'Analyze image' }));
    expect(await screen.findByText(/Not configured/)).toBeInTheDocument();
    expect(screen.queryByTestId('image-analysis')).toBeNull();
  });

  it('shows an error when the provider fails', async () => {
    analyzeResponse = () => json(502, { error: 'vision_failed' });
    render(<ImageAttach />);
    await userEvent.upload(screen.getByTestId('image-input'), png());
    await userEvent.click(await screen.findByRole('button', { name: 'Analyze image' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/No description was produced/));
  });
});
