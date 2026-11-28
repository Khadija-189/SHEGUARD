import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ContactPage, { CONTACT_EMAIL } from './ContactPage';

let reply: { status: number; body: unknown } | 'network';
const bodies: string[] = [];

beforeEach(() => {
  bodies.length = 0;
  document.cookie = 'sg_csrf=tok; path=/';
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init?: RequestInit) => {
      bodies.push(String(init?.body ?? ''));
      if (reply === 'network') throw new TypeError('offline');
      return new Response(JSON.stringify(reply.body), { status: reply.status });
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  document.cookie = 'sg_csrf=; Max-Age=0; path=/';
});

function fill(email: string, message: string) {
  render(<MemoryRouter><ContactPage /></MemoryRouter>);
  fireEvent.change(screen.getByLabelText(/your email/i), { target: { value: email } });
  fireEvent.change(screen.getByLabelText(/^message/i), { target: { value: message } });
  fireEvent.submit(screen.getByTestId('contact-form'));
}

describe('ContactPage form', () => {
  it('validates before sending', () => {
    fill('nope', '');
    expect(bodies.length).toBe(0);
    expect(screen.getByText('Enter a valid email address.')).toBeInTheDocument();
    expect(screen.getByText('Write a message.')).toBeInTheDocument();
  });

  it('shows a received message with the reference, without promising a reply time', async () => {
    reply = { status: 201, body: { ok: true, ticketReference: 'SG-ABCD1234' } };
    fill('a@b.co', 'Hello');
    const ok = await screen.findByTestId('contact-sent');
    expect(ok.textContent).toMatch(/received by SHEGUARD/);
    expect(ok.textContent).toMatch(/SG-ABCD1234/);
    expect(ok.textContent).not.toMatch(/hours|days|soon/i);
    expect(JSON.parse(bodies[0]!)).toEqual({ email: 'a@b.co', message: 'Hello', website: '' });
  });

  it('shows "awaiting configuration" and keeps the mailto when the backend has no database', async () => {
    reply = { status: 503, body: { error: 'database_not_configured' } };
    fill('a@b.co', 'Hello');
    await screen.findByTestId('contact-unavailable');
    expect(screen.getByText(/contact form awaiting configuration/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: CONTACT_EMAIL }).getAttribute('href')).toMatch(/^mailto:/);
  });

  it('treats a network failure as unavailable', async () => {
    reply = 'network';
    fill('a@b.co', 'Hello');
    await waitFor(() => expect(screen.getByTestId('contact-unavailable')).toBeInTheDocument());
  });

  it('shows a retry error on rate limit and keeps the form', async () => {
    reply = { status: 429, body: { error: 'rate_limited' } };
    fill('a@b.co', 'Hello');
    await screen.findByText(/too many messages/i);
    expect(screen.getByTestId('contact-form')).toBeInTheDocument();
  });
});
