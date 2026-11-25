import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Logo } from './components/Logo';
import { TelephoneInput } from './components/TelephoneInput';
import { useAuth } from './AuthContext';
import { getTelephoneValidationError } from './telephoneValidation';

type FormValues = {
  name: string;
  lastName: string;
  whatsappNumber: string;
  email: string;
  password: string;
};

const inputClass =
  'mt-2 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-blue-600 focus:ring-4 focus:ring-blue-100';
const labelClass = 'block text-sm font-semibold text-slate-700';

const ReferralSignUpPage: React.FC = () => {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState<FormValues>({
    name: '',
    lastName: '',
    whatsappNumber: '',
    email: '',
    password: '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const telephoneError = getTelephoneValidationError(form.whatsappNumber, 'WhatsApp number');
    if (telephoneError) {
      setError(telephoneError);
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await register(form);
      navigate('/referral/dashboard', {
        replace: true,
        state: { welcomeEmailStatus: result.welcomeEmailStatus },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create your account. Please try again.');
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
        <div className="mb-6">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-700">IPT One Affiliate Portal</p>
          <h1 className="mt-2 text-2xl font-black text-slate-950">Create your account</h1>
          <p className="mt-2 text-sm leading-6 text-slate-600">Enter your contact details to join the affiliate program.</p>
        </div>
        <p className="mb-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Email verification is unavailable. New affiliate profiles remain paused until IPT One approves them.
        </p>
        {error && <p role="alert" className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
        <form onSubmit={submit} className="space-y-4">
          <label className={labelClass}>
            Name
            <input className={inputClass} required autoComplete="given-name" maxLength={80} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
          </label>
          <label className={labelClass}>
            Last name
            <input className={inputClass} required autoComplete="family-name" maxLength={80} value={form.lastName} onChange={(event) => setForm({ ...form, lastName: event.target.value })} />
          </label>
          <label className={labelClass}>
            WhatsApp Number
            <TelephoneInput
              className={inputClass}
              placeholder="e.g. 0821234567"
              value={form.whatsappNumber}
              onChange={(event) => setForm({ ...form, whatsappNumber: event.target.value })}
            />
          </label>
          <label className={labelClass}>
            Email address
            <input className={inputClass} required type="email" autoComplete="email" maxLength={254} value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
          </label>
          <label className={labelClass}>
            Password
            <input
              className={inputClass}
              required
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={128}
              value={form.password}
              onChange={(event) => setForm({ ...form, password: event.target.value })}
            />
            <span className="mt-1 block text-xs font-normal text-slate-500">Use at least 12 characters.</span>
          </label>
          <button
            type="submit"
            disabled={busy}
            className="mt-2 min-h-12 w-full rounded-xl bg-blue-700 px-5 py-3 font-bold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy ? 'Creating account…' : 'Create account'}
          </button>
          <p className="pt-2 text-center text-sm text-slate-600">
            Already have an account? <Link to="/sign-in" className="font-bold text-blue-700 hover:underline">Sign in</Link>
          </p>
          <p className="pt-2 text-center text-sm">
            <Link to="/" className="font-semibold text-blue-700 hover:underline">Back to Main Site</Link>
          </p>
        </form>
      </section>
    </main>
  );
};

export default ReferralSignUpPage;
