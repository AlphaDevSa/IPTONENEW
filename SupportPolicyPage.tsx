import React from 'react';
import Hero from './components/Hero';
import { Button } from './components/Button';
import { Clock, Headset, Shield } from './components/icons';
import { serviceFaqData } from './faqData';

const supportPolicyFaqs = serviceFaqData['/support-policy'].questions;

const SupportPolicyPage: React.FC = () => (
  <>
    <Hero
      title={
        <>
          Support <br />
          <span className="text-transparent bg-clip-text bg-gradient-to-r from-brand-green to-teal-400">Policy</span>
        </>
      }
      subtitle="IPT One's standard initial support response target is within 24 hours. A documented SLA may reduce IPT One's target to within 12 hours; third-party providers remain at 24 hours."
      badge={
        <>
          <Headset className="w-4 h-4" />
          <span>Support response times</span>
        </>
      }
      visual={
        <div className="relative w-full max-w-md">
          <div className="absolute inset-0 bg-brand-green/20 rounded-full blur-[80px] -z-10" />
          <div className="relative rounded-2xl border border-gray-700 bg-gray-900/90 p-8 text-white shadow-2xl">
            <div className="mb-6 flex items-center gap-4">
              <div className="flex h-14 w-14 items-center justify-center rounded-xl border border-brand-green/40 bg-brand-green/10 text-brand-green">
                <Clock className="h-7 w-7" />
              </div>
              <div>
                <p className="text-sm text-gray-400">Standard support response</p>
                <p className="text-3xl font-bold">Within 24 hours</p>
              </div>
            </div>
            <div className="rounded-xl border border-gray-700 bg-gray-800 p-4">
              <p className="font-semibold">A documented SLA may provide</p>
              <p className="mt-1 text-2xl font-bold text-brand-green">Within 12 hours</p>
            </div>
          </div>
        </div>
      }
    >
      <Button as="a" href="mailto:support@iptone.co.za" size="lg" className="font-bold shadow-lg shadow-brand-green/20">
        Contact Support
      </Button>
    </Hero>

    <main className="min-h-screen bg-gray-50">
      <div className="mx-auto max-w-6xl space-y-10 px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
        <section aria-labelledby="support-response-targets">
          <div className="max-w-3xl">
            <h2 id="support-response-targets" className="text-3xl font-bold text-gray-900">Support response targets</h2>
            <p className="mt-3 text-lg leading-8 text-gray-600">
              These timeframes describe the expected initial response to a support request. They are response targets, not a promise that every issue will be resolved within the same period.
            </p>
          </div>

          <div className="mt-8 grid gap-6 md:grid-cols-3">
            <article className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
              <Clock className="h-8 w-8 text-brand-blue" aria-hidden="true" />
              <h2 className="mt-4 text-xl font-bold text-gray-900">Standard support</h2>
              <p className="mt-2 text-gray-600">
                Our standard support response target is within 24 hours after we receive your support request.
              </p>
            </article>

            <article className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
              <Shield className="h-8 w-8 text-brand-green" aria-hidden="true" />
              <h2 className="mt-4 text-xl font-bold text-gray-900">Support under an SLA</h2>
              <p className="mt-2 text-gray-600">
                Where a Service Level Agreement is in place, the response target may be reduced to within 12 hours, as set out in that agreement.
              </p>
            </article>

            <article className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
              <Headset className="h-8 w-8 text-brand-blue" aria-hidden="true" />
              <h2 className="mt-4 text-xl font-bold text-gray-900">Third-party services</h2>
              <p className="mt-2 text-gray-600">
                Services that rely on an external provider remain subject to the standard 24-hour response target for that provider. An IPT One SLA does not change the provider’s response timeframe.
              </p>
            </article>
          </div>
        </section>

        <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm sm:p-8" aria-labelledby="response-vs-resolution">
          <h2 id="response-vs-resolution" className="text-2xl font-bold text-gray-900">Response and resolution are different</h2>
          <p className="mt-3 leading-7 text-gray-600">
            A response means we acknowledge the request, begin reviewing it, or provide an update. Resolution may take longer where investigation, customer information, network work, or action by a third-party provider is needed. We will provide updates as the request progresses.
          </p>
        </section>

        <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm sm:p-8" aria-labelledby="support-policy-faqs">
          <h2 id="support-policy-faqs" className="text-2xl font-bold text-gray-900">Support Policy questions and answers</h2>
          <div className="mt-6 space-y-6">
            {supportPolicyFaqs.map(({ q, a }) => (
              <article key={q} className="border-b border-gray-100 pb-5 last:border-0 last:pb-0">
                <h3 className="text-lg font-semibold text-gray-900">{q}</h3>
                <p className="mt-2 leading-7 text-gray-600">{a}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="rounded-2xl bg-slate-900 p-6 text-white shadow-sm sm:p-8" aria-labelledby="contact-support">
          <h2 id="contact-support" className="text-2xl font-bold">Contact IPT One Support</h2>
          <p className="mt-2 text-gray-300">For support requests, contact us by email or phone.</p>
          <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
            <a className="font-semibold text-brand-green hover:underline" href="mailto:support@iptone.co.za">support@iptone.co.za</a>
            <a className="font-semibold text-brand-green hover:underline" href="tel:+27836000152">Tel: 0836000152</a>
          </div>
        </section>
      </div>
    </main>
  </>
);

export default SupportPolicyPage;
