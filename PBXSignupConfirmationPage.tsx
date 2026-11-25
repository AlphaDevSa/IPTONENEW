import React, { useEffect, useRef } from 'react';
import { Logo } from './components/Logo';
import { trackEvent } from './analytics';

const PBXSignupConfirmationPage: React.FC = () => {
  const eventSent = useRef(false);

  useEffect(() => {
    if (eventSent.current) return;
    eventSent.current = true;
    trackEvent('pbx_signup_completed');
  }, []);

  return (
    <main className="flex min-h-[65vh] items-center justify-center bg-gradient-to-b from-slate-50 to-white px-4 py-16">
      <section className="w-full max-w-2xl rounded-3xl border border-gray-200 bg-white p-8 text-center shadow-xl sm:-translate-y-6 sm:p-12">
        <a href="/" aria-label="IPT One home" className="inline-block">
          <Logo className="mx-auto mb-8 h-12 w-auto" />
        </a>
        <div
          aria-hidden="true"
          className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-green-100 text-3xl font-bold text-green-700"
        >
          ✓
        </div>
        <p className="mb-3 text-sm font-bold uppercase tracking-[0.16em] text-brand-blue">
          Hosted PBX sign-up
        </p>
        <h1 className="text-3xl font-extrabold text-gray-900 sm:text-4xl">
          Thank you — we received your request.
        </h1>
        <p className="mx-auto mt-5 max-w-xl text-lg leading-relaxed text-gray-600">
          Your details have been sent to IPT One. Our team will review your request and contact you shortly.
        </p>
        <a
          href="/"
          className="mt-8 inline-flex min-h-12 items-center justify-center rounded-lg bg-brand-blue px-6 py-3 font-semibold text-white transition-colors hover:bg-blue-800 focus:outline-none focus:ring-2 focus:ring-brand-blue focus:ring-offset-2"
        >
          Return to the IPT One website
        </a>
        <p className="mt-6 text-sm text-gray-500">
          Need help sooner? Call <a className="font-semibold text-brand-blue underline" href="tel:+27120048444">012 004 8444</a>.
        </p>
      </section>
    </main>
  );
};

export default PBXSignupConfirmationPage;
