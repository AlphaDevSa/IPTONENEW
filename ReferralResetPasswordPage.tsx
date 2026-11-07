import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import ReferralPortalHeader from './components/ReferralPortalHeader';
import { referralApi } from './referralApi';

const inputClass =
  'mt-2 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-blue-600 focus:ring-4 focus:ring-blue-100';
const labelClass = 'block text-sm font-semibold text-slate-700';

const ReferralResetPasswordPage: React.FC = () => {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const token = new URLSearchParams(location.search).get('token') || '';

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    if (password !== confirmPassword) {
      setError('The passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      await referralApi('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, password }),
      });
      setDone(true);
      window.setTimeout(() => navigate('/sign-in', { replace: true }), 1800);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset the password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto w-full max-w-md">
      <ReferralPortalHeader />
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xl shadow-slate-900/5 sm:p-8">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-700">IPT One Affiliate Portal</p>
        <h1 className="mt-2 text-2xl font-black text-slate-950">Set a new password</h1>
        {!token && <p role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">This reset link is missing its token. Ask the administrator for a new link.</p>}
        {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
        {done ? (
          <p role="status" className="mt-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">Password updated. Redirecting to sign in…</p>
        ) : token ? (
          <form onSubmit={submit} className="mt-6 space-y-4">
            <label className={labelClass}>
              New password
              <input className={inputClass} required type="password" autoComplete="new-password" minLength={12} maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} />
            </label>
            <label className={labelClass}>
              Confirm new password
              <input className={inputClass} required type="password" autoComplete="new-password" minLength={12} maxLength={128} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
            </label>
            <button type="submit" disabled={busy} className="min-h-12 w-full rounded-xl bg-blue-700 px-5 py-3 font-bold text-white hover:bg-blue-800 disabled:opacity-60">
              {busy ? 'Updating…' : 'Update password'}
            </button>
          </form>
        ) : (
          <Link to="/sign-in" className="mt-6 inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-blue-700 px-5 py-3 font-bold text-white hover:bg-blue-800">
            Return to sign in
          </Link>
        )}
      </section>
    </main>
  );
};

export default ReferralResetPasswordPage;
