import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Alert } from '../components/ui';
import { useAuth } from '../lib/auth';
import { errorMessage, supabase } from '../lib/supabase';

function AuthCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-md px-4 py-10">
      <div className="card p-6">
        <h1 className="text-xl font-bold">{title}</h1>
        <div className="mt-4">{children}</div>
      </div>
    </div>
  );
}

export function Login() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { session, profile, loading: authLoading } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const next = params.get('next');

  useEffect(() => {
    if (!authLoading && session && profile) {
      navigate(next || (profile.role === 'admin' ? '/admin' : profile.role === 'provider' ? '/provider' : '/'), {
        replace: true,
      });
    }
  }, [authLoading, session, profile, next, navigate]);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) {
      setError(
        /confirm/i.test(error.message)
          ? 'Please confirm your email first — check your inbox for the link we sent.'
          : /invalid/i.test(error.message)
            ? 'Wrong email or password.'
            : error.message,
      );
      setBusy(false);
    }
  };

  return (
    <AuthCard title="Sign in">
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input id="email" className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <input id="password" className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        {error && <Alert kind="error">{error}</Alert>}
        <button className="btn btn-primary w-full" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
      <div className="mt-4 flex justify-between text-sm">
        <Link to="/reset-password" className="text-brand-800 underline">Forgot password?</Link>
        <Link to="/signup" className="text-brand-800 underline">Create an account</Link>
      </div>
    </AuthCard>
  );
}

export function Signup() {
  const [params] = useSearchParams();
  const [role, setRole] = useState<'student' | 'provider'>(params.get('role') === 'provider' ? 'provider' : 'student');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const navigate = useNavigate();

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < 8) return setError('Use at least 8 characters for your password.');
    setBusy(true);
    setError(null);
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: { full_name: fullName.trim(), role },
        emailRedirectTo: `${window.location.origin}/login${role === 'provider' ? '?next=/provider' : ''}`,
      },
    });
    setBusy(false);
    if (error) return setError(errorMessage(error));
    if (data.session) navigate(role === 'provider' ? '/provider' : '/');
    else setDone(true);
  };

  if (done)
    return (
      <AuthCard title="Check your email">
        <Alert kind="success">
          We sent a confirmation link to <strong>{email}</strong>. Open it to activate your account, then sign in.
        </Alert>
      </AuthCard>
    );

  return (
    <AuthCard title="Create your account">
      <div className="mb-4 grid grid-cols-2 gap-2 rounded-lg bg-stone-100 p-1 text-sm font-medium">
        {(['student', 'provider'] as const).map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => setRole(r)}
            className={`rounded-md px-3 py-2 ${role === r ? 'bg-white shadow' : 'text-stone-600'}`}
          >
            {r === 'student' ? "I'm a student" : 'I have rooms to list'}
          </button>
        ))}
      </div>
      {role === 'student' && (
        <p className="mb-4 text-sm text-stone-600">
          You don't need an account to search or contact providers. An account lets you save favourites later.
        </p>
      )}
      {role === 'provider' && (
        <p className="mb-4 text-sm text-stone-600">
          Basic listings are <strong>free</strong>. After signing up you'll add your contact details, then submit
          listings for a quick review.
        </p>
      )}
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label className="label" htmlFor="name">Full name</label>
          <input id="name" className="input" required maxLength={120} value={fullName} onChange={(e) => setFullName(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input id="email" className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <input id="password" className="input" type="password" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        {error && <Alert kind="error">{error}</Alert>}
        <button className="btn btn-primary w-full" disabled={busy}>
          {busy ? 'Creating account…' : 'Create account'}
        </button>
        <p className="text-xs text-stone-500">
          By continuing you agree to the <Link to="/terms" className="underline">terms and privacy notice</Link>.
        </p>
      </form>
      <p className="mt-4 text-sm">
        Already registered? <Link to="/login" className="text-brand-800 underline">Sign in</Link>
      </p>
    </AuthCard>
  );
}

export function ResetPassword() {
  const { session } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [recovery, setRecovery] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') setRecovery(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  if (recovery || (session && window.location.hash.includes('type=recovery'))) {
    return (
      <AuthCard title="Choose a new password">
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const { error } = await supabase.auth.updateUser({ password });
            if (error) setError(errorMessage(error));
            else navigate('/login');
          }}
        >
          <input className="input" type="password" minLength={8} required placeholder="New password" value={password} onChange={(e) => setPassword(e.target.value)} />
          {error && <Alert kind="error">{error}</Alert>}
          <button className="btn btn-primary w-full">Save password</button>
        </form>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Reset your password">
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
            redirectTo: `${window.location.origin}/reset-password`,
          });
          if (error) setError(errorMessage(error));
          else setMessage('If that email is registered, a reset link is on its way.');
        }}
      >
        <input className="input" type="email" required placeholder="Your email" value={email} onChange={(e) => setEmail(e.target.value)} />
        {error && <Alert kind="error">{error}</Alert>}
        {message && <Alert kind="success">{message}</Alert>}
        <button className="btn btn-primary w-full">Send reset link</button>
      </form>
    </AuthCard>
  );
}
