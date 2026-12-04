import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { Alert, Button, FormField, PasswordInput, controlClass, focusRing } from '../../components/ui';
import * as authService from '../../services/authService';
import type { ApiResult } from '../../services/authService';
import { useAuth } from '../../store/AuthContext';
import AuthLayout from './AuthLayout';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_MIN = 10;
const linkClass = `font-semibold text-brand-700 underline ${focusRing}`;

function fieldMessage(code: string | undefined): string | undefined {
  switch (code) {
    case undefined:
      return undefined;
    case 'invalid_email':
      return 'Enter a valid email address.';
    case 'password_too_short':
      return `Use at least ${PASSWORD_MIN} characters.`;
    default:
      return 'Please check this field.';
  }
}

function ErrorAlert({ result }: { result: ApiResult<unknown> | null }) {
  if (!result || result.ok) return null;
  return <Alert variant={result.code === 'unavailable' ? 'warning' : 'error'}>{result.message}</Alert>;
}

function useSubmit<T>(run: () => Promise<ApiResult<T>>) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ApiResult<T> | null>(null);
  const submit = async () => {
    setBusy(true);
    setResult(null);
    const r = await run();
    setResult(r);
    setBusy(false);
    return r;
  };
  return { busy, result, submit };
}

export function LoginPage() {
  const { login, status } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailError, setEmailError] = useState<string>();
  const { busy, result, submit } = useSubmit(() => login(email.trim(), password));

  if (status === 'signedIn') return <Navigate to="/dashboard" replace />;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!EMAIL_PATTERN.test(email.trim())) {
      setEmailError('Enter a valid email address.');
      return;
    }
    setEmailError(undefined);
    const r = await submit();
    if (r.ok) navigate('/dashboard');
  };

  return (
    <AuthLayout title="Log in" intro="Sign in to sync your safety data to your account.">
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <FormField label="Email" required error={emailError}>
          <input type="email" autoComplete="email" className={controlClass} value={email} onChange={(e) => setEmail(e.target.value)} />
        </FormField>
        <FormField label="Password" required>
          <PasswordInput autoComplete="current-password" className={controlClass} value={password} onChange={(e) => setPassword(e.target.value)} />
        </FormField>
        <ErrorAlert result={result} />
        <Button type="submit" loading={busy} disabled={!password || !email} className="w-full">
          Log in
        </Button>
      </form>
      <p className="text-sm">
        <Link to="/forgot-password" className={linkClass}>Forgot your password?</Link>
      </p>
      <p className="text-sm">
        New here? <Link to="/signup" className={linkClass}>Create an account</Link>
      </p>
    </AuthLayout>
  );
}

export function SignupPage() {
  const { signup, status } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [notSignedIn, setNotSignedIn] = useState(false);
  const { busy, result, submit } = useSubmit(() => signup(email.trim(), password, displayName.trim()));

  if (status === 'signedIn' && !notSignedIn) return <Navigate to="/dashboard" replace />;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const next: { email?: string; password?: string } = {};
    if (!EMAIL_PATTERN.test(email.trim())) next.email = 'Enter a valid email address.';
    if (password.length < PASSWORD_MIN) next.password = `Use at least ${PASSWORD_MIN} characters.`;
    setErrors(next);
    if (next.email || next.password) return;
    const r = await submit();
    if (!r.ok) {
      setErrors({ email: fieldMessage(r.fields?.email), password: fieldMessage(r.fields?.password) });
      return;
    }
    if (r.data.signedIn) navigate('/dashboard');
    else setNotSignedIn(true);
  };

  return (
    <AuthLayout title="Create your account" intro="An account is optional. Your data stays on this device unless you sign in.">
      {notSignedIn ? (
        <div className="space-y-3">
          <Alert variant="info" title="Request received">
            If this email can be registered, your account is ready. If you already have an account, use Log in instead.
          </Alert>
          <Link to="/login" className={linkClass}>Go to Log in</Link>
        </div>
      ) : (
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <FormField label="Your name" hint="Optional. Shown to your trusted contacts in SOS alerts, e.g. “SOS from Aisha”.">
            <input type="text" autoComplete="name" maxLength={60} className={controlClass} value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
          </FormField>
          <FormField label="Email" required error={errors.email}>
            <input type="email" autoComplete="email" className={controlClass} value={email} onChange={(e) => setEmail(e.target.value)} />
          </FormField>
          <FormField label="Password" required hint={`At least ${PASSWORD_MIN} characters.`} error={errors.password}>
            <PasswordInput autoComplete="new-password" className={controlClass} value={password} onChange={(e) => setPassword(e.target.value)} />
          </FormField>
          <ErrorAlert result={result} />
          <Button type="submit" loading={busy} className="w-full">
            Sign up
          </Button>
        </form>
      )}
      <p className="text-sm">
        Already have an account? <Link to="/login" className={linkClass}>Log in</Link>
      </p>
    </AuthLayout>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string>();
  const { busy, result, submit } = useSubmit(() => authService.requestPasswordReset(email.trim()));

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!EMAIL_PATTERN.test(email.trim())) {
      setEmailError('Enter a valid email address.');
      return;
    }
    setEmailError(undefined);
    await submit();
  };

  return (
    <AuthLayout title="Reset your password" intro="Enter your account email. If email delivery is set up on this server, a reset link is sent.">
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <FormField label="Email" required error={emailError}>
          <input type="email" autoComplete="email" className={controlClass} value={email} onChange={(e) => setEmail(e.target.value)} />
        </FormField>
        <ErrorAlert result={result} />
        {result?.ok && (
          <Alert variant="info" title="Request received">
            {result.data.message} Email delivery depends on server configuration, so we cannot confirm that a message was sent.
          </Alert>
        )}
        <Button type="submit" loading={busy} className="w-full">
          Send reset link
        </Button>
      </form>
      <p className="text-sm">
        <Link to="/login" className={linkClass}>Back to Log in</Link>
      </p>
    </AuthLayout>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string>();
  const { busy, result, submit } = useSubmit(() => authService.resetPassword(token, password));

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < PASSWORD_MIN) {
      setPasswordError(`Use at least ${PASSWORD_MIN} characters.`);
      return;
    }
    setPasswordError(undefined);
    await submit();
  };

  return (
    <AuthLayout title="Choose a new password">
      {!token ? (
        <Alert variant="error">This reset link is missing its token. Request a new link.</Alert>
      ) : result?.ok ? (
        <Alert variant="success" title="Password changed">
          You were signed out everywhere. <Link to="/login" className={linkClass}>Log in with your new password</Link>.
        </Alert>
      ) : (
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <FormField label="New password" required hint={`At least ${PASSWORD_MIN} characters.`} error={passwordError}>
            <PasswordInput autoComplete="new-password" className={controlClass} value={password} onChange={(e) => setPassword(e.target.value)} />
          </FormField>
          <ErrorAlert result={result} />
          <Button type="submit" loading={busy} className="w-full">
            Change password
          </Button>
        </form>
      )}
      <p className="text-sm">
        <Link to="/forgot-password" className={linkClass}>Request a new link</Link>
      </p>
    </AuthLayout>
  );
}

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [result, setResult] = useState<ApiResult<unknown> | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    void authService.verifyEmail(token).then(setResult);
  }, [token]);

  return (
    <AuthLayout title="Verify your email">
      {!token ? (
        <Alert variant="error">This verification link is missing its token.</Alert>
      ) : !result ? (
        <p role="status">Verifying…</p>
      ) : result.ok ? (
        <Alert variant="success" title="Email verified">Thank you. Your email address is now verified.</Alert>
      ) : (
        <ErrorAlert result={result} />
      )}
      <p className="text-sm">
        <Link to="/dashboard" className={linkClass}>Open the app</Link>
      </p>
    </AuthLayout>
  );
}
