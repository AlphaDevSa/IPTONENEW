import React from 'react';
import { Link } from 'react-router-dom';
import ReferralPortalHeader from './components/ReferralPortalHeader';

const ReferralForgotPasswordPage: React.FC = () => (
  <main className="mx-auto w-full max-w-md">
    <ReferralPortalHeader />
    <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xl shadow-slate-900/5 sm:p-8">
      <p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-700">IPT One Affiliate Portal</p>
      <h1 className="mt-2 text-2xl font-black text-slate-950">Password reset</h1>
      <p className="mt-3 text-sm leading-6 text-slate-600">
        Password reset emails are not enabled. Contact IPT One support or an administrator to request a one-time reset link.
      </p>
      <Link to="/sign-in" className="mt-6 inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-blue-700 px-5 py-3 font-bold text-white hover:bg-blue-800">
        Return to sign in
      </Link>
    </section>
  </main>
);

export default ReferralForgotPasswordPage;
