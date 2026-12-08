import React, { useEffect, useMemo, useState } from 'react';
import {
  defaultOrderEmailTemplate,
  buildCustomerOrderEmailSummary,
  ensureCustomerApplicationEmailBlock,
  ensureCustomerOrderEmailSummary,
  ensureSalesOrderEmailFields,
  orderEmailCatalog,
  orderEmailPlaceholders,
  orderEmailSampleFields,
  type OrderEmailFormKey,
  type OrderEmailRecipient,
  type OrderEmailTemplate,
} from './orderEmailCatalog';
import { referralApi } from './referralApi';
import { useAuth } from './AuthContext';

interface TemplateResponse {
  forms: typeof orderEmailCatalog;
  templates: OrderEmailTemplate[];
  smtpConfigured: boolean;
  salesEmail: string;
}

const inputStyle = 'w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100';
const buttonStyle = 'rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-50';

const escapeHtml = (value: string) => value
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const previewHtml = (template: OrderEmailTemplate) => {
  const sample = orderEmailSampleFields[template.formKey];
  const email = sample.email || 'alex@example.com';
  const name = sample.name || 'Alex Example';
  const subject = `New ${template.formLabel}: ${sample.plan_selection || sample.product || 'Sample order'}`;
  const rows = Object.entries(sample)
    .map(([key, value]) => `<tr><th align="left" style="width:38%;padding:10px 8px;border-bottom:1px solid #e2e8f0;color:#475569;font-size:13px;font-weight:600">${escapeHtml(key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase()))}</th><td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;color:#172033;font-size:13px;white-space:pre-wrap">${escapeHtml(value)}</td></tr>`)
    .join('');
  const variables: Record<string, string> = {
    ...Object.fromEntries(Object.entries(sample).map(([key, value]) => [key.toLowerCase(), value])),
    _subject: subject,
    customer_name: name,
    customer_email: email,
    form_label: template.formLabel,
    fields_html: rows,
    order_summary_html: buildCustomerOrderEmailSummary(sample),
  };
  const render = (text: string, html: boolean) => text.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (_match, rawKey: string) => {
    const key = rawKey.toLowerCase();
    if (html && (key === 'fields_html' || key === 'order_summary_html')) return variables[key];
    const value = variables[key] || '';
    return html ? escapeHtml(value) : value.replace(/[\r\n]+/g, ' ');
  });
  const renderedSubject = render(template.subject, false);
  const renderedHtml = template.recipient === 'customer'
    ? ensureCustomerOrderEmailSummary(render(template.htmlBody, true), variables.order_summary_html)
    : ensureSalesOrderEmailFields(render(template.htmlBody, true), variables.fields_html);
  const html = template.recipient === 'customer'
    ? ensureCustomerApplicationEmailBlock(
      renderedHtml,
      'IPT-2026-000006',
      'https://iptone.co.za/customer-application#token=preview-only',
    )
    : renderedHtml;
  return { subject: renderedSubject, html };
};

const OrderEmailTemplateManager: React.FC = () => {
  const { user } = useAuth();
  const [templates, setTemplates] = useState<OrderEmailTemplate[]>([]);
  const [selectedForm, setSelectedForm] = useState<OrderEmailFormKey>(orderEmailCatalog[0].key);
  const [recipient, setRecipient] = useState<OrderEmailRecipient>('sales');
  const [smtpConfigured, setSmtpConfigured] = useState(false);
  const [salesEmail, setSalesEmail] = useState('admin@iptone.co.za');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testRecipient, setTestRecipient] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (user?.email) setTestRecipient(user.email);
  }, [user?.email]);

  useEffect(() => {
    referralApi<TemplateResponse>('/api/order-emails/admin')
      .then((result) => {
        setTemplates(result.templates);
        setSmtpConfigured(result.smtpConfigured);
        setSalesEmail(result.salesEmail);
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : 'Unable to load order templates.'))
      .finally(() => setLoading(false));
  }, []);

  const selectedTemplate = templates.find((template) =>
    template.formKey === selectedForm && template.recipient === recipient);
  const selectedLabel = orderEmailCatalog.find((form) => form.key === selectedForm)?.label || 'Order';
  const templateForEditing = selectedTemplate || {
    formKey: selectedForm,
    formLabel: selectedLabel,
    recipient,
    ...defaultOrderEmailTemplate(selectedForm, recipient),
    updatedAt: null,
  };
  const preview = useMemo(() => previewHtml(templateForEditing), [templateForEditing]);

  const updateTemplate = (changes: Partial<Pick<OrderEmailTemplate, 'subject' | 'htmlBody'>>) => {
    setTemplates((current) => {
      const exists = current.some((template) =>
        template.formKey === selectedForm && template.recipient === recipient);
      const base = exists
        ? current
        : [...current, templateForEditing];
      return base.map((template) =>
        template.formKey === selectedForm && template.recipient === recipient
          ? { ...template, ...changes }
          : template);
    });
    setNotice('');
    setError('');
  };

  const saveTemplate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const result = await referralApi<{ template: { form_key: string; recipient_type: OrderEmailRecipient; subject: string; html_body: string; updated_at: string } }>(
        `/api/order-emails/admin/${selectedForm}/${recipient}`,
        {
          method: 'PUT',
          body: JSON.stringify({ subject: templateForEditing.subject, htmlBody: templateForEditing.htmlBody }),
        },
      );
      setTemplates((current) => {
        const saved: OrderEmailTemplate = {
          ...templateForEditing,
          subject: result.template.subject,
          htmlBody: result.template.html_body,
          updatedAt: result.template.updated_at,
        };
        const hasEntry = current.some((template) =>
          template.formKey === selectedForm && template.recipient === recipient);
        return hasEntry
          ? current.map((template) => template.formKey === selectedForm && template.recipient === recipient ? saved : template)
          : [...current, saved];
      });
      setNotice('Template saved. Future submissions will use this version.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to save this template.');
    } finally {
      setSaving(false);
    }
  };

  const sendTestEmail = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTesting(true);
    setError('');
    setNotice('');
    try {
      const result = await referralApi<{ sent: boolean; to: string }>(
        `/api/order-emails/admin/${selectedForm}/${recipient}/test`,
        {
          method: 'POST',
          body: JSON.stringify({
            to: testRecipient,
            subject: templateForEditing.subject,
            htmlBody: templateForEditing.htmlBody,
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
        <h2 className="text-xl font-extrabold text-slate-950">Order email templates</h2>
        <p className="mt-2 max-w-3xl text-sm text-slate-600">
          Preview and edit the internal sales email and customer confirmation for every order form. Sample data is shown only in the preview.
        </p>
      </div>
      <p className={`mt-4 rounded-xl px-4 py-3 text-sm ${smtpConfigured ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-900'}`}>
        {smtpConfigured
          ? 'SMTP is configured. Saved templates are used for order emails to sales and customers.'
          : 'SMTP is not configured. Orders still use the existing Formspree fallback; saved templates will be used after SMTP is configured.'}
      </p>
      {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="mt-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice}</p>}

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(250px,0.7fr)_minmax(0,1.3fr)]">
        <form onSubmit={saveTemplate} className="space-y-4 rounded-xl border border-slate-200 p-4">
          <label className="block text-sm font-semibold text-slate-700">Order form
            <select className={`${inputStyle} mt-2 bg-white`} value={selectedForm} onChange={(event) => { setSelectedForm(event.target.value as OrderEmailFormKey); setNotice(''); }}>
              {orderEmailCatalog.map((form) => <option key={form.key} value={form.key}>{form.label}</option>)}
            </select>
          </label>
          <fieldset>
            <legend className="text-sm font-semibold text-slate-700">Email recipient</legend>
            <div className="mt-2 flex gap-2">
              {(['sales', 'customer'] as const).map((type) => (
                <button
                  type="button"
                  key={type}
                  aria-pressed={recipient === type}
                  onClick={() => { setRecipient(type); setNotice(''); }}
                  className={`rounded-lg px-3 py-2 text-sm font-bold ${recipient === type ? 'bg-blue-700 text-white' : 'border border-slate-300 text-slate-700 hover:bg-slate-50'}`}
                >
                  {type === 'sales' ? 'Sales inbox' : 'Customer'}
                </button>
              ))}
            </div>
          </fieldset>
          <label className="block text-sm font-semibold text-slate-700">Email subject
            <input className={`${inputStyle} mt-2`} required maxLength={200} value={templateForEditing.subject} onChange={(event) => updateTemplate({ subject: event.target.value })} />
          </label>
          <label className="block text-sm font-semibold text-slate-700">HTML email body
            <textarea className={`${inputStyle} mt-2 min-h-80 font-mono text-xs leading-5`} required maxLength={30000} spellCheck={false} value={templateForEditing.htmlBody} onChange={(event) => updateTemplate({ htmlBody: event.target.value })} />
          </label>
          {recipient === 'sales' && !/\{\{\s*fields_html\s*\}\}/i.test(templateForEditing.htmlBody) && (
            <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900">
              This template does not include {'{{fields_html}}'}. Submitted order details will be added automatically at the end of the sales email.
            </p>
          )}
          <div className="rounded-lg bg-slate-50 p-3">
            <p className="text-xs font-bold text-slate-700">Template placeholders</p>
            <p className="mt-1 text-xs leading-5 text-slate-600">{orderEmailPlaceholders.join(' · ')}</p>
            <p className="mt-1 text-xs text-slate-500">Order fields can also be referenced by name, such as {'{{plan_selection}}'} or {'{{email}}'}.</p>
          </div>
          <button type="submit" disabled={saving || loading} className={buttonStyle}>{saving ? 'Saving…' : 'Save template'}</button>
          {loading && <span className="ml-3 text-xs text-slate-500">Loading templates…</span>}
        </form>

        <div className="min-w-0 rounded-xl border border-slate-200 p-4">
          <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h3 className="font-bold text-slate-900">Email preview</h3>
              <p className="text-xs text-slate-500">To: {recipient === 'sales' ? salesEmail : orderEmailSampleFields[selectedForm].email}</p>
            </div>
            <p className="break-words text-xs text-slate-600">Subject: <span className="font-semibold">{preview.subject || '(no subject)'}</span></p>
          </div>
          <form onSubmit={sendTestEmail} className="mb-4 grid gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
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
            <button
              type="submit"
              disabled={!smtpConfigured || loading || saving || testing}
              className={buttonStyle}
            >
              {testing ? 'Sending…' : 'Send test email'}
            </button>
            <p className="text-xs text-slate-500 sm:col-span-2">
              Sends this selected template with sample order details only to the address above. The subject is marked [TEST].
            </p>
          </form>
          <iframe
            title={`${selectedLabel} ${recipient} email preview`}
            sandbox=""
            srcDoc={preview.html}
            className="h-[620px] w-full rounded-lg border border-slate-200 bg-white"
          />
        </div>
      </div>
    </section>
  );
};

export default OrderEmailTemplateManager;
