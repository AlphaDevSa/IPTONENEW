import React, { useRef, useState } from 'react';
import { Button } from './components/Button';
import { Input } from './components/Input';
import { TelephoneInput } from './components/TelephoneInput';
import { Label } from './components/Label';
import { FORMSPREE_ENDPOINT } from './config';
import { submitOrderEmail } from './orderEmailSubmission';
import { getTelephoneValidationError, isValidTenDigitTelephone } from './telephoneValidation';

interface NumberEntry {
  id: number;
  value: string;
}

interface FormErrors {
  name?: string;
  company?: string;
  email?: string;
  contactNumber?: string;
  numbers?: string;
  minuteBundle?: string;
  terms?: string;
}

const PORTING_FEE_PER_NUMBER = 200;
const MONTHLY_RENTAL_PER_NUMBER = 49;
const YEARLY_RENTAL_PER_NUMBER = 199;

const minuteBundles = [
  { name: '250 minutes', price: 99 },
  { name: '500 minutes', price: 199 },
  { name: '750 minutes', price: 289 },
  { name: '1000 minutes', price: 395 },
  { name: '2000 minutes', price: 790 },
  { name: '2500 minutes', price: 980 },
  { name: '5000 minutes', price: 1750 },
  { name: '10 000 minutes', price: 2950 },
];

const formatRand = (amount: number) => `R${amount.toLocaleString('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})}`;

const NumberPortingOrderForm: React.FC = () => {
  const nextNumberId = useRef(2);
  const [formData, setFormData] = useState({
    name: '',
    company: '',
    email: '',
    contactNumber: '',
    minuteBundle: '',
  });
  const [numbers, setNumbers] = useState<NumberEntry[]>([{ id: 1, value: '' }]);
  const [rentalFrequency, setRentalFrequency] = useState<'monthly' | 'yearly'>('monthly');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({});
  const [status, setStatus] = useState<'idle' | 'submitting' | 'success' | 'error'>('idle');

  const numberCount = numbers.length;
  const selectedBundle = minuteBundles.find((bundle) => bundle.name === formData.minuteBundle);
  const bundlePrice = selectedBundle?.price || 0;
  const rentalPricePerNumber = rentalFrequency === 'yearly'
    ? YEARLY_RENTAL_PER_NUMBER
    : MONTHLY_RENTAL_PER_NUMBER;
  const lineRentalTotal = rentalPricePerNumber * numberCount;
  const portingTotal = PORTING_FEE_PER_NUMBER * numberCount;
  const totalDueNow = portingTotal + lineRentalTotal + bundlePrice;
  const monthlyRecurring = (rentalFrequency === 'monthly' ? lineRentalTotal : 0) + bundlePrice;

  const validate = (): FormErrors => {
    const nextErrors: FormErrors = {};
    if (!formData.name.trim()) nextErrors.name = 'Name is required.';
    if (!formData.company.trim()) nextErrors.company = 'Company name is required.';
    if (!formData.email.trim()) {
      nextErrors.email = 'Email is required.';
    } else if (!/\S+@\S+\.\S+/.test(formData.email)) {
      nextErrors.email = 'Email address is invalid.';
    }
    const contactNumberError = getTelephoneValidationError(formData.contactNumber, 'Contact number');
    if (contactNumberError) nextErrors.contactNumber = contactNumberError;
    const normalizedNumbers = numbers.map(({ value }) => value.replace(/[\s().-]/g, ''));
    if (numbers.some(({ value }) => !value.trim())) {
      nextErrors.numbers = 'Every number to port is required.';
    } else if (numbers.some(({ value }) => !isValidTenDigitTelephone(value))) {
      nextErrors.numbers = 'Enter each number to port using exactly 10 digits.';
    } else if (new Set(normalizedNumbers).size !== normalizedNumbers.length) {
      nextErrors.numbers = 'Each number must be unique.';
    }
    if (!formData.minuteBundle) nextErrors.minuteBundle = 'Please select a monthly minute bundle.';
    if (!acceptedTerms) nextErrors.terms = 'You must accept the terms and conditions.';
    return nextErrors;
  };

  const updateNumber = (id: number, value: string) => {
    setNumbers((current) => current.map((entry) => entry.id === id ? { ...entry, value } : entry));
    if (errors.numbers) setErrors((current) => ({ ...current, numbers: undefined }));
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const validationErrors = validate();
    if (Object.keys(validationErrors).length) {
      setErrors(validationErrors);
      return;
    }

    setErrors({});
    setStatus('submitting');
    const rentalPeriod = rentalFrequency === 'yearly' ? 'year' : 'month';
    const rentalDescription = `${rentalFrequency === 'yearly' ? 'Yearly' : 'Monthly'} line rental: ${formatRand(rentalPricePerNumber)} × ${numberCount} number${numberCount === 1 ? '' : 's'} = ${formatRand(lineRentalTotal)} per ${rentalPeriod}`;
    const bundleDescription = `${selectedBundle!.name} - ${formatRand(bundlePrice)} per month (once per order)`;

    try {
      const response = await submitOrderEmail('number-porting', {
        ...formData,
        _subject: `New Number Porting Order: ${numberCount} number${numberCount === 1 ? '' : 's'}`,
        service: 'Number Porting',
        ported_numbers: numbers.map(({ value }) => value.trim()).join('\n'),
        number_count: String(numberCount),
        porting_fee: formatRand(portingTotal),
        once_off_fee: formatRand(portingTotal),
        number_rental: rentalDescription,
        minute_bundle: bundleDescription,
        total_due_now: formatRand(totalDueNow),
        monthly_recurring: formatRand(monthlyRecurring),
        terms_accepted: 'Yes',
      }, FORMSPREE_ENDPOINT);

      if (!response.ok) throw new Error('Unable to submit the number porting order.');
      setStatus('success');
    } catch {
      setStatus('error');
    }
  };

  if (status === 'success') {
    return (
      <div className="py-10 text-center">
        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-green-100 text-green-700" aria-hidden="true">✓</div>
        <h3 className="text-2xl font-bold text-gray-900">Porting order received</h3>
        <p className="mx-auto mt-3 max-w-lg text-gray-600">
          We’ve received your request for {numberCount} number{numberCount === 1 ? '' : 's'}. Our team will confirm eligibility and contact you about the porting steps.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-7">
      <p className="text-sm text-gray-600">
        Porting costs {formatRand(PORTING_FEE_PER_NUMBER)} per number, plus the selected line rental and one monthly minute bundle for the whole order.
      </p>
      {status === 'error' && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
          We couldn’t submit your order. Your details are still here; please try again.
        </p>
      )}

      <section aria-labelledby="porting-contact-heading">
        <h3 id="porting-contact-heading" className="mb-4 border-b border-gray-100 pb-2 text-xs font-bold uppercase tracking-wide text-gray-700">
          Your details
        </h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="name">Full name</Label>
            <Input id="name" value={formData.name} onChange={(event) => setFormData((current) => ({ ...current, name: event.target.value }))} aria-invalid={!!errors.name} />
            {errors.name && <p className="mt-1 text-xs text-red-600">{errors.name}</p>}
          </div>
          <div>
            <Label htmlFor="company">Company</Label>
            <Input id="company" value={formData.company} onChange={(event) => setFormData((current) => ({ ...current, company: event.target.value }))} aria-invalid={!!errors.company} />
            {errors.company && <p className="mt-1 text-xs text-red-600">{errors.company}</p>}
          </div>
          <div>
            <Label htmlFor="email">Email address</Label>
            <Input id="email" type="email" value={formData.email} onChange={(event) => setFormData((current) => ({ ...current, email: event.target.value }))} aria-invalid={!!errors.email} />
            {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email}</p>}
          </div>
          <div>
            <Label htmlFor="contactNumber">Contact number</Label>
            <TelephoneInput id="contactNumber" value={formData.contactNumber} onChange={(event) => setFormData((current) => ({ ...current, contactNumber: event.target.value }))} aria-invalid={!!errors.contactNumber} />
            {errors.contactNumber && <p className="mt-1 text-xs text-red-600">{errors.contactNumber}</p>}
          </div>
        </div>
      </section>

      <section aria-labelledby="porting-numbers-heading">
        <div className="mb-4 flex flex-col gap-3 border-b border-gray-100 pb-2 sm:flex-row sm:items-center sm:justify-between">
          <h3 id="porting-numbers-heading" className="text-xs font-bold uppercase tracking-wide text-gray-700">
            Numbers to port
          </h3>
          <Button
            type="button"
            variant="outline"
            disabled={numbers.length >= 25}
            onClick={() => {
              const id = nextNumberId.current++;
              setNumbers((current) => [...current, { id, value: '' }]);
            }}
          >
            Add another number
          </Button>
        </div>
        <div className="space-y-3">
          {numbers.map((entry, index) => (
            <div key={entry.id} className="flex items-end gap-3">
              <div className="min-w-0 flex-1">
                <Label htmlFor={`portedNumber-${entry.id}`}>Phone number to port {index + 1}</Label>
                <TelephoneInput
                  id={`portedNumber-${entry.id}`}
                  value={entry.value}
                  onChange={(event) => updateNumber(entry.id, event.target.value)}
                  aria-invalid={!!errors.numbers}
                />
              </div>
              {numbers.length > 1 && (
                <button
                  type="button"
                  onClick={() => setNumbers((current) => current.filter((number) => number.id !== entry.id))}
                  className="mb-1 rounded-lg border border-gray-200 px-3 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-50"
                  aria-label={`Remove number ${index + 1}`}
                >
                  Remove
                </button>
              )}
            </div>
          ))}
        </div>
        {errors.numbers && <p role="alert" className="mt-2 text-xs text-red-600">{errors.numbers}</p>}
        <p className="mt-2 text-xs text-gray-500">Add up to 25 numbers. The porting fee is R200 for each number.</p>
      </section>

      <section aria-labelledby="porting-options-heading">
        <h3 id="porting-options-heading" className="mb-4 border-b border-gray-100 pb-2 text-xs font-bold uppercase tracking-wide text-gray-700">
          Rental and call plan
        </h3>
        <fieldset>
          <legend className="text-sm font-semibold text-gray-700">Line rental per number</legend>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 ${rentalFrequency === 'monthly' ? 'border-brand-blue bg-blue-50' : 'border-gray-200'}`}>
              <input type="radio" name="rentalFrequency" value="monthly" checked={rentalFrequency === 'monthly'} onChange={() => setRentalFrequency('monthly')} />
              <span>
                <span className="block font-bold text-gray-900">Monthly rental</span>
                <span className="text-sm text-gray-600">R49 per number / month</span>
              </span>
            </label>
            <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 ${rentalFrequency === 'yearly' ? 'border-brand-blue bg-blue-50' : 'border-gray-200'}`}>
              <input type="radio" name="rentalFrequency" value="yearly" checked={rentalFrequency === 'yearly'} onChange={() => setRentalFrequency('yearly')} />
              <span>
                <span className="block font-bold text-gray-900">Yearly rental</span>
                <span className="text-sm text-gray-600">R199 per number / year</span>
              </span>
            </label>
          </div>
        </fieldset>

        <div className="mt-5">
          <Label htmlFor="minuteBundle">Monthly minute bundle (once per order)</Label>
          <select
            id="minuteBundle"
            value={formData.minuteBundle}
            onChange={(event) => setFormData((current) => ({ ...current, minuteBundle: event.target.value }))}
            className={`mt-2 flex h-10 w-full rounded-md border bg-white px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-brand-blue focus:ring-offset-2 ${errors.minuteBundle ? 'border-red-500' : 'border-gray-300'}`}
            aria-invalid={!!errors.minuteBundle}
          >
            <option value="">Select a bundle…</option>
            {minuteBundles.map((bundle) => (
              <option key={bundle.name} value={bundle.name}>{bundle.name} — R{bundle.price} per month</option>
            ))}
          </select>
          {errors.minuteBundle && <p className="mt-1 text-xs text-red-600">{errors.minuteBundle}</p>}
        </div>
      </section>

      <section aria-labelledby="porting-summary-heading" className="rounded-xl bg-slate-900 p-5 text-white">
        <h3 id="porting-summary-heading" className="text-lg font-bold">Order summary</h3>
        <dl className="mt-4 space-y-3 text-sm">
          <div className="flex justify-between gap-4"><dt>Porting ({numberCount} × R200)</dt><dd className="font-semibold">{formatRand(portingTotal)}</dd></div>
          <div className="flex justify-between gap-4">
            <dt>{rentalFrequency === 'yearly' ? 'Yearly' : 'Monthly'} line rental ({numberCount} number{numberCount === 1 ? '' : 's'})</dt>
            <dd className="font-semibold">{formatRand(lineRentalTotal)} / {rentalFrequency === 'yearly' ? 'year' : 'month'}</dd>
          </div>
          <div className="flex justify-between gap-4"><dt>Minute bundle (once per order)</dt><dd className="font-semibold">{bundlePrice ? `${formatRand(bundlePrice)} / month` : 'Choose a bundle'}</dd></div>
          <div className="flex justify-between gap-4 border-t border-slate-700 pt-3 text-base"><dt className="font-bold">Due now</dt><dd className="font-extrabold text-brand-green">{formatRand(totalDueNow)}</dd></div>
          <div className="flex justify-between gap-4 text-blue-200"><dt>Monthly recurring</dt><dd className="font-semibold">{formatRand(monthlyRecurring)}</dd></div>
        </dl>
        <p className="mt-3 text-right text-xs text-blue-200">Yearly rental is billed annually; the amount is not included in monthly recurring.</p>
      </section>

      <div>
        <div className="flex items-start gap-3">
          <input id="terms" type="checkbox" checked={acceptedTerms} onChange={(event) => setAcceptedTerms(event.target.checked)} className="mt-1 h-4 w-4 rounded border-gray-300 text-brand-blue focus:ring-brand-blue" />
          <label htmlFor="terms" className="text-sm text-gray-600">
            I accept the <a href="https://iptone.co.za/terms-and-conditions" target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-blue hover:underline">Terms &amp; Conditions</a>.
          </label>
        </div>
        {errors.terms && <p className="mt-1 text-xs text-red-600">{errors.terms}</p>}
      </div>

      <Button type="submit" size="lg" disabled={status === 'submitting'} className="w-full font-bold">
        {status === 'submitting' ? 'Submitting…' : 'Submit Porting Order'}
      </Button>
    </form>
  );
};

export default NumberPortingOrderForm;
