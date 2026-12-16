import React, { useMemo, useState } from 'react';
import { TelephoneInput } from './components/TelephoneInput';

const inputClass = 'mt-2 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-4 focus:ring-blue-100';
const uploadClass = 'mt-2 block w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-sm text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 file:py-2 file:font-bold file:text-blue-800';
const provinces = [
  'Eastern Cape',
  'Free State',
  'Gauteng',
  'KwaZulu-Natal',
  'Limpopo',
  'Mpumalanga',
  'Northern Cape',
  'North West',
  'Western Cape',
];

const tokenFromLocation = () => {
  if (typeof window === 'undefined') return '';
  return new URLSearchParams(window.location.hash.slice(1)).get('token') || '';
};

const CustomerApplicationPage: React.FC<{ preview?: boolean }> = ({ preview = false }) => {
  const PageContainer = preview ? 'div' : 'main';
  const locationToken = useMemo(tokenFromLocation, []);
  const token = preview ? 'admin-preview' : locationToken;
  const [reference, setReference] = useState(preview ? 'IPT-2026-000123' : '');
  const [verified, setVerified] = useState(preview);
  const [applicantType, setApplicantType] = useState<'individual' | 'company'>(preview ? 'company' : 'individual');
  const [verifying, setVerifying] = useState(false);
  const [replacementEmail, setReplacementEmail] = useState('');
  const [requestingReplacement, setRequestingReplacement] = useState(false);
  const [replacementRequested, setReplacementRequested] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [submittedReference, setSubmittedReference] = useState('');
  const [adminNotificationsSent, setAdminNotificationsSent] = useState(false);
  const [customerConfirmationSent, setCustomerConfirmationSent] = useState(false);

  const requestReplacement = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setRequestingReplacement(true);
    setError('');
    try {
      const response = await fetch('/api/customer-applications/replacement', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          reference: reference.trim().toUpperCase(),
          email: replacementEmail.trim(),
        }),
      });
      if (!response.ok) {
        setError('We could not process your request right now. Please try again later.');
        return;
      }
      setReplacementRequested(true);
    } catch {
      setError('We could not process your request right now. Please try again later.');
    } finally {
      setRequestingReplacement(false);
    }
  };

  const verifyReference = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setVerifying(true);
    setError('');
    try {
      const response = await fetch('/api/customer-applications/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ token, reference: reference.trim().toUpperCase() }),
      });
      const result = await response.json() as { valid?: boolean };
      if (!response.ok || !result.valid) {
        setError('The link or reference number is invalid, expired, or already used. Check your order confirmation or contact IPT One.');
        setVerified(false);
        return;
      }
      setVerified(true);
    } catch {
      setError('We could not verify the application link. Please try again.');
    } finally {
      setVerifying(false);
    }
  };

  const submitApplication = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (preview) return;
    const form = event.currentTarget;
    setSubmitting(true);
    setError('');
    try {
      const formData = new FormData(form);
      formData.set('token', token);
      formData.set('reference', reference.trim().toUpperCase());
      const response = await fetch('/api/customer-applications/submit', {
        method: 'POST',
        body: formData,
      });
      const result = await response.json() as {
        submitted?: boolean;
        reference?: string;
        adminNotificationsSent?: boolean;
        customerConfirmationSent?: boolean;
        error?: string;
      };
      if (!response.ok || !result.submitted) {
        setError(result.error || 'We could not save your application. Please check the form and try again.');
        return;
      }
      setSubmittedReference(result.reference || reference.trim().toUpperCase());
      setAdminNotificationsSent(result.adminNotificationsSent === true);
      setCustomerConfirmationSent(result.customerConfirmationSent === true);
      setSubmitted(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      setError('We could not save your application. Please check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PageContainer className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 sm:px-6 sm:py-12">
      <div className="mx-auto max-w-4xl">
        <header className="mb-6 rounded-2xl bg-[#0b1f3a] p-6 text-white sm:p-8">
          <a href="/" aria-label="IPT One home" className="inline-flex items-center gap-3">
            <img src="/images/Logo2.png" alt="IPT One Telecoms" className="h-12 w-auto rounded bg-white p-1" />
            <span className="text-sm font-semibold text-slate-200">Secure customer application</span>
          </a>
          <h1 className="mt-6 text-3xl font-black sm:text-4xl">Complete your service application</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-200">
            Your application is protected by a private link and matching order reference. You can reopen the link before submitting; it expires after three business days.
            Your details and uploaded documents are emailed to admin@iptone.co.za and info@iptone.co.za; a confirmation with your reference is emailed to you. A successful submission locks the application.
          </p>
        </header>

        {!token ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
            <h2 className="text-xl font-extrabold">Request a replacement application link</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Enter your order reference and the email address used for the order. If they match a pending application, we’ll email you a replacement link.
            </p>
            {replacementRequested ? (
              <p role="status" className="mt-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-900">
                If the details match a pending application, we’ll email a replacement link. If it does not arrive, contact IPT One.
              </p>
            ) : (
              <form onSubmit={requestReplacement} className="mt-5 max-w-md space-y-4">
                <label className="block text-sm font-semibold">
                  Order reference
                  <input
                    className={inputClass}
                    required
                    autoComplete="off"
                    maxLength={40}
                    value={reference}
                    onChange={(event) => {
                      setReference(event.target.value);
                      setReplacementRequested(false);
                    }}
                    placeholder="IPT-2026-000123"
                  />
                </label>
                <label className="block text-sm font-semibold">
                  Order email address
                  <input
                    className={inputClass}
                    type="email"
                    autoComplete="email"
                    maxLength={254}
                    required
                    value={replacementEmail}
                    onChange={(event) => {
                      setReplacementEmail(event.target.value);
                      setReplacementRequested(false);
                    }}
                  />
                </label>
                {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
                <button type="submit" disabled={requestingReplacement} className="min-h-12 rounded-xl bg-blue-700 px-5 py-3 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-50">
                  {requestingReplacement ? 'Sending request…' : 'Email me a replacement link'}
                </button>
              </form>
            )}
          </section>
        ) : submitted ? (
          <section className="rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm sm:p-8">
            <p className="text-sm font-bold uppercase tracking-wider text-emerald-700">Application received</p>
            <h2 className="mt-2 text-2xl font-black">Thank you. We received your application.</h2>
            <p className="mt-3 text-sm leading-6 text-slate-600">Keep this reference for any follow-up about your application.</p>
            <p className="mt-4 rounded-xl bg-emerald-50 p-4 text-lg font-black">{submittedReference}</p>
            {adminNotificationsSent ? (
              <p className="mt-4 text-sm leading-6 text-slate-600">Your application details and uploaded documents were emailed to IPT One at admin@iptone.co.za and info@iptone.co.za.</p>
            ) : (
              <p className="mt-4 rounded-xl bg-amber-50 p-4 text-sm leading-6 text-amber-900">Your application was saved, but we could not confirm email delivery to both IPT One inboxes. Please contact <a className="font-semibold underline" href="mailto:info@iptone.co.za">info@iptone.co.za</a> and provide your reference.</p>
            )}
            <p className="mt-3 text-sm leading-6 text-slate-600">
              {customerConfirmationSent
                ? 'A confirmation email with your reference number was sent to your email address.'
                : 'We could not confirm delivery of your confirmation email. Keep the reference shown above for your records.'}
            </p>
          </section>
        ) : !verified ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
            <h2 className="text-xl font-extrabold">Confirm your order reference</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Enter the reference number shown in your order confirmation to unlock this form.
            </p>
            {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
            <form onSubmit={verifyReference} className="mt-5 max-w-md">
              <label className="block text-sm font-semibold">
                Order reference
                <input
                  className={inputClass}
                  required
                  autoComplete="off"
                  maxLength={40}
                  value={reference}
                  onChange={(event) => setReference(event.target.value)}
                  placeholder="IPT-2026-000123"
                />
              </label>
              <button type="submit" disabled={verifying} className="mt-5 min-h-12 rounded-xl bg-blue-700 px-5 py-3 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-50">
                {verifying ? 'Checking reference…' : 'Continue'}
              </button>
            </form>
            <div className="mt-6 border-t border-slate-200 pt-5">
              <h3 className="font-bold">Lost or expired link?</h3>
              <p className="mt-1 text-sm leading-6 text-slate-600">
                Request a replacement using your order reference and the email address used for the order.
              </p>
              {replacementRequested ? (
                <p role="status" className="mt-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-900">
                  If the details match a pending application, we’ll email a replacement link. If it does not arrive, contact IPT One.
                </p>
              ) : (
                <form onSubmit={requestReplacement} className="mt-4 max-w-md space-y-4">
                  <label className="block text-sm font-semibold">
                    Order email address
                    <input
                      className={inputClass}
                      type="email"
                      autoComplete="email"
                      maxLength={254}
                      required
                      value={replacementEmail}
                      onChange={(event) => {
                        setReplacementEmail(event.target.value);
                        setReplacementRequested(false);
                      }}
                    />
                  </label>
                  {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
                  <button type="submit" disabled={requestingReplacement} className="min-h-12 rounded-xl bg-blue-700 px-5 py-3 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-50">
                    {requestingReplacement ? 'Sending request…' : 'Email me a replacement link'}
                  </button>
                </form>
              )}
            </div>
          </section>
        ) : (
          <form onSubmit={submitApplication} className="space-y-6" data-require-all-fields>
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-xl font-extrabold">Customer details</h2>
                  <p className="mt-1 text-sm text-slate-600">Order reference: <strong>{reference.trim().toUpperCase()}</strong></p>
                </div>
                <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-800">Secure application form</span>
              </div>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-semibold">Application type
                  <select
                    className={inputClass}
                    name="applicantType"
                    value={applicantType}
                    required
                    onChange={(event) => setApplicantType(event.target.value as 'individual' | 'company')}
                  >
                    <option value="individual">Individual</option>
                    <option value="company">Company</option>
                  </select>
                </label>
                <label className="block text-sm font-semibold">Full name
                  <input className={inputClass} name="fullName" autoComplete="name" maxLength={160} defaultValue={preview ? 'Sample Customer' : undefined} disabled={preview} required />
                </label>
                <label className="block text-sm font-semibold">Email address
                  <input className={inputClass} name="email" type="email" autoComplete="email" maxLength={254} defaultValue={preview ? 'customer@example.test' : undefined} disabled={preview} required />
                </label>
                <label className="block text-sm font-semibold">Phone number
                  <TelephoneInput className={inputClass} name="phone" aria-label="Phone number" defaultValue={preview ? '0000000000' : undefined} disabled={preview} />
                </label>
                <label className="block text-sm font-semibold">WhatsApp number
                  <TelephoneInput className={inputClass} name="whatsappNumber" aria-label="WhatsApp number" defaultValue={preview ? '0000000000' : undefined} disabled={preview} />
                </label>
                {applicantType === 'company' && (
                  <>
                    <label className="block text-sm font-semibold">Company name
                      <input className={inputClass} name="companyName" autoComplete="organization" maxLength={160} defaultValue={preview ? 'Example Company (Pty) Ltd' : undefined} disabled={preview} required />
                    </label>
                    <label className="block text-sm font-semibold">Company registration number
                      <input className={inputClass} name="companyRegistrationNumber" maxLength={80} defaultValue={preview ? '2026/000000/07' : undefined} disabled={preview} required />
                    </label>
                  </>
                )}
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
              <h2 className="text-xl font-extrabold">Full physical address</h2>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-semibold sm:col-span-2">Street address
                  <input className={inputClass} name="addressLine1" autoComplete="address-line1" maxLength={160} defaultValue={preview ? '123 Example Street' : undefined} disabled={preview} required />
                </label>
                <label className="block text-sm font-semibold sm:col-span-2">Unit, building, or complex
                  <input className={inputClass} name="addressLine2" autoComplete="address-line2" maxLength={160} defaultValue={preview ? 'Example Building, Unit 4' : undefined} disabled={preview} required />
                  <span className="mt-1 block text-xs font-normal text-slate-500">Enter N/A if this does not apply to your address.</span>
                </label>
                <label className="block text-sm font-semibold">Suburb
                  <input className={inputClass} name="suburb" autoComplete="address-level3" maxLength={120} defaultValue={preview ? 'Example Suburb' : undefined} disabled={preview} required />
                </label>
                <label className="block text-sm font-semibold">Town or city
                  <input className={inputClass} name="city" autoComplete="address-level2" maxLength={120} defaultValue={preview ? 'Johannesburg' : undefined} disabled={preview} required />
                </label>
                <label className="block text-sm font-semibold">Province
                  <select className={inputClass} name="province" autoComplete="address-level1" required defaultValue={preview ? 'Gauteng' : ''} disabled={preview}>
                    <option value="" disabled>Select a province</option>
                    {provinces.map((province) => <option key={province}>{province}</option>)}
                  </select>
                </label>
                <label className="block text-sm font-semibold">Postal code
                  <input className={inputClass} name="postalCode" autoComplete="postal-code" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} defaultValue={preview ? '0000' : undefined} disabled={preview} required />
                </label>
                <label className="block text-sm font-semibold">Country
                  <input className={`${inputClass} bg-slate-50`} name="country" value="South Africa" readOnly disabled={preview} />
                </label>
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
              <h2 className="text-xl font-extrabold">Identity details</h2>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-semibold">Document type
                  <select className={inputClass} name="idDocumentType" defaultValue={preview ? 'passport' : 'id'} disabled={preview} required>
                    <option value="id">South African ID</option>
                    <option value="passport">Passport</option>
                  </select>
                </label>
                <label className="block text-sm font-semibold">ID or passport number
                  <input className={inputClass} name="idNumber" autoComplete="off" maxLength={40} defaultValue={preview ? 'P0000000' : undefined} disabled={preview} required />
                </label>
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
              <h2 className="text-xl font-extrabold">Required documents</h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">Upload clear PDF, JPG, or PNG files. Each file must be 10 MB or smaller. Company applicants must include their registration document.</p>
              <div className="mt-5 grid gap-5">
                <label className="block text-sm font-semibold">Proof of address
                  <input className={uploadClass} type="file" name="proofOfAddress" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" disabled={preview} required />
                  <span className="mt-1 block text-xs font-normal text-slate-500">Required for every application.</span>
                </label>
                <label className="block text-sm font-semibold">ID document or passport
                  <input className={uploadClass} type="file" name="idDocument" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" disabled={preview} required />
                  <span className="mt-1 block text-xs font-normal text-slate-500">Upload the document matching the ID or passport number above.</span>
                </label>
                {applicantType === 'company' && (
                  <label className="block text-sm font-semibold">Company registration document
                    <input className={uploadClass} type="file" name="companyRegistration" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" disabled={preview} required />
                    <span className="mt-1 block text-xs font-normal text-slate-500">Required for company applications.</span>
                  </label>
                )}
              </div>
            </section>

            <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-700">
              <input
                className="mt-1 h-4 w-4 shrink-0 accent-blue-700"
                type="checkbox"
                name="termsAccepted"
                value="true"
                required
                defaultChecked={preview}
                disabled={preview}
              />
              <span>
                I have read and accept IPT One’s standard{' '}
                <a
                  className="font-bold text-blue-700 underline"
                  href="https://iptone.co.za/terms-and-conditions"
                  target="_blank"
                  rel="noreferrer"
                >
                  Terms and Conditions
                </a>
                .
              </span>
            </label>

            {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
            <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-600">
              Your details and documents are encrypted in storage and will be emailed with your application to admin@iptone.co.za and info@iptone.co.za for processing.
            </div>
            <button type={preview ? 'button' : 'submit'} disabled={preview || submitting} className="min-h-12 rounded-xl bg-blue-700 px-6 py-3 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-50">
              {preview ? 'Preview only — submission disabled' : submitting ? 'Submitting securely…' : 'Submit final application'}
            </button>
          </form>
        )}
        <footer className="mt-8 text-center text-xs leading-5 text-slate-500">
          If the link has expired or you need assistance, contact <a className="font-semibold text-blue-700 underline" href="mailto:info@iptone.co.za">info@iptone.co.za</a>.
        </footer>
      </div>
    </PageContainer>
  );
};

export default CustomerApplicationPage;
