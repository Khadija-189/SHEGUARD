import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ForgotPasswordPage, LoginPage, ResetPasswordPage, SignupPage } from './AuthPages';
import AccountPrivacyPanel from '../../components/common/AccountPrivacyPanel';
import { AuthProvider } from '../../store/AuthContext';

type Handler = (url: string, init?: RequestInit) => { status: number; body: unknown };
let handler: Handler;
const calls: Array<{ url: string; method: string; body?: string; csrf?: string }> = [];

beforeEach(() => {
  calls.length = 0;
  document.cookie = 'sg_csrf=tok123; path=/';
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const headers = (init?.headers ?? {}) as Record<string, string>;
      calls.push({ url, method: init?.method ?? 'GET', body: init?.body as string | undefined, csrf: headers['x-csrf-token'] });
      const r = handler(url, init);
      return new Response(JSON.stringify(r.body), { status: r.status });
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  document.cookie = 'sg_csrf=; Max-Age=0; path=/';
});

const unauth: Handler = (url) =>
  url === '/api/auth/me' ? { status: 401, body: { error: 'unauthenticated' } } : { status: 200, body: {} };

function renderAt(path: string, ui: React.ReactNode, route = path.split('?')[0]!) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <Routes>
          <Route path={route} element={ui} />
          <Route path="/dashboard" element={<p>dashboard</p>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('auth forms', () => {
  it('login validates the email before calling the API', async () => {
    handler = unauth;
    renderAt('/login', <LoginPage />);
    fireEvent.change(screen.getByLabelText(/Email/), { target: { value: 'nope' } });
    fireEvent.change(screen.getByLabelText(/Password/), { target: { value: 'whatever' } });
    fireEvent.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument();
    expect(calls.some((c) => c.url === '/api/auth/login')).toBe(false);
  });

  it('login sends the CSRF header and shows the server error honestly', async () => {
    handler = (url) =>
      url === '/api/auth/login' ? { status: 401, body: { error: 'invalid_credentials' } } : unauth(url);
    renderAt('/login', <LoginPage />);
    fireEvent.change(screen.getByLabelText(/Email/), { target: { value: 'a@b.co' } });
    fireEvent.change(screen.getByLabelText(/Password/), { target: { value: 'wrong-password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByText('Email or password is incorrect.')).toBeInTheDocument();
    const login = calls.find((c) => c.url === '/api/auth/login')!;
    expect(login.csrf).toBe('tok123');
    expect(JSON.parse(login.body!)).toEqual({ email: 'a@b.co', password: 'wrong-password' });
  });

  it('shows "accounts not available" on 503 database_not_configured', async () => {
    handler = () => ({ status: 503, body: { error: 'database_not_configured' } });
    renderAt('/login', <LoginPage />);
    fireEvent.change(screen.getByLabelText(/Email/), { target: { value: 'a@b.co' } });
    fireEvent.change(screen.getByLabelText(/Password/), { target: { value: 'password-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByText(/Accounts not available \(backend not configured\)/)).toBeInTheDocument();
  });

  it('signup enforces the password minimum client-side', async () => {
    handler = unauth;
    renderAt('/signup', <SignupPage />);
    fireEvent.change(screen.getByLabelText(/Email/), { target: { value: 'a@b.co' } });
    fireEvent.change(screen.getByLabelText(/Password/), { target: { value: 'short' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign up' }));
    expect(await screen.findByText(/at least 10 characters/i, { selector: '[role="alert"]' })).toBeInTheDocument();
    expect(calls.some((c) => c.url === '/api/auth/signup')).toBe(false);
  });

  it('forgot password does not claim an email was sent', async () => {
    handler = (url) =>
      url === '/api/auth/request-reset' ? { status: 200, body: { ok: true, message: 'If an account exists, a link will arrive.' } } : unauth(url);
    renderAt('/forgot-password', <ForgotPasswordPage />);
    fireEvent.change(screen.getByLabelText(/Email/), { target: { value: 'a@b.co' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send reset link' }));
    expect(await screen.findByText(/cannot confirm that a message was sent/)).toBeInTheDocument();
  });

  it('reset password reads the token from the query and posts it', async () => {
    handler = (url) => (url === '/api/auth/reset' ? { status: 200, body: { ok: true } } : unauth(url));
    renderAt('/reset-password?token=abcdefghijklmnopqrstuvwxyz', <ResetPasswordPage />, '/reset-password');
    fireEvent.change(screen.getByLabelText(/New password/), { target: { value: 'a long enough password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));
    expect(await screen.findByText('Password changed')).toBeInTheDocument();
    expect(JSON.parse(calls.find((c) => c.url === '/api/auth/reset')!.body!)).toEqual({
      token: 'abcdefghijklmnopqrstuvwxyz',
      password: 'a long enough password',
    });
  });

  it('reset password without a token shows an error and no form', () => {
    handler = unauth;
    renderAt('/reset-password', <ResetPasswordPage />);
    expect(screen.getByText(/missing its token/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/New password/)).toBeNull();
  });
});

describe('AccountPrivacyPanel', () => {
  it('is clearly local-only and disabled when signed out', async () => {
    handler = unauth;
    render(
      <MemoryRouter>
        <AuthProvider>
          <AccountPrivacyPanel />
        </AuthProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByText(/everything stays on this device/i)).toBeInTheDocument();
    expect(screen.getByTestId('consent-analytics')).toBeDisabled();
    expect(screen.queryByTestId('delete-my-account')).toBeNull();
  });

  it('requires two confirmations plus password before deleting', async () => {
    handler = (url) => {
      if (url === '/api/auth/me') return { status: 200, body: { user: { id: 'u', email: 'a@b.co', role: 'user', emailVerified: false } } };
      if (url === '/api/users/consents') return { status: 200, body: { consents: [] } };
      if (url === '/api/users/delete') return { status: 403, body: { error: 'invalid_password' } };
      return { status: 200, body: {} };
    };
    render(
      <MemoryRouter>
        <AuthProvider>
          <AccountPrivacyPanel />
        </AuthProvider>
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByTestId('delete-my-account'));
    expect(calls.some((c) => c.url === '/api/users/delete')).toBe(false);
    fireEvent.click(screen.getByTestId('delete-continue'));
    fireEvent.change(screen.getByLabelText(/Password/), { target: { value: 'bad password' } });
    fireEvent.click(screen.getByTestId('delete-confirm'));
    await waitFor(() => expect(screen.getByTestId('account-privacy-status').textContent).toMatch(/not deleted.*not correct/i));
  });
});
