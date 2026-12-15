import React, { useState } from 'react';
import { Button } from './components/Button';
import { Input } from './components/Input';
import { TelephoneInput } from './components/TelephoneInput';
import { Label } from './components/Label';
import { FORMSPREE_ENDPOINT } from './config';
import { submitOrderEmail } from './orderEmailSubmission';
import { getTelephoneValidationError, isValidTenDigitTelephone } from './telephoneValidation';
import {
  calculateMobiContactEstimate,
  MOBICONTACT_AREA_CODES,
  MOBICONTACT_MINUTE_BUNDLES,
  MOBICONTACT_SEAT_MONTHLY_PRICE,
} from './mobiContactPricing';
import { getNumberPortingRate } from './numberPortingPricing';

type PhoneChoice = 'new' | 'port';
type RentalFrequency = 'monthly' | 'yearly';
interface PortNumber { id: number; value: string }
interface Errors { [key: string]: string | undefined }

const money = (value: number) => `R${value.toLocaleString('en-ZA')}`;

const MobiContactOrderForm: React.FC = () => {
  const [details, setDetails] = useState({ seats: '1', name: '', company: '', email: '', telephone: '', bundle: '' });
  const [phoneChoice, setPhoneChoice] = useState<PhoneChoice>('new');
  const [areaCode, setAreaCode] = useState(MOBICONTACT_AREA_CODES[0] || '');
  const [rental, setRental] = useState<RentalFrequency>('monthly');
  const [numbers, setNumbers] = useState<PortNumber[]>([{ id: 1, value: '' }]);
  const [errors, setErrors] = useState<Errors>({});
  const [status, setStatus] = useState<'idle' | 'submitting' | 'success' | 'error'>('idle');

  const seats = Math.max(1, Number(details.seats) || 1);
  const numberCount = phoneChoice === 'port' ? numbers.length : 1;
  const selectedBundle = MOBICONTACT_MINUTE_BUNDLES.find((bundle) => String(bundle.minutes) === details.bundle);
  const estimate = calculateMobiContactEstimate({
    seats,
    numberCount,
    rentalFrequency: rental,
    numberSetup: phoneChoice,
    minuteBundle: selectedBundle?.minutes ?? 0,
  });
  const { seatTotal, rentalTotal, portingTotal, bundleTotal, monthlyRecurring, upfrontTotal, dueNow } = estimate;
  const update = (key: keyof typeof details, value: string) => {
    setDetails((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  };

  const validate = () => {
    const next: Errors = {};
    if (!details.name.trim()) next.name = 'Contact name is required.';
    if (!details.company.trim()) next.company = 'Company name is required.';
    if (!details.email.trim() || !/^\S+@\S+\.\S+$/.test(details.email)) next.email = 'Enter a valid email address.';
    const phoneError = getTelephoneValidationError(details.telephone, 'Telephone');
    if (phoneError) next.telephone = phoneError;
    if (!Number.isInteger(Number(details.seats)) || Number(details.seats) < 1) next.seats = 'Enter at least one seat.';
    if (!details.bundle) next.bundle = 'Select a monthly minute bundle.';
    if (phoneChoice === 'port') {
      const normalized = numbers.map((entry) => entry.value.replace(/[\s().-]/g, ''));
      if (numbers.some((entry) => !entry.value.trim())) next.numbers = 'Enter each number to port.';
      else if (numbers.some((entry) => !isValidTenDigitTelephone(entry.value))) next.numbers = 'Each number must contain exactly 10 digits.';
      else if (new Set(normalized).size !== normalized.length) next.numbers = 'Each number must be unique.';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!validate()) return;
    setStatus('submitting');
    const portedNumbers = phoneChoice === 'port' ? numbers.map(({ value }) => value.trim()) : [];
    const rentalRate = rental === 'monthly' ? 49 : 199;
    const rentalDescription = `${rental === 'monthly' ? 'Monthly' : 'Yearly'} rental: ${money(rentalRate)} x ${numberCount} number${numberCount === 1 ? '' : 's'} = ${money(rentalTotal)} per ${rental === 'monthly' ? 'month' : 'year'}`;
    try {
      const response = await submitOrderEmail('mobicontact', {
        ...details, _subject: `MobiContact order enquiry — ${seats} seat${seats === 1 ? '' : 's'}`,
        service: 'MobiContact CCaaS / Contact Centre',
        seats: String(seats), seat_price: 'R275 per seat per month', seat_total: `${money(seatTotal)} / month`,
        number_setup_type: phoneChoice,
        number_setup: phoneChoice === 'new' ? 'New number' : 'Port existing number(s)',
        phone_choice: phoneChoice === 'new' ? `New South African number, area code ${areaCode}` : 'Port existing number(s)',
        area_code: phoneChoice === 'new' ? areaCode : '',
        ported_numbers: portedNumbers.join('\n'), number_count: String(numberCount),
        porting_fee: money(portingTotal), once_off_fee: money(portingTotal),
        number_rental: rentalDescription, line_rental_frequency: rental,
        minute_bundle: selectedBundle ? `${selectedBundle.minutes} minutes — ${money(selectedBundle.price)} per month` : '',
        total_due_now: money(dueNow), upfront_payment_due: money(dueNow),
        monthly_recurring: money(monthlyRecurring), upfront_estimate: money(upfrontTotal),
        monthly_estimate: money(monthlyRecurring),
        estimate_note: 'Estimate excludes usage beyond bundle and any applicable taxes or additional charges.',
      }, FORMSPREE_ENDPOINT);
      if (!response.ok) throw new Error('Order submission was unsuccessful');
      setStatus('success');
    } catch {
      setStatus('error');
    }
  };

  if (status === 'success') return (
    <div className="py-10 text-center" role="status">
      <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-800" aria-hidden="true">
        <span className="text-2xl font-bold">✓</span>
      </div>
      <h3 className="text-2xl font-bold text-gray-900">Your MobiContact request is in.</h3>
      <p className="mx-auto mt-3 max-w-md text-gray-600">Our team will contact you to confirm your seats, number setup and call plan.</p>
    </div>
  );

  return (
    <form method="post" action="/api/order-emails/no-script" onSubmit={submit} noValidate className="space-y-7">
      <p className="text-sm leading-6 text-gray-600">MobiContact is R275 per seat per month, including inbound contact centre, outbound progressive campaigns, queues and all available contact-centre functions.</p>
      {status === 'error' && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">We could not submit your request. Your entries remain in this form; please try again.</p>}

      <section aria-labelledby="mobi-contact-details">
        <h3 id="mobi-contact-details" className="mb-4 border-b border-gray-100 pb-2 text-xs font-bold uppercase tracking-wide text-gray-700">Contact details</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><Label htmlFor="mobi-name">Contact name</Label><Input id="mobi-name" autoComplete="name" value={details.name} onChange={(e) => update('name', e.target.value)} aria-invalid={!!errors.name} required />{errors.name && <p className="mt-1 text-xs text-red-700">{errors.name}</p>}</div>
          <div><Label htmlFor="mobi-company">Company</Label><Input id="mobi-company" autoComplete="organization" value={details.company} onChange={(e) => update('company', e.target.value)} aria-invalid={!!errors.company} required />{errors.company && <p className="mt-1 text-xs text-red-700">{errors.company}</p>}</div>
          <div><Label htmlFor="mobi-email">Email address</Label><Input id="mobi-email" type="email" autoComplete="email" value={details.email} onChange={(e) => update('email', e.target.value)} aria-invalid={!!errors.email} required />{errors.email && <p className="mt-1 text-xs text-red-700">{errors.email}</p>}</div>
          <div><Label htmlFor="mobi-telephone">Telephone</Label><TelephoneInput id="mobi-telephone" value={details.telephone} onChange={(e) => update('telephone', e.target.value)} aria-invalid={!!errors.telephone} />{errors.telephone && <p className="mt-1 text-xs text-red-700">{errors.telephone}</p>}</div>
        </div>
      </section>

      <section aria-labelledby="mobi-seats-heading">
        <h3 id="mobi-seats-heading" className="mb-4 border-b border-gray-100 pb-2 text-xs font-bold uppercase tracking-wide text-gray-700">Seats and number</h3>
        <div className="grid gap-4 sm:grid-cols-2">
           <div><Label htmlFor="mobi-seats">MobiContact seats / users</Label><Input id="mobi-seats" type="number" min="1" step="1" value={details.seats} onChange={(e) => update('seats', e.target.value)} aria-invalid={!!errors.seats} required />{errors.seats && <p className="mt-1 text-xs text-red-700">{errors.seats}</p>}<p className="mt-1 text-xs text-gray-500">R{MOBICONTACT_SEAT_MONTHLY_PRICE} per seat per month. All queues and contact-centre functions included.</p></div>
          <fieldset>
            <legend className="mb-2 text-sm font-medium text-gray-700">Number setup</legend>
            <div className="grid grid-cols-2 gap-2">
              {(['new', 'port'] as const).map((choice) => <label key={choice} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-3 text-sm ${phoneChoice === choice ? 'border-brand-blue bg-blue-50' : 'border-gray-200'}`}>
                <input type="radio" name="phone-choice" value={choice} checked={phoneChoice === choice} onChange={() => { setPhoneChoice(choice); setErrors((old) => ({ ...old, numbers: undefined })); }} />
                <span>{choice === 'new' ? 'New number' : 'Port existing'}</span>
              </label>)}
            </div>
          </fieldset>
        </div>
        {phoneChoice === 'new' ? <div className="mt-4 max-w-sm"><Label htmlFor="mobi-area">Choose a South African area code</Label><select id="mobi-area" value={areaCode} onChange={(e) => setAreaCode(e.target.value)} className="h-10 w-full rounded-md border border-gray-300 bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue">{MOBICONTACT_AREA_CODES.map((code) => <option key={code} value={code}>{code}</option>)}</select><p className="mt-1 text-xs text-gray-500">Number availability is confirmed when we process your request.</p></div> : (
          <div className="mt-4">
            <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"><h4 className="text-sm font-semibold text-gray-800">Numbers to port</h4><Button type="button" variant="outline" disabled={numbers.length >= 25} onClick={() => setNumbers((current) => [...current, { id: Math.max(...current.map((n) => n.id)) + 1, value: '' }])}>Add a number</Button></div>
            <div className="space-y-3">{numbers.map((entry, index) => <div key={entry.id} className="flex items-end gap-3"><div className="min-w-0 flex-1"><Label htmlFor={`mobi-port-${entry.id}`}>Number to port {index + 1}</Label><TelephoneInput id={`mobi-port-${entry.id}`} value={entry.value} onChange={(e) => setNumbers((current) => current.map((n) => n.id === entry.id ? { ...n, value: e.target.value } : n))} aria-invalid={!!errors.numbers} /></div>{numbers.length > 1 && <button type="button" className="mb-1 rounded-md border border-gray-200 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50" onClick={() => { setNumbers((current) => current.filter((n) => n.id !== entry.id)); setErrors((current) => ({ ...current, numbers: undefined })); }} aria-label={`Remove number ${index + 1}`}>Remove</button>}</div>)}</div>
            {errors.numbers && <p role="alert" className="mt-2 text-xs text-red-700">{errors.numbers}</p>}<p className="mt-2 text-xs text-gray-500">Porting costs R200 per number for 1–2 numbers. Orders of 3 or more cost R150 per number. Add up to 25 numbers.</p>
          </div>
        )}
      </section>

      <section aria-labelledby="mobi-plan-heading">
        <h3 id="mobi-plan-heading" className="mb-4 border-b border-gray-100 pb-2 text-xs font-bold uppercase tracking-wide text-gray-700">Number rental and minutes</h3>
        <fieldset><legend className="text-sm font-semibold text-gray-700">Line rental per number</legend><div className="mt-3 grid gap-3 sm:grid-cols-2">
          {(['monthly', 'yearly'] as const).map((frequency) => <label key={frequency} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 ${rental === frequency ? 'border-brand-blue bg-blue-50' : 'border-gray-200'}`}><input type="radio" name="mobi-rental" checked={rental === frequency} onChange={() => setRental(frequency)} /><span><span className="block font-bold text-gray-900">{frequency === 'monthly' ? 'Monthly rental' : 'Yearly rental'}</span><span className="text-sm text-gray-600">{frequency === 'monthly' ? 'R49 per number / month' : 'R199 per number / year'}</span></span></label>)}
        </div></fieldset>
        <div className="mt-5"><Label htmlFor="mobi-bundle">Monthly minute bundle</Label><select id="mobi-bundle" value={details.bundle} onChange={(e) => update('bundle', e.target.value)} aria-invalid={!!errors.bundle} className={`h-10 w-full rounded-md border bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue ${errors.bundle ? 'border-red-500' : 'border-gray-300'}`} required><option value="">Select a bundle</option>{MOBICONTACT_MINUTE_BUNDLES.map((bundle) => <option key={bundle.minutes} value={bundle.minutes}>{bundle.minutes.toLocaleString('en-ZA')} minutes — {money(bundle.price)} per month</option>)}</select>{errors.bundle && <p className="mt-1 text-xs text-red-700">{errors.bundle}</p>}<p className="mt-1 text-xs text-gray-500">One monthly bundle per order.</p></div>
      </section>

      <section aria-labelledby="mobi-estimate" className="rounded-xl bg-slate-900 p-5 text-white">
        <h3 id="mobi-estimate" className="text-lg font-bold">Live estimate</h3>
        <dl className="mt-4 space-y-3 text-sm">
          <div className="flex justify-between gap-4"><dt>MobiContact ({seats} × R{MOBICONTACT_SEAT_MONTHLY_PRICE})</dt><dd className="font-semibold">{money(seatTotal)} / month</dd></div>
          <div className="flex justify-between gap-4"><dt>{rental === 'monthly' ? 'Monthly' : 'Yearly'} line rental ({numberCount} number{numberCount === 1 ? '' : 's'})</dt><dd className="font-semibold">{money(rentalTotal)} / {rental === 'monthly' ? 'month' : 'year'}</dd></div>
          {phoneChoice === 'port' && <div className="flex justify-between gap-4"><dt>Porting ({numberCount} × R{getNumberPortingRate(numberCount)})</dt><dd className="font-semibold">{money(portingTotal)} once-off</dd></div>}
          <div className="flex justify-between gap-4"><dt>Minute bundle</dt><dd className="font-semibold">{selectedBundle ? `${money(bundleTotal)} / month` : 'Choose a bundle'}</dd></div>
          <div className="flex justify-between gap-4 border-t border-slate-700 pt-3 text-base"><dt className="font-bold">Due now estimate</dt><dd className="font-extrabold text-brand-green">{money(dueNow)}</dd></div>
          <div className="flex justify-between gap-4 text-blue-200"><dt>Monthly recurring after upfront charges</dt><dd className="font-semibold">{money(monthlyRecurring)}</dd></div>
          {(upfrontTotal > 0) && <div className="flex justify-between gap-4 text-emerald-200"><dt>Upfront rental and porting</dt><dd className="font-semibold">{money(upfrontTotal)}</dd></div>}
        </dl>
        <p className="mt-3 text-xs text-slate-300">Estimate excludes usage beyond the selected bundle and any applicable taxes or additional charges. Yearly rental is billed annually.</p>
      </section>
      <Button type="submit" size="lg" disabled={status === 'submitting'} className="w-full font-bold">{status === 'submitting' ? 'Sending request…' : 'Request MobiContact'}</Button>
    </form>
  );
};

export default MobiContactOrderForm;
