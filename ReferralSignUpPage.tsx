import React, { useState } from 'react';
import { useSignUp } from '@clerk/react';
import { Link, useNavigate } from 'react-router-dom';
import ReferralPortalHeader from './components/ReferralPortalHeader';

type FormValues = {
  name: string;
  lastName: string;
  whatsappNumber: string;
  emailAddress: string;
  password: string;
};

const inputClass =
  'mt-2 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-blue-600 focus:ring-4 focus:ring-blue-100';
const labelClass = 'block text-sm font-semibold text-slate-700';

const ReferralSignUpPage: React.FC = () => {
  const { signUp, fetchStatus } = useSignUp();
  const navigate = useNavigate();
  const [form, setForm] = useState<FormValues>({
    name: '',
    lastName: '',
    whatsappNumber: '',
    emailAddress: '',
    password: '',
  });
  const [verificationCode, setVerificationCode] = useState('');
  const [step, setStep] = useState<'details' | 'verify'>('details');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const finishSignUp = async () => {
    const result = await signUp.finalize();
    if (result.error) throw new Error(result.error.message);
    navigate('/referral/dashboard', { replace: true });
  };

  const submitDetails = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await signUp.password({
        emailAddress: form.emailAddress.trim(),
        password: form.password,
        unsafeMetadata: {
          firstName: form.name.trim(),
          lastName: form.lastName.trim(),
          whatsappNumber: form.whatsappNumber.trim(),
        },
      });
      if (result.error) throw new Error(result.error.message);

      if (signUp.status === 'complete') {
        await finishSignUp();
        return;
      }

      const verification = await signUp.verifications.sendEmailCode();
      if (verification.error) throw new Error(verification.error.message);
      setStep('verify');
      setNotice(`We sent a verification code to ${form.emailAddress.trim()}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create your account. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const verifyEmail = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await signUp.verifications.verifyEmailCode({ code: verificationCode.trim() });
      if (result.error) throw new Error(result.error.message);
      if (signUp.status !== 'complete') {
        throw new Error('Email verification is complete, but your account still needs another step. Please contact IPT One.');
      }
      await finishSignUp();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify your email. Please check the code and try again.');
    } finally {
      setBusy(false);
    }
  };

  const resendCode = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await signUp.verifications.sendEmailCode();
      if (result.error) throw new Error(result.error.message);
      setNotice(`A new verification code was sent to ${form.emailAddress.trim()}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to resend the verification code.');
    } finally {
      setBusy(false);
    }
  };

  const changeDetails = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await signUp.reset();
      if (result.error) throw new Error(result.error.message);
      setVerificationCode('');
      setStep('details');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to restart account creation.');
    } finally {
      setBusy(false);
    }
  };

  const isBusy = busy || fetchStatus === 'fetching';

  return (
    <main className="mx-auto w-full max-w-md">
      <ReferralPortalHeader />
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xl shadow-slate-900/5 sm:p-8">
        <div className="mb-6">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-700">IPT One Affiliate Portal</p>
          <h1 className="mt-2 text-2xl font-black text-slate-950">
            {step === 'details' ? 'Create your account' : 'Verify your email'}
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            {step === 'details'
              ? 'Enter your contact details to create your affiliate account.'
              : `Enter the verification code sent to ${form.emailAddress.trim()}.`}
          </p>
        </div>

        {error && <p role="alert" className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
        {notice && <p role="status" className="mb-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}

        {step === 'details' ? (
          <form onSubmit={submitDetails} className="space-y-4">
            <label className={labelClass}>
              Name
              <input
                className={inputClass}
                required
                autoComplete="given-name"
                maxLength={80}
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
              />
            </label>
            <label className={labelClass}>
              Last name
              <input
                className={inputClass}
                required
                autoComplete="family-name"
                maxLength={80}
                value={form.lastName}
                onChange={(event) => setForm({ ...form, lastName: event.target.value })}
              />
            </label>
            <label className={labelClass}>
              WhatsApp Number
              <input
                className={inputClass}
                required
                type="tel"
                autoComplete="tel"
                inputMode="tel"
                pattern="\\+?[0-9\\s().-]{7,20}"
                title="Enter a valid phone number, including country code if available."
                placeholder="+27 82 123 4567"
                maxLength={24}
                value={form.whatsappNumber}
                onChange={(event) => setForm({ ...form, whatsappNumber: event.target.value })}
              />
            </label>
            <label className={labelClass}>
              Email address
              <input
                className={inputClass}
                required
                type="email"
                autoComplete="email"
                maxLength={254}
                value={form.emailAddress}
                onChange={(event) => setForm({ ...form, emailAddress: event.target.value })}
              />
            </label>
            <label className={labelClass}>
              Password
              <input
                className={inputClass}
                required
                type="password"
                autoComplete="new-password"
                minLength={8}
                value={form.password}
                onChange={(event) => setForm({ ...form, password: event.target.value })}
              />
            </label>
            <button
              type="submit"
              disabled={isBusy}
              className="mt-2 min-h-12 w-full rounded-xl bg-blue-700 px-5 py-3 font-bold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isBusy ? 'Creating account…' : 'Create account'}
            </button>
            <p className="pt-2 text-center text-sm text-slate-600">
              Already have an account?{' '}
              <Link to="/sign-in" className="font-bold text-blue-700 hover:underline">Sign in</Link>
            </p>
          </form>
        ) : (
          <form onSubmit={verifyEmail} className="space-y-4">
            <label className={labelClass}>
              Verification code
              <input
                className={inputClass}
                required
                autoComplete="one-time-code"
                inputMode="numeric"
                maxLength={10}
                value={verificationCode}
                onChange={(event) => setVerificationCode(event.target.value)}
              />
            </label>
            <button
              type="submit"
              disabled={isBusy}
              className="min-h-12 w-full rounded-xl bg-blue-700 px-5 py-3 font-bold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isBusy ? 'Verifying…' : 'Verify email'}
            </button>
            <div className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm">
              <button type="button" disabled={isBusy} onClick={() => void resendCode()} className="font-semibold text-blue-700 hover:underline disabled:opacity-60">
                Resend code
              </button>
              <button type="button" disabled={isBusy} onClick={() => void changeDetails()} className="font-semibold text-slate-600 hover:underline disabled:opacity-60">
                Change details
              </button>
            </div>
          </form>
        )}
      </section>
    </main>
  );
};

export default ReferralSignUpPage;
