import React, { useEffect, useMemo, useState } from 'react';
import { referralApi } from './referralApi';
import { useAuth } from './AuthContext';
import {
  defaultWebsiteEmailTemplate,
  renderWebsiteEmailTemplate,
  websiteEmailSampleFields,
  websiteEmailTemplateCatalog,
  type WebsiteEmailFormKey,
  type WebsiteEmailRecipient,
  type WebsiteEmailTemplate,
} from './websiteEmailTemplates';

interface TemplateResponse {
  forms: typeof websiteEmailTemplateCatalog;
  templates: WebsiteEmailTemplate[];
  smtpConfigured: boolean;
}

const inputStyle = 'w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100';
const buttonStyle = 'rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-50';
const placeholders = [
  '{{form_label}}',
  '{{submission_subject}}',
  '{{source_path}}',
  '{{customer_name}}',
  '{{customer_email}}',
  '{{street_address}}',
  '{{request_type}}',
  '{{fields_html}}',
];

const escapeHtml = (value: string) => value
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const WebsiteEmailTemplateManager: React.FC = () => {
  const { user } = useAuth();
  const [templates, setTemplates] = useState<WebsiteEmailTemplate[]>([]);
  const [selectedForm, setSelectedForm] = useState<WebsiteEmailFormKey>('coverage-check');
  const [recipient, setRecipient] = useState<WebsiteEmailRecipient>('sales');
  const [smtpConfigured, setSmtpConfigured] = useState(false);
  const [testRecipient, setTestRecipient] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (user?.email) setTestRecipient(user.email);
  }, [user?.email]);

  const loadTemplates = async () => {
    const result = await referralApi<TemplateResponse>('/api/admin/submission-email-templates');
    setTemplates(result.templates);
    setSmtpConfigured(result.smtpConfigured);
  };

  useEffect(() => {
    loadTemplates()
      .catch((reason) => setError(reason instanceof Error ? reason.message : 'Unable to load website email templates.'))
      .finally(() => setLoading(false));
  }, []);

  const selectedTemplate = templates.find((template) =>
    template.formKey === selectedForm && template.recipient === recipient);
  const template = selectedTemplate || defaultWebsiteEmailTemplate(selectedForm, recipient);
  const renderedPreview = useMemo(() => renderWebsiteEmailTemplate(
    {
      subject: template.subject,
      htmlBody: template.htmlBody || '<p>Template body preview</p>',
    },
    websiteEmailSampleFields[selectedForm],
    `/${selectedForm}`,
    selectedForm,
    recipient,
  ), [template.subject, template.htmlBody, selectedForm, recipient]);

  const saveTemplate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await referralApi(`/api/admin/submission-email-templates/${selectedForm}/${recipient}`, {
        method: 'PUT',
        body: JSON.stringify({ subject: template.subject, htmlBody: template.htmlBody }),
      });
      await loadTemplates();
      setNotice('Website email template saved.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to save this template.');
    } finally {
      setSaving(false);
    }
  };

  const sendTest = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTesting(true);
    setError('');
    setNotice('');
    try {
      const result = await referralApi<{ sent: boolean; to: string }>(
        `/api/admin/submission-email-templates/${selectedForm}/${recipient}/test`,
        {
          method: 'POST',
          body: JSON.stringify({
            to: testRecipient,
            subject: template.subject,
            htmlBody: template.htmlBody,
          }),
        },
      );
      setNotice(`Test email sent to ${result.to}.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to send the test email.');
    } finally {
      setTesting(false);
    }
  };

  return (
    <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div>
        <h2 className="text-xl font-extrabold text-slate-950">Website enquiry email templates</h2>
        <p className="mt-2 max-w-3xl text-sm text-slate-600">
          Edit the emails used for coverage checks, contact forms, service enquiries, wholesale enquiries, and other website submissions.
          Order and affiliate emails keep their separate template pages.
        </p>
      </div>
      <p className={`mt-4 rounded-xl px-4 py-3 text-sm ${smtpConfigured ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-900'}`}>
        {smtpConfigured
          ? 'SMTP is configured. Sales templates are used for website submissions. Customer templates apply where the form sends a confirmation copy.'
          : 'SMTP is not configured. Templates can be saved and previewed, but website email delivery still uses the current Formspree fallback.'}
      </p>
      <p className="mt-3 rounded-lg bg-blue-50 px-3 py-2 text-xs leading-5 text-blue-900">
        Customer copies are currently sent for service and wholesale enquiries. Coverage and contact forms continue to notify sales only.
        Values entered by visitors are escaped before being inserted into your HTML template.
      </p>
      <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-700">
        Customer templates include the IPT One logo and the same contact footer used in Order Emails, with <strong>info@iptone.co.za</strong> and the existing WhatsApp contacts.
      </p>
      {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="mt-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice}</p>}

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(280px,0.75fr)_minmax(0,1.25fr)]">
        <form onSubmit={saveTemplate} className="space-y-4 rounded-xl border border-slate-200 p-4">
          <label className="block text-sm font-semibold text-slate-700">Website form
            <select
              className={`${inputStyle} mt-2 bg-white`}
              value={selectedForm}
              onChange={(event) => {
                setSelectedForm(event.target.value as WebsiteEmailFormKey);
                setError('');
                setNotice('');
              }}
            >
              {websiteEmailTemplateCatalog.map((form) => <option key={form.key} value={form.key}>{form.label}</option>)}
            </select>
          </label>
          <label className="block text-sm font-semibold text-slate-700">Email recipient
            <select
              className={`${inputStyle} mt-2 bg-white`}
              value={recipient}
              onChange={(event) => {
                setRecipient(event.target.value as WebsiteEmailRecipient);
                setError('');
                setNotice('');
              }}
            >
              <option value="sales">Sales inbox</option>
              <option value="customer">Customer confirmation</option>
            </select>
          </label>
          <label className="block text-sm font-semibold text-slate-700">Email subject
            <input
              className={`${inputStyle} mt-2`}
              required
              maxLength={200}
              value={template.subject}
              onChange={(event) => {
                setTemplates((current) => {
                  const exists = current.some((item) => item.formKey === selectedForm && item.recipient === recipient);
                  const base = exists ? current : [...current, template];
                  return base.map((item) => item.formKey === selectedForm && item.recipient === recipient
                    ? { ...item, subject: event.target.value }
                    : item);
                });
              }}
            />
          </label>
          <label className="block text-sm font-semibold text-slate-700">HTML email body
            <textarea
              className={`${inputStyle} mt-2 min-h-80 font-mono text-xs leading-5`}
              required
              maxLength={30000}
              spellCheck={false}
              value={template.htmlBody}
              onChange={(event) => {
                setTemplates((current) => {
                  const exists = current.some((item) => item.formKey === selectedForm && item.recipient === recipient);
                  const base = exists ? current : [...current, template];
                  return base.map((item) => item.formKey === selectedForm && item.recipient === recipient
                    ? { ...item, htmlBody: event.target.value }
                    : item);
                });
              }}
            />
          </label>
          <div className="rounded-lg bg-slate-50 p-3">
            <p className="text-xs font-bold text-slate-700">Template placeholders</p>
            <p className="mt-1 text-xs leading-5 text-slate-600">{placeholders.join(' · ')}</p>
            <p className="mt-1 text-xs text-slate-500">
              Submitted fields are also available as placeholders, such as {'{{city}}'} or {'{{company_name}}'}.
              Use {'{{fields_html}}'} to include the formatted field table.
              Use {'{{street_address}}'} for the full address by itself. If neither {'{{street_address}}'} nor {'{{fields_html}}'} is included, an entered street address is added automatically.
            </p>
          </div>
          <button type="submit" disabled={saving || loading} className={buttonStyle}>
            {saving ? 'Saving…' : 'Save template'}
          </button>
          {loading && <span className="ml-3 text-xs text-slate-500">Loading templates…</span>}
        </form>

        <div className="min-w-0 rounded-xl border border-slate-200 p-4">
          <div className="mb-3">
            <h3 className="font-bold text-slate-900">Email preview</h3>
            <p className="break-words text-xs text-slate-600">
              Subject: <span className="font-semibold">{renderedPreview.subject || '(no subject)'}</span>
            </p>
          </div>
          <form onSubmit={sendTest} className="mb-4 grid gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
            <label className="block text-sm font-semibold text-slate-700">Send test email to
              <input
                className={`${inputStyle} mt-2`}
                type="email"
                required
                maxLength={254}
                autoComplete="email"
                value={testRecipient}
                onChange={(event) => setTestRecipient(event.target.value)}
              />
            </label>
            <button type="submit" disabled={!smtpConfigured || loading || saving || testing} className={buttonStyle}>
              {testing ? 'Sending…' : 'Send test email'}
            </button>
            <p className="text-xs text-slate-500 sm:col-span-2">
              Uses sample submission details and sends only to the address above. The subject is marked [TEST].
            </p>
          </form>
          <iframe
            title={`${template.formLabel} ${recipient} email preview`}
            sandbox=""
            srcDoc={renderedPreview.html.replace(/<script\b[\s\S]*?<\/script>/gi, '') || escapeHtml('No preview available.')}
            className="h-[620px] w-full rounded-lg border border-slate-200 bg-white"
          />
        </div>
      </div>
    </section>
  );
};

export default WebsiteEmailTemplateManager;
