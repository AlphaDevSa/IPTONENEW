import React, { useCallback, useEffect, useState } from 'react';
import { referralApi } from './referralApi';
import CustomerApplicationPage from './CustomerApplicationPage';

type ApplicationDocumentKey = 'proofOfAddress' | 'idDocument' | 'companyRegistration';
type ApplicationDocument = { label: string; size: number };
type CustomerApplicationRow = {
  id: string;
  reference: string;
  formKey: string;
  orderName: string | null;
  customerEmail: string | null;
  createdAt: string;
  expiresAt: string;
  submittedAt: string | null;
  customerReceiptStatus: 'sent' | 'failed' | null;
  customerReceiptAttemptedAt: string | null;
  documentCount: number;
  latestDeliveryStatus: 'sent' | 'failed' | null;
  latestDeliveryAt: string | null;
};
type CustomerApplicationEmailTemplate = {
  subject: string;
  htmlBody: string;
  updatedAt: string | null;
};
type DeliveryAttempt = {
  id: string;
  source: 'customer' | 'admin';
  delivery_status: 'sent' | 'failed';
  attempted_at: string;
};
type ReceiptAttempt = {
  id: string;
  source: 'submission' | 'admin_resend';
  delivery_status: 'sent' | 'failed';
  attempted_at: string;
};

type PayFastTransaction = {
  paymentId: string;
  status: string;
  amountCents: number;
  receivedAt: string;
};

type PayFastCancellationRecord = {
  id: string;
  status: 'pending' | 'cancelled' | 'failed';
  requestedAt: string;
  completedAt: string | null;
  message: string | null;
};

type PayFastPaymentRecord = {
  id: string;
  reference: string;
  mode: 'sandbox' | 'live';
  paymentFrequency: 'monthly' | 'mixed' | 'none';
  amountDueNowCents: number;
  monthlyRecurringCents: number;
  amountDueNow: string;
  monthlyRecurring: string;
  status: 'pending' | 'complete' | 'failed' | 'cancelled';
  subscriptionActive: boolean;
  cancellationStatus: 'pending' | 'cancelled' | 'failed' | null;
  cancellationHistory: PayFastCancellationRecord[];
  lastPaymentAt: string | null;
  createdAt: string;
  transactions: PayFastTransaction[];
};
type CustomerApplicationDetail = Omit<
  CustomerApplicationRow,
  'documentCount' | 'latestDeliveryStatus' | 'latestDeliveryAt'
> & {
  customerReceiptStatus: CustomerApplicationRow['customerReceiptStatus'];
  customerReceiptAttemptedAt: CustomerApplicationRow['customerReceiptAttemptedAt'];
  details: {
    applicantType: 'individual' | 'company';
    fullName: string;
    email: string;
    phone: string;
    addressLine1: string;
    addressLine2: string;
    suburb: string;
    city: string;
    province: string;
    postalCode: string;
    country: string;
    idDocumentType: 'id' | 'passport';
    idNumber: string;
    companyName: string;
    companyRegistrationNumber: string;
    termsAccepted?: boolean;
    termsAcceptedAt?: string;
    termsUrl?: string;
  } | null;
  documents: Partial<Record<ApplicationDocumentKey, ApplicationDocument>>;
  deliveryAttempts: DeliveryAttempt[];
  receiptAttempts: ReceiptAttempt[];
  paymentTotals: {
    amountDueNow: string | null;
    monthlyRecurring: string | null;
  };
};

const panelClass = 'rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6';
const buttonClass = 'rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50';
const sampleOrderSummary = `<div style="padding:16px;border:1px solid #dbeafe;border-radius:10px;background:#f8fbff;font-family:Arial,sans-serif"><h3>Selected order items</h3><p>Plan / package: Hosted PBX Business</p><p>Numbers to port: 010 555 0123</p></div>`;
const customerApplicationEmailSamples: Record<string, string> = {
  customer_name: 'Alex Example',
  order_reference: 'IPT-2026-000123',
  order_name: 'Hosted PBX order',
  order_summary_html: sampleOrderSummary,
  amount_due_now: 'R1,248.00',
  monthly_recurring: 'R899.00',
  payfast_payment_option_html: '<div style="padding:14px;border:1px solid #bfdbfe;border-radius:8px;background:#eff6ff">PayFast checkout preview (test only; no payment will be taken)</div>',
};
const previewCustomerApplicationEmail = (template: string) => template.replace(
  /\{\{\s*([a-z_]+)\s*\}\}/gi,
  (_match, rawKey: string) => customerApplicationEmailSamples[rawKey.toLowerCase()] || '',
);

const dateLabel = (value: string | null) => value
  ? new Date(value).toLocaleString('en-ZA', { dateStyle: 'medium', timeStyle: 'short' })
  : '—';

const hasPaymentTotal = (value: string | null | undefined) => typeof value === 'string' && value.trim().length > 0;

const statusFor = (application: Pick<CustomerApplicationRow, 'submittedAt' | 'expiresAt'>) => {
  if (application.submittedAt) return { label: 'Submitted', style: 'bg-emerald-50 text-emerald-800' };
  if (new Date(application.expiresAt).getTime() <= Date.now()) return { label: 'Expired', style: 'bg-slate-100 text-slate-700' };
  return { label: 'Awaiting customer', style: 'bg-amber-50 text-amber-800' };
};

const AdminCustomerApplications: React.FC = () => {
  const [applications, setApplications] = useState<CustomerApplicationRow[]>([]);
  const [selected, setSelected] = useState<CustomerApplicationDetail | null>(null);
  const [payfastPayments, setPayfastPayments] = useState<PayFastPaymentRecord[]>([]);
  const [payfastPaymentsLoading, setPayfastPaymentsLoading] = useState(false);
  const [payfastPaymentsError, setPayfastPaymentsError] = useState('');
  const [payfastActionId, setPayfastActionId] = useState<string | null>(null);
  const [payfastActionNotice, setPayfastActionNotice] = useState('');
  const [payfastActionError, setPayfastActionError] = useState('');
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [emailTemplateOpen, setEmailTemplateOpen] = useState(false);
  const [emailTemplate, setEmailTemplate] = useState<CustomerApplicationEmailTemplate | null>(null);
  const [emailTemplateLoading, setEmailTemplateLoading] = useState(false);
  const [emailTemplateSaving, setEmailTemplateSaving] = useState(false);
  const [emailTemplateTestTo, setEmailTemplateTestTo] = useState('');
  const [emailTemplateTesting, setEmailTemplateTesting] = useState(false);
  const [emailTemplateError, setEmailTemplateError] = useState('');
  const [emailTemplateNotice, setEmailTemplateNotice] = useState('');
  const [resending, setResending] = useState(false);
  const [resendingReceipt, setResendingReceipt] = useState(false);
  const [copyingId, setCopyingId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await referralApi<{ applications: CustomerApplicationRow[] }>('/api/admin/customer-applications');
      setApplications(result.applications);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load customer applications.');
    } finally {
      setLoading(false);
    }
  }, []);

  const openEmailTemplate = async () => {
    setEmailTemplateOpen((current) => !current);
    if (emailTemplate) return;
    setEmailTemplateLoading(true);
    setEmailTemplateError('');
    try {
      const result = await referralApi<{ template: CustomerApplicationEmailTemplate }>(
        '/api/admin/customer-application-email/template',
      );
      setEmailTemplate(result.template);
    } catch (templateError) {
      setEmailTemplateError(templateError instanceof Error ? templateError.message : 'Unable to load the customer email template.');
    } finally {
      setEmailTemplateLoading(false);
    }
  };

  const saveEmailTemplate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!emailTemplate) return;
    setEmailTemplateSaving(true);
    setEmailTemplateError('');
    setEmailTemplateNotice('');
    try {
      const result = await referralApi<{ template: CustomerApplicationEmailTemplate }>(
        '/api/admin/customer-application-email/template',
        {
          method: 'PUT',
          body: JSON.stringify({ subject: emailTemplate.subject, htmlBody: emailTemplate.htmlBody }),
        },
      );
      setEmailTemplate(result.template);
      setEmailTemplateNotice('Customer completion email template saved.');
    } catch (templateError) {
      setEmailTemplateError(templateError instanceof Error ? templateError.message : 'Unable to save the customer email template.');
    } finally {
      setEmailTemplateSaving(false);
    }
  };

  const sendCustomerEmailTest = async () => {
    setEmailTemplateTesting(true);
    setEmailTemplateError('');
    setEmailTemplateNotice('');
    try {
      const result = await referralApi<{ sent: true; to: string }>(
        '/api/admin/customer-application-email/test',
        {
          method: 'POST',
          body: JSON.stringify({ to: emailTemplateTestTo }),
        },
      );
      setEmailTemplateNotice(`Test customer email sent to ${result.to}. It used the saved template and sample order details.`);
    } catch (testError) {
      setEmailTemplateError(testError instanceof Error ? testError.message : 'Unable to send the test customer email.');
    } finally {
      setEmailTemplateTesting(false);
    }
  };

  useEffect(() => {
    void load();
  }, [load]);

  const openDetail = async (application: CustomerApplicationRow) => {
    setDetailLoading(true);
    setError('');
    setPayfastPayments([]);
    setPayfastPaymentsError('');
    setPayfastActionNotice('');
    setPayfastActionError('');
    setPayfastPaymentsLoading(true);
    try {
      const result = await referralApi<{ application: CustomerApplicationDetail }>(
        `/api/admin/customer-applications/${application.id}`,
      );
      setSelected(result.application);
      try {
        const payments = await referralApi<{ payments: PayFastPaymentRecord[] }>(
          `/api/admin/payfast-payments/${encodeURIComponent(application.reference)}`,
        );
        setPayfastPayments(payments.payments);
      } catch (paymentsError) {
        setPayfastPaymentsError(paymentsError instanceof Error ? paymentsError.message : 'Unable to load PayFast payment records.');
      }
    } catch (detailError) {
      setError(detailError instanceof Error ? detailError.message : 'Unable to load application details.');
    } finally {
      setDetailLoading(false);
      setPayfastPaymentsLoading(false);
    }
  };

  const cancelPayFastSubscription = async (payment: PayFastPaymentRecord) => {
    if (!selected) return;
    const confirmed = window.confirm(
      `Cancel automatic monthly PayFast charges for ${payment.reference}? This stops future recurring payments and does not refund past payments. PayFast will notify the customer.`,
    );
    if (!confirmed) return;

    setPayfastActionId(payment.id);
    setPayfastActionNotice('');
    setPayfastActionError('');
    try {
      const result = await referralApi<{
        status: 'cancelled';
        alreadyCancelled: boolean;
        message: string;
        completedAt: string | null;
      }>(
        `/api/admin/payfast-payments/${encodeURIComponent(payment.reference)}/${encodeURIComponent(payment.id)}/cancel`,
        { method: 'POST' },
      );
      setPayfastActionNotice(result.message);
    } catch (cancelError) {
      setPayfastActionError(cancelError instanceof Error
        ? cancelError.message
        : 'PayFast cancellation could not be confirmed. Check the subscription status before retrying.');
    } finally {
      try {
        const refreshed = await referralApi<{ payments: PayFastPaymentRecord[] }>(
          `/api/admin/payfast-payments/${encodeURIComponent(payment.reference)}`,
        );
        setPayfastPayments(refreshed.payments);
        setPayfastPaymentsError('');
      } catch {
        setPayfastPaymentsError('The latest PayFast history could not be refreshed. Reload the application details to check the result.');
      }
      setPayfastActionId(null);
    }
  };

  const deleteApplication = async () => {
    if (!selected) return;
    const confirmed = window.confirm(
      `Permanently delete application ${selected.reference} and all of its uploaded documents? This cannot be undone.`,
    );
    if (!confirmed) return;
    setDeleting(true);
    setError('');
    try {
      await referralApi(`/api/admin/customer-applications/${selected.id}`, { method: 'DELETE' });
      setSelected(null);
      await load();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Unable to delete the application.');
    } finally {
      setDeleting(false);
    }
  };

  const sendReminderEmail = async () => {
    if (!selected) return;
    const confirmed = window.confirm(
      `Send a reminder to ${selected.customerEmail}? This creates a fresh link that expires after three business days and invalidates the current link.`,
    );
    if (!confirmed) return;
    setResending(true);
    setError('');
    setNotice('');
    try {
      const result = await referralApi<{ sent: true; reference: string; expiresAt: string }>(
        `/api/admin/customer-applications/${selected.id}/remind`,
        { method: 'POST' },
      );
      setSelected((current) => current ? { ...current, expiresAt: result.expiresAt } : current);
      setNotice(`A reminder email was sent to ${selected.customerEmail}. The new link expires ${dateLabel(result.expiresAt)}; the previous link is no longer valid.`);
      await load();
    } catch (resendError) {
      setError(resendError instanceof Error ? resendError.message : 'Unable to send the reminder email.');
    } finally {
      setResending(false);
    }
  };

  const resendCustomerReceipt = async () => {
    if (!selected || !selected.submittedAt || selected.customerReceiptStatus === 'sent') return;
    const confirmed = window.confirm(
      `Resend the completed-application receipt to ${selected.details?.email || selected.customerEmail || 'the customer'}? This will not change the saved application or uploaded documents.`,
    );
    if (!confirmed) return;
    setResendingReceipt(true);
    setError('');
    setNotice('');
    try {
      const result = await referralApi<{
        sent: true;
        customerReceiptStatus: 'sent';
        customerReceiptAttemptedAt: string;
      }>(
        `/api/admin/customer-applications/${selected.id}/receipt/resend`,
        { method: 'POST' },
      );
      setSelected((current) => current ? {
        ...current,
        customerReceiptStatus: result.customerReceiptStatus,
        customerReceiptAttemptedAt: result.customerReceiptAttemptedAt,
      } : current);
      setNotice(`The completed-application receipt was sent to ${selected.details?.email || selected.customerEmail}.`);
      try {
        const refreshed = await referralApi<{ application: CustomerApplicationDetail }>(
          `/api/admin/customer-applications/${selected.id}`,
        );
        setSelected(refreshed.application);
      } catch {
        // Keep the successful send result visible if refreshing attempt history fails.
      }
      await load();
    } catch (resendError) {
      const message = resendError instanceof Error ? resendError.message : 'Unable to resend the completed-application receipt.';
      try {
        const result = await referralApi<{ application: CustomerApplicationDetail }>(
          `/api/admin/customer-applications/${selected.id}`,
        );
        setSelected(result.application);
        await load();
      } catch {
        // Keep the original send error visible when refreshing the latest status also fails.
      }
      setError(message);
    } finally {
      setResendingReceipt(false);
    }
  };

  const copyApplicationLink = async (application: CustomerApplicationRow | CustomerApplicationDetail) => {
    if (statusFor(application).label !== 'Awaiting customer') return;
    const confirmed = window.confirm(
      `Create and copy a fresh activation link for ${application.reference}? The current link will stop working immediately, and the new link will expire after three business days.`,
    );
    if (!confirmed) return;

    setCopyingId(application.id);
    setError('');
    setNotice('');
    try {
      const result = await referralApi<{ reference: string; url: string; expiresAt: string }>(
        `/api/admin/customer-applications/${application.id}/link`,
        { method: 'POST' },
      );
      setApplications((current) => current.map((item) =>
        item.id === application.id ? { ...item, expiresAt: result.expiresAt } : item,
      ));
      setSelected((current) =>
        current?.id === application.id ? { ...current, expiresAt: result.expiresAt } : current,
      );

      try {
        await navigator.clipboard.writeText(result.url);
        setNotice(`Activation link copied for ${result.reference}. It expires ${dateLabel(result.expiresAt)}. The previous link is no longer valid.`);
      } catch {
        const copiedFromPrompt = window.prompt('Copy this private customer activation link:', result.url);
        setNotice(copiedFromPrompt === null
          ? `A new activation link was created for ${result.reference}, but not copied. The previous link is no longer valid.`
          : `The activation link for ${result.reference} is ready to send. It expires ${dateLabel(result.expiresAt)}. The previous link is no longer valid.`);
      }
    } catch (copyError) {
      setError(copyError instanceof Error ? copyError.message : 'Unable to create the customer activation link.');
    } finally {
      setCopyingId(null);
    }
  };

  const submittedCount = applications.filter((application) => application.submittedAt).length;
  const waitingCount = applications.filter((application) => !application.submittedAt && new Date(application.expiresAt).getTime() > Date.now()).length;
  const selectedPaymentTotals = selected?.paymentTotals;
  const missingPaymentTotals = [
    !hasPaymentTotal(selectedPaymentTotals?.amountDueNow) ? 'due-now' : null,
    !hasPaymentTotal(selectedPaymentTotals?.monthlyRecurring) ? 'monthly recurring' : null,
  ].filter((total): total is string => total !== null);

  return (
    <section className="mt-8 space-y-6">
      <header className={`${panelClass} flex flex-wrap items-center justify-between gap-4 border-l-4 border-l-lime-500`}>
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-800">IPT One · Customer records</p>
          <h2 className="mt-2 text-2xl font-black text-slate-950">Customer Applications</h2>
          <p className="mt-1 text-sm text-slate-600">Review final applications, send reminders for pending forms, download documents, and delete records.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={buttonClass} disabled={emailTemplateLoading} onClick={() => void openEmailTemplate()}>
            {emailTemplateOpen ? 'Hide email template' : 'Edit completion email'}
          </button>
          <button type="button" className={buttonClass} onClick={() => setPreviewOpen(true)}>
            Preview application form
          </button>
          <button type="button" className={buttonClass} onClick={() => void load()} disabled={loading}>
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </header>

      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</p>}

      {emailTemplateOpen && (
        <div className={`${panelClass} grid gap-5 xl:grid-cols-2`}>
          <div>
            <h3 className="text-lg font-extrabold text-slate-950">Completed application customer email</h3>
            <p className="mt-1 text-sm text-slate-600">This email is sent after the customer submits the final service application. Keep the required order summary and payment placeholders in the message.</p>
            {emailTemplateError && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{emailTemplateError}</p>}
            {emailTemplateNotice && <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{emailTemplateNotice}</p>}
            {emailTemplateLoading || !emailTemplate ? (
              <p className="mt-5 text-sm text-slate-500">{emailTemplateLoading ? 'Loading email template…' : 'The email template could not be loaded.'}</p>
            ) : (
              <form onSubmit={saveEmailTemplate} className="mt-5 space-y-4">
                <label className="block text-sm font-semibold text-slate-700">Email subject
                  <input
                    className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                    required
                    maxLength={200}
                    value={emailTemplate.subject}
                    onChange={(event) => setEmailTemplate({ ...emailTemplate, subject: event.target.value })}
                  />
                </label>
                <label className="block text-sm font-semibold text-slate-700">HTML email body
                  <textarea
                    className="mt-2 min-h-[520px] w-full rounded-xl border border-slate-200 px-3 py-2.5 font-mono text-xs leading-5 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                    required
                    maxLength={30000}
                    spellCheck={false}
                    value={emailTemplate.htmlBody}
                    onChange={(event) => setEmailTemplate({ ...emailTemplate, htmlBody: event.target.value })}
                  />
                </label>
                <div className="rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-600">
                  <p className="font-bold text-slate-700">Required placeholders</p>
                  <p className="mt-1">{'{{order_reference}} · {{order_summary_html}} · {{amount_due_now}} · {{monthly_recurring}} · {{payfast_payment_option_html}}'}</p>
                  <p className="mt-1">Also available: {'{{customer_name}} · {{order_name}}'}</p>
                </div>
                <button type="submit" disabled={emailTemplateSaving} className="rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-50">
                  {emailTemplateSaving ? 'Saving…' : 'Save customer email template'}
                </button>
                <div className="rounded-xl border border-slate-200 p-4">
                  <h4 className="text-sm font-extrabold text-slate-900">Send a test email</h4>
                  <p className="mt-1 text-xs leading-5 text-slate-600">This sends the currently saved template with sample order details. Save any edits first; no application is created and no customer is emailed.</p>
                  <div className="mt-3 flex flex-wrap items-end gap-3">
                    <label className="min-w-0 flex-1 text-sm font-semibold text-slate-700">Test recipient
                      <input
                        type="email"
                        autoComplete="email"
                        required
                        maxLength={254}
                        value={emailTemplateTestTo}
                        onChange={(event) => setEmailTemplateTestTo(event.target.value)}
                        className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                        placeholder="you@example.com"
                      />
                    </label>
                    <button
                      type="button"
                      disabled={emailTemplateTesting || !emailTemplateTestTo.trim()}
                      onClick={() => void sendCustomerEmailTest()}
                      className="rounded-xl border border-blue-700 px-4 py-2.5 text-sm font-bold text-blue-800 hover:bg-blue-50 disabled:opacity-50"
                    >
                      {emailTemplateTesting ? 'Sending test…' : 'Send test email'}
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>
          <div className="min-w-0">
            <h4 className="font-bold text-slate-900">Email preview</h4>
            <p className="mt-1 text-xs text-slate-500">Preview uses sample customer and order details; live emails use the saved order values.</p>
            <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
              <span className="font-bold">Subject:</span> {previewCustomerApplicationEmail(emailTemplate?.subject || '')}
            </p>
            <iframe
              title="Customer application completion email preview"
              sandbox=""
              srcDoc={previewCustomerApplicationEmail(emailTemplate?.htmlBody || '')}
              className="mt-3 h-[760px] w-full rounded-xl border border-slate-200 bg-white"
            />
          </div>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <div className={panelClass}><p className="text-xs font-bold uppercase tracking-wide text-slate-500">All links</p><p className="mt-2 text-3xl font-black">{applications.length}</p></div>
        <div className={panelClass}><p className="text-xs font-bold uppercase tracking-wide text-slate-500">Submitted</p><p className="mt-2 text-3xl font-black text-emerald-700">{submittedCount}</p></div>
        <div className={panelClass}><p className="text-xs font-bold uppercase tracking-wide text-slate-500">Awaiting customer</p><p className="mt-2 text-3xl font-black text-amber-700">{waitingCount}</p></div>
      </div>

      <div className={panelClass}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-extrabold">Application links and submissions</h3>
            <p className="mt-1 text-sm text-slate-600">Uploaded documents are stored privately and are available only to administrators.</p>
          </div>
        </div>
        {loading ? (
          <p className="py-10 text-center text-sm text-slate-500">Loading customer applications…</p>
        ) : applications.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500">No customer application links have been created yet.</p>
        ) : (
          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-3">Order reference</th>
                  <th className="px-3 py-3">Order</th>
                  <th className="px-3 py-3">Customer</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3">Latest link email</th>
                  <th className="px-3 py-3">Customer receipt</th>
                  <th className="px-3 py-3">Documents</th>
                  <th className="px-3 py-3">Created</th>
                  <th className="px-3 py-3"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {applications.map((application) => {
                  const status = statusFor(application);
                  return (
                    <tr key={application.id} className="border-b border-slate-100 last:border-0">
                      <td className="px-3 py-4 font-bold text-slate-900">{application.reference}</td>
                      <td className="px-3 py-4">{application.orderName || application.formKey}</td>
                      <td className="px-3 py-4">{application.customerEmail || '—'}</td>
                      <td className="px-3 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${status.style}`}>{status.label}</span></td>
                      <td className="px-3 py-4">
                        {application.latestDeliveryStatus ? (
                          <span>
                            <span className={`font-bold ${application.latestDeliveryStatus === 'sent' ? 'text-emerald-700' : 'text-red-700'}`}>
                              {application.latestDeliveryStatus === 'sent' ? 'Sent' : 'Failed'}
                            </span>
                            <span className="mt-1 block text-xs text-slate-500">{dateLabel(application.latestDeliveryAt)}</span>
                          </span>
                        ) : <span className="text-slate-500">No attempts</span>}
                      </td>
                      <td className="px-3 py-4">
                        {application.customerReceiptStatus ? (
                          <span>
                            <span className={`font-bold ${application.customerReceiptStatus === 'sent' ? 'text-emerald-700' : 'text-red-700'}`}>
                              {application.customerReceiptStatus === 'sent' ? 'Sent' : 'Failed'}
                            </span>
                            <span className="mt-1 block text-xs text-slate-500">{dateLabel(application.customerReceiptAttemptedAt)}</span>
                          </span>
                        ) : <span className="text-slate-500">Not recorded</span>}
                      </td>
                      <td className="px-3 py-4">{application.documentCount}</td>
                      <td className="px-3 py-4">{dateLabel(application.createdAt)}</td>
                      <td className="px-3 py-4 text-right">
                        <div className="flex flex-wrap justify-end gap-2">
                          {status.label === 'Awaiting customer' && (
                            <button
                              type="button"
                              className="rounded-xl bg-blue-700 px-3 py-2 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-50"
                              onClick={() => void copyApplicationLink(application)}
                              disabled={copyingId === application.id || detailLoading}
                            >
                              {copyingId === application.id ? 'Creating…' : 'Copy link'}
                            </button>
                          )}
                          <button type="button" className={buttonClass} onClick={() => void openDetail(application)} disabled={detailLoading || copyingId === application.id}>
                            {detailLoading ? 'Loading…' : 'View'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selected && (
        <div role="dialog" aria-modal="true" aria-labelledby="application-detail-title" className="fixed inset-0 z-[80] flex items-center justify-center overflow-y-auto bg-slate-950/60 p-4">
          <section className="my-auto max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-blue-700">Order {selected.reference}</p>
                <h3 id="application-detail-title" className="mt-1 text-2xl font-black">Customer application</h3>
              </div>
              <button type="button" aria-label="Close application details" className={buttonClass} onClick={() => setSelected(null)}>Close</button>
            </div>

            <section className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4" aria-labelledby="application-payment-totals-title">
              <h4 id="application-payment-totals-title" className="text-base font-extrabold text-slate-950">Order payment totals</h4>
              {missingPaymentTotals.length > 0 && (
                <p role="alert" className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm font-semibold text-amber-950">
                  Missing {missingPaymentTotals.join(' and ')} total{missingPaymentTotals.length > 1 ? 's' : ''}. Confirm the amount{missingPaymentTotals.length > 1 ? 's' : ''} before sending the customer receipt.
                </p>
              )}
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Due now</p>
                  <p className={`mt-1 text-sm font-semibold ${hasPaymentTotal(selectedPaymentTotals?.amountDueNow) ? 'text-slate-900' : 'text-amber-900'}`}>
                    {hasPaymentTotal(selectedPaymentTotals?.amountDueNow)
                      ? selectedPaymentTotals?.amountDueNow
                      : 'Missing — confirm before sending receipt'}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Monthly recurring</p>
                  <p className={`mt-1 text-sm font-semibold ${hasPaymentTotal(selectedPaymentTotals?.monthlyRecurring) ? 'text-slate-900' : 'text-amber-900'}`}>
                    {hasPaymentTotal(selectedPaymentTotals?.monthlyRecurring)
                      ? selectedPaymentTotals?.monthlyRecurring
                      : 'Missing — confirm before sending receipt'}
                  </p>
                </div>
              </div>
            </section>

            <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4" aria-labelledby="payfast-payments-title">
              <h4 id="payfast-payments-title" className="text-base font-extrabold text-slate-950">PayFast payments</h4>
              {payfastActionNotice && <p role="status" className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">{payfastActionNotice}</p>}
              {payfastActionError && <p role="alert" className="mt-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-800">{payfastActionError}</p>}
              {payfastPaymentsLoading ? (
                <p className="mt-2 text-sm text-slate-600">Loading payment records…</p>
              ) : payfastPaymentsError ? (
                <p role="alert" className="mt-2 text-sm text-red-700">{payfastPaymentsError}</p>
              ) : payfastPayments.length === 0 ? (
                <p className="mt-2 text-sm text-slate-600">No PayFast checkout attempts have been recorded for this order.</p>
              ) : (
                <ol className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {payfastPayments.map((payment) => (
                    <li key={payment.id} className="px-3 py-3 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-slate-900">
                          {payment.status.charAt(0).toUpperCase() + payment.status.slice(1)}
                          <span className="ml-2 text-xs font-semibold uppercase text-slate-500">{payment.mode}</span>
                        </span>
                        <time className="text-xs text-slate-500">{dateLabel(payment.createdAt)}</time>
                      </div>
                      <p className="mt-2 text-slate-700">Due now: <strong>{payment.amountDueNow}</strong></p>
                      <p className="mt-1 text-slate-700">Monthly recurring: <strong>{payment.monthlyRecurring}</strong></p>
                      {payment.subscriptionActive && <p className="mt-1 text-xs font-semibold text-blue-800">PayFast recurring token is on file; status is checked with PayFast before cancellation.</p>}
                      {payment.lastPaymentAt && <p className="mt-1 text-xs text-slate-500">Last confirmed payment: {dateLabel(payment.lastPaymentAt)}</p>}
                      {payment.cancellationHistory.length > 0 && (
                        <ol aria-label="PayFast cancellation history" className="mt-3 space-y-2">
                          {payment.cancellationHistory.map((cancellation) => (
                            <li
                              key={cancellation.id}
                              className={`rounded-lg border p-3 text-xs ${cancellation.status === 'cancelled' ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : cancellation.status === 'failed' ? 'border-amber-200 bg-amber-50 text-amber-950' : 'border-blue-200 bg-blue-50 text-blue-950'}`}
                            >
                              <p className="font-bold">
                                {cancellation.status === 'cancelled'
                                  ? 'Recurring billing cancelled'
                                  : cancellation.status === 'failed'
                                    ? 'Cancellation not confirmed'
                                    : 'Cancellation request processing'}
                              </p>
                              <p className="mt-1">Requested: {dateLabel(cancellation.requestedAt)}</p>
                              {cancellation.completedAt && <p className="mt-1">Result recorded: {dateLabel(cancellation.completedAt)}</p>}
                              {cancellation.message && <p className="mt-1 leading-5">{cancellation.message}</p>}
                            </li>
                          ))}
                        </ol>
                      )}
                      {payment.subscriptionActive && payment.cancellationStatus !== 'pending' && (
                        <button
                          type="button"
                          className="mt-3 rounded-lg border border-red-300 px-3 py-2 text-xs font-bold text-red-800 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                          onClick={() => void cancelPayFastSubscription(payment)}
                          disabled={payfastActionId === payment.id}
                        >
                          {payfastActionId === payment.id
                            ? 'Contacting PayFast…'
                            : payment.cancellationStatus === 'failed'
                              ? 'Retry cancellation'
                              : 'Cancel recurring payments'}
                        </button>
                      )}
                      {payment.transactions.length > 0 && (
                        <ul className="mt-2 space-y-1 border-l-2 border-slate-200 pl-3 text-xs text-slate-600">
                          {payment.transactions.map((transaction) => (
                            <li key={transaction.paymentId}>
                              {transaction.status} · R{(transaction.amountCents / 100).toFixed(2)} · {dateLabel(transaction.receivedAt)}
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </section>

            {!selected.details ? (
              <div className="mt-6 rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-600">
                The customer has not submitted the application. The private link expires {dateLabel(selected.expiresAt)}.
              </div>
            ) : (
              <>
                <section className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4" aria-labelledby="customer-receipt-status-title">
                  <h4 id="customer-receipt-status-title" className="text-base font-extrabold text-slate-950">Completed-application receipt</h4>
                  {selected.customerReceiptStatus ? (
                    <p className={`mt-2 text-sm font-bold ${selected.customerReceiptStatus === 'sent' ? 'text-emerald-700' : 'text-red-700'}`}>
                      {selected.customerReceiptStatus === 'sent' ? 'Sent' : 'Failed'}
                      <span className="ml-2 font-normal text-slate-600">{dateLabel(selected.customerReceiptAttemptedAt)}</span>
                    </p>
                  ) : (
                    <p className="mt-2 text-sm text-slate-600">No receipt delivery result has been recorded.</p>
                  )}
                  {selected.submittedAt && selected.customerReceiptStatus !== 'sent' && (
                    <div className="mt-3">
                      <p className="mb-2 text-sm text-slate-600">
                        {selected.customerReceiptStatus === 'failed'
                          ? 'The last receipt attempt failed. You can retry without changing the application or its documents.'
                          : 'No receipt attempt is recorded. Send the completed-application receipt to the customer.'}
                      </p>
                      <button
                        type="button"
                        onClick={() => void resendCustomerReceipt()}
                        disabled={resendingReceipt || resending || deleting || copyingId === selected.id}
                        className="rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-50"
                      >
                        {resendingReceipt
                          ? 'Resending receipt…'
                          : selected.customerReceiptStatus === 'failed'
                            ? 'Retry receipt email'
                            : 'Send receipt email'}
                      </button>
                    </div>
                  )}
                </section>
                <div className="mt-6 grid gap-4 sm:grid-cols-2">
                  {[
                    ['Applicant type', selected.details.applicantType === 'company' ? 'Company' : 'Individual'],
                    ['Full name', selected.details.fullName],
                    ['Email', selected.details.email],
                    ['Phone', selected.details.phone],
                    ['ID / passport type', selected.details.idDocumentType === 'passport' ? 'Passport' : 'South African ID'],
                    ['ID / passport number', selected.details.idNumber],
                    ['Company name', selected.details.companyName || '—'],
                    ['Company registration number', selected.details.companyRegistrationNumber || '—'],
                    ['Street address', selected.details.addressLine1],
                    ['Unit / building', selected.details.addressLine2 || '—'],
                    ['Suburb', selected.details.suburb],
                    ['Town / city', selected.details.city],
                    ['Province', selected.details.province],
                    ['Postal code', selected.details.postalCode],
                    ['Country', selected.details.country],
                    ['Terms and Conditions accepted', selected.details.termsAccepted ? 'Yes' : 'No record'],
                    ['Acceptance time', selected.details.termsAcceptedAt ? dateLabel(selected.details.termsAcceptedAt) : '—'],
                    ['Submitted', dateLabel(selected.submittedAt)],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-xl border border-slate-200 p-3">
                      <p className="text-xs font-bold uppercase tracking-wide text-slate-500">{label}</p>
                      <p className="mt-1 break-words text-sm font-semibold text-slate-900">{value}</p>
                    </div>
                  ))}
                </div>
                {selected.details.termsUrl && (
                  <p className="mt-3 text-sm text-slate-600">
                    Accepted terms: <a className="font-semibold text-blue-700 underline" href={selected.details.termsUrl} target="_blank" rel="noreferrer">open Terms and Conditions</a>
                  </p>
                )}
                <div className="mt-6">
                  <h4 className="text-base font-extrabold">Uploaded documents</h4>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    {(Object.entries(selected.documents) as [ApplicationDocumentKey, ApplicationDocument][]).map(([key, document]) => (
                      <a
                        key={key}
                        href={`/api/admin/customer-applications/${selected.id}/documents/${key}`}
                        className="flex min-h-14 items-center justify-between gap-3 rounded-xl border border-slate-200 px-4 py-3 text-sm font-bold text-blue-800 hover:bg-blue-50"
                      >
                        <span>{document.label}<span className="mt-1 block text-xs font-normal text-slate-500">{(document.size / 1024 / 1024).toFixed(2)} MB</span></span>
                        <span aria-hidden="true">Download ↓</span>
                      </a>
                    ))}
                    {Object.keys(selected.documents).length === 0 && <p className="text-sm text-slate-500">No documents were uploaded.</p>}
                  </div>
                </div>
              </>
            )}

            <div className="mt-6">
              <h4 className="text-base font-extrabold">Completed-application receipt history</h4>
              {(selected.receiptAttempts || []).length === 0 ? (
                <p className="mt-2 text-sm text-slate-500">No completed-application receipt attempts have been recorded.</p>
              ) : (
                <ol className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {(selected.receiptAttempts || []).map((attempt) => (
                    <li key={attempt.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                      <span className="text-slate-600">
                        {attempt.source === 'admin_resend' ? 'Administrator resend' : 'Initial application submission'}
                      </span>
                      <span className="flex items-center gap-3">
                        <span className={attempt.delivery_status === 'sent' ? 'font-bold text-emerald-700' : 'font-bold text-red-700'}>
                          {attempt.delivery_status === 'sent' ? 'Sent' : 'Failed'}
                        </span>
                        <time className="text-xs text-slate-500">{dateLabel(attempt.attempted_at)}</time>
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </div>

            <div className="mt-6">
              <h4 className="text-base font-extrabold">Application link email history</h4>
              {selected.deliveryAttempts.length === 0 ? (
                <p className="mt-2 text-sm text-slate-500">No application link emails have been recorded.</p>
              ) : (
                <ol className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {selected.deliveryAttempts.map((attempt) => (
                    <li key={attempt.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                      <span className="text-slate-600">
                          {attempt.source === 'admin' ? 'Administrator resend or reminder' : 'Customer link request'}
                      </span>
                      <span className="flex items-center gap-3">
                        <span className={attempt.delivery_status === 'sent' ? 'font-bold text-emerald-700' : 'font-bold text-red-700'}>
                          {attempt.delivery_status === 'sent' ? 'Sent' : 'Failed'}
                        </span>
                        <time className="text-xs text-slate-500">{dateLabel(attempt.attempted_at)}</time>
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </div>

            <div className="mt-7 flex flex-wrap justify-between gap-3 border-t border-slate-200 pt-5">
              <p className="self-center text-xs text-slate-500">Created {dateLabel(selected.createdAt)}</p>
              <div className="flex flex-wrap justify-end gap-2">
                {selected.customerEmail && statusFor(selected).label === 'Awaiting customer' && (
                  <button type="button" onClick={() => void sendReminderEmail()} disabled={resending || resendingReceipt || deleting || copyingId === selected.id} className={buttonClass}>
                    {resending ? 'Sending reminder…' : 'Send reminder email'}
                  </button>
                )}
                {statusFor(selected).label === 'Awaiting customer' && (
                  <button
                    type="button"
                    onClick={() => void copyApplicationLink(selected)}
                    disabled={copyingId === selected.id || deleting || resending || resendingReceipt}
                    className="rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-50"
                  >
                    {copyingId === selected.id ? 'Creating link…' : 'Copy activation link'}
                  </button>
                )}
                <button type="button" onClick={() => void deleteApplication()} disabled={deleting || resending || resendingReceipt || copyingId === selected.id} className="rounded-xl border border-red-200 px-4 py-2.5 text-sm font-bold text-red-700 hover:bg-red-50 disabled:opacity-50">
                  {deleting ? 'Deleting record and files…' : 'Delete application and files'}
                </button>
              </div>
            </div>
          </section>
        </div>
      )}

      {previewOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="customer-application-preview-title"
          className="fixed inset-0 z-[100] overflow-y-auto bg-slate-50"
          onKeyDown={(event) => {
            if (event.key === 'Escape') setPreviewOpen(false);
          }}
        >
          <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 shadow-sm sm:px-6">
            <div>
              <h2 id="customer-application-preview-title" className="text-base font-extrabold text-slate-900">Customer application form preview</h2>
              <p className="text-xs text-slate-600">Sample details only. No application can be submitted from this preview.</p>
            </div>
            <button
              type="button"
              autoFocus
              className={buttonClass}
              onClick={() => setPreviewOpen(false)}
            >
              Close preview
            </button>
          </div>
          <CustomerApplicationPage preview />
        </div>
      )}
    </section>
  );
};

export default AdminCustomerApplications;
