import React from 'react';
import { FORMSPREE_ENDPOINT } from './config';
import { TelephoneInput } from './components/TelephoneInput';

interface PackageRequestFormProps {
  serviceName: string;
  packageOptions?: string[];
  packageHint?: string;
}

const PackageRequestForm: React.FC<PackageRequestFormProps> = ({
  serviceName,
  packageOptions,
  packageHint,
}) => {
  const formId = serviceName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

  return (
    <section id="package-request" className="py-16 bg-white">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="rounded-2xl border border-gray-200 bg-gray-50 p-6 shadow-sm sm:p-8">
          <div className="mb-6">
            <h2 id={`${formId}-heading`} className="text-2xl font-bold text-gray-900">
              Request a {serviceName} package
            </h2>
            <p className="mt-2 text-gray-600">
              Send your details and our team will contact you to confirm package availability and next steps.
            </p>
          </div>

          <form
            action={FORMSPREE_ENDPOINT}
            method="POST"
            className="space-y-5"
            aria-labelledby={`${formId}-heading`}
            data-package-request
            data-require-all-fields
          >
            <input type="hidden" name="service" value={serviceName} />
            <input type="hidden" name="_subject" value={`New ${serviceName} Package Request`} />

            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <label htmlFor={`${formId}-name`} className="mb-1 block text-sm font-medium text-gray-700">
                  Full name
                </label>
                <input
                  id={`${formId}-name`}
                  name="name"
                  type="text"
                  autoComplete="name"
                  required
                  className="h-11 w-full rounded-md border border-gray-300 bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue"
                />
              </div>
              <div>
                <label htmlFor={`${formId}-email`} className="mb-1 block text-sm font-medium text-gray-700">
                  Email address
                </label>
                <input
                  id={`${formId}-email`}
                  name="_replyto"
                  type="email"
                  autoComplete="email"
                  required
                  className="h-11 w-full rounded-md border border-gray-300 bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue"
                />
              </div>
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <label htmlFor={`${formId}-phone`} className="mb-1 block text-sm font-medium text-gray-700">
                  Phone number
                </label>
                <TelephoneInput
                  id={`${formId}-phone`}
                  name="phone"
                  className="h-11 w-full rounded-md border border-gray-300 bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue"
                />
              </div>
              <div>
                <label htmlFor={`${formId}-whatsapp`} className="mb-1 block text-sm font-medium text-gray-700">
                  WhatsApp number
                </label>
                <TelephoneInput
                  id={`${formId}-whatsapp`}
                  name="whatsapp_number"
                  className="h-11 w-full rounded-md border border-gray-300 bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue"
                />
              </div>
              <div>
                <label htmlFor={`${formId}-package`} className="mb-1 block text-sm font-medium text-gray-700">
                  Package
                </label>
                {packageOptions?.length ? (
                  <select
                    id={`${formId}-package`}
                    name="package"
                    required
                    defaultValue=""
                    className="h-11 w-full rounded-md border border-gray-300 bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue"
                  >
                    <option value="" disabled>Select a package</option>
                    {packageOptions.map((option) => <option key={option} value={option}>{option}</option>)}
                    <option value="Please advise me">Please advise me</option>
                  </select>
                ) : (
                  <input
                    id={`${formId}-package`}
                    name="package"
                    type="text"
                    required
                    placeholder={packageHint || 'Tell us which package you need'}
                    className="h-11 w-full rounded-md border border-gray-300 bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue"
                  />
                )}
              </div>
            </div>

            <div>
              <label htmlFor={`${formId}-location`} className="mb-1 block text-sm font-medium text-gray-700">
                Coverage or delivery area
              </label>
              <input
                id={`${formId}-location`}
                name="location"
                type="text"
                autoComplete="address-level2"
                required
                className="h-11 w-full rounded-md border border-gray-300 bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue"
              />
            </div>

            <div>
              <label htmlFor={`${formId}-message`} className="mb-1 block text-sm font-medium text-gray-700">
                Additional details
              </label>
              <textarea
                id={`${formId}-message`}
                name="message"
                required
                rows={3}
                className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue"
              />
            </div>

            <button
              type="submit"
              className="inline-flex min-h-11 w-full items-center justify-center rounded-md bg-brand-blue px-5 py-3 font-semibold text-white hover:bg-blue-800 focus:outline-none focus:ring-2 focus:ring-brand-blue focus:ring-offset-2 sm:w-auto"
            >
              Send package request
            </button>
          </form>
        </div>
      </div>
    </section>
  );
};

export default PackageRequestForm;
