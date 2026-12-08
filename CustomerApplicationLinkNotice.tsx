import React, { useEffect, useState } from 'react';
import { CUSTOMER_APPLICATION_LINK_EVENT } from './orderEmailSubmission';

type ApplicationInvite = {
  reference: string;
  path: string;
};

const CustomerApplicationLinkNotice: React.FC = () => {
  const [invite, setInvite] = useState<ApplicationInvite | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const receiveInvite = (event: Event) => {
      const detail = (event as CustomEvent<ApplicationInvite>).detail;
      if (!detail?.reference || !detail.path?.startsWith('/customer-application#token=')) return;
      setInvite(detail);
      setCopied(false);
    };
    window.addEventListener(CUSTOMER_APPLICATION_LINK_EVENT, receiveInvite);
    return () => window.removeEventListener(CUSTOMER_APPLICATION_LINK_EVENT, receiveInvite);
  }, []);

  const copyReference = async () => {
    if (!invite) return;
    try {
      await navigator.clipboard.writeText(invite.reference);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  if (!invite) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-slate-950/60 p-4">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="customer-application-invite-title"
        className="my-auto w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl sm:p-8"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">Order received</p>
            <h2 id="customer-application-invite-title" className="mt-2 text-2xl font-black text-slate-950">
              Complete your final application
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close application link"
            className="rounded-lg px-3 py-1 text-2xl leading-none text-slate-500 hover:bg-slate-100"
            onClick={() => setInvite(null)}
          >
            ×
          </button>
        </div>
        <p className="mt-4 text-sm leading-6 text-slate-600">
          Use this private link and your order reference to provide your details and documents.
          You can reopen the link before submitting. It expires after three business days, and the application is locked after successful submission.
        </p>
        <div className="mt-5 rounded-xl border border-blue-100 bg-blue-50 p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-blue-800">Order reference</p>
          <p className="mt-1 break-all text-xl font-black tracking-wide text-slate-950">{invite.reference}</p>
        </div>
        <div className="mt-5 flex flex-col gap-3 sm:flex-row">
          <a
            href={invite.path}
            className="inline-flex min-h-12 flex-1 items-center justify-center rounded-xl bg-blue-700 px-5 py-3 text-center text-sm font-bold text-white hover:bg-blue-800"
          >
            Open application form
          </a>
          <button
            type="button"
            onClick={() => void copyReference()}
            className="min-h-12 rounded-xl border border-slate-300 px-5 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50"
          >
            {copied ? 'Reference copied' : 'Copy reference'}
          </button>
        </div>
        <p className="mt-4 text-xs leading-5 text-slate-500">
          The link is also sent in the customer confirmation email when email delivery is configured.
        </p>
      </section>
    </div>
  );
};

export default CustomerApplicationLinkNotice;
