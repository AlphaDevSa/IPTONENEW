import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Logo } from './components/Logo';
import { useAuth } from './AuthContext';

const inputClass =
  'mt-2 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-blue-600 focus:ring-4 focus:ring-blue-100';
const labelClass = 'block text-sm font-semibold text-slate-700';

const ReferralSignInPage: React.FC = () => {
  const { login } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const signOutNotice = (location.state as { idleLogout?: boolean; logoutError?: string } | null);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const user = await login(email, password);
      navigate(user.role === 'admin' ? '/admin' : '/referral/dashboard', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto w-full max-w-md">
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xl shadow-slate-900/5 sm:p-8">
        <Link to="/" aria-label="IPT One main site" className="mb-6 inline-flex">
          <Logo className="h-12 w-auto sm:h-14" />
        </Link>
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-700">IPT One Affiliate Portal</p>
        <h1 className="mt-2 text-2xl font-black text-slate-950">Sign in</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">Sign in to manage your referral account.</p>
        {signOutNotice?.idleLogout && <p role="status" className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">You were logged out after 10 minutes of inactivity.</p>}
        {signOutNotice?.logoutError && <p role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{signOutNotice.logoutError}</p>}
        {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
        <form onSubmit={submit} className="mt-6 space-y-4">
          <label className={labelClass}>
            Email address
            <input className={inputClass} required type="email" autoComplete="email" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} />
          </label>
          <label className={labelClass}>
            Password
            <input className={inputClass} required type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} />
          </label>
          <div className="text-right text-sm">
            <Link to="/forgot-password" className="font-semibold text-blue-700 hover:underline">Forgot password?</Link>
          </div>
          <button
            type="submit"
            disabled={busy}
            className="min-h-12 w-full rounded-xl bg-blue-700 px-5 py-3 font-bold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
          <p className="pt-2 text-center text-sm text-slate-600">
            Need an account? <Link to="/sign-up" className="font-bold text-blue-700 hover:underline">Create one</Link>
          </p>
          <p className="pt-2 text-center text-sm">
            <Link to="/" className="font-semibold text-blue-700 hover:underline">Back to Main Site</Link>
          </p>
        </form>
      </section>
    </main>
  );
};

export default ReferralSignInPage;
