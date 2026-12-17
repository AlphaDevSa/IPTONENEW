import React, { useEffect, useMemo, useState } from 'react';
import { referralApi } from './referralApi';
import { useAuth } from './AuthContext';

interface AffiliateEmailTemplate {
  id: number;
  name: string;
  slug: string;
  subject: string;
  html_body: string;
  is_active: boolean;
  send_on_signup: boolean;
  send_on_approval: boolean;
  created_at: string;
  updated_at: string;
}

interface AffiliateEmailTemplateManagerProps {
  smtpConfigured: boolean;
}

interface TemplateForm {
  name: string;
  subject: string;
  htmlBody: string;
  isActive: boolean;
  sendOnSignup: boolean;
  sendOnApproval: boolean;
}

const emptyTemplate: TemplateForm = {
  name: '',
  subject: '',
  htmlBody: '',
  isActive: true,
  sendOnSignup: false,
  sendOnApproval: false,
};

const inputStyle = 'w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100';
const buttonStyle = 'rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-50';
const placeholders = [
  '{{first_name}}',
  '{{last_name}}',
  '{{full_name}}',
  '{{email}}',
  '{{referral_code}}',
  '{{referral_link}}',
  '{{dashboard_url}}',
];

const escapeHtml = (value: string) => value
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const sampleVariables: Record<string, string> = {
  first_name: 'Alex',
  last_name: 'Example',
  full_name: 'Alex Example',
  email: 'alex@example.test',
  referral_code: 'IPT-ALEX-7F3A',
  referral_link: 'https://iptone.co.za/?ref=IPT-ALEX-7F3A',
  dashboard_url: 'https://iptone.co.za/referral/dashboard',
};

const renderPreview = (value: string, html: boolean) => value.replace(
  /\{\{\s*([a-z_]+)\s*\}\}/gi,
  (_match, rawKey: string) => {
    const replacement = sampleVariables[rawKey.toLowerCase()] || '';
    return html ? escapeHtml(replacement) : replacement.replace(/[\r\n]+/g, ' ');
  },
);

const AffiliateEmailTemplateManager: React.FC<AffiliateEmailTemplateManagerProps> = ({ smtpConfigured }) => {
  const { user } = useAuth();
  const [templates, setTemplates] = useState<AffiliateEmailTemplate[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<TemplateForm>(emptyTemplate);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testRecipient, setTestRecipient] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const selectedTemplate = templates.find((template) => template.id === selectedId) || null;
  const previewSubject = useMemo(() => renderPreview(form.subject, false), [form.subject]);
  const previewBody = useMemo(() => renderPreview(form.htmlBody, true), [form.htmlBody]);

  useEffect(() => {
    if (user?.email) setTestRecipient(user.email);
  }, [user?.email]);

  const loadTemplates = async (preferredId?: number | null) => {
    const result = await referralApi<{ templates: AffiliateEmailTemplate[] }>('/api/admin/email-templates');
    setTemplates(result.templates);
    const nextId = preferredId
      ?? result.templates.find((template) => template.send_on_signup)?.id
      ?? result.templates.find((template) => template.send_on_approval)?.id
      ?? result.templates[0]?.id
      ?? null;
    setSelectedId(nextId);
    const selected = result.templates.find((template) => template.id === nextId);
    if (selected) {
      setEditingId(selected.id);
      setForm({
        name: selected.name,
        subject: selected.subject,
        htmlBody: selected.html_body,
        isActive: selected.is_active,
        sendOnSignup: selected.send_on_signup,
        sendOnApproval: selected.send_on_approval,
      });
    }
  };

  useEffect(() => {
    loadTemplates()
      .catch((reason) => setError(reason instanceof Error ? reason.message : 'Unable to load email templates.'))
      .finally(() => setLoading(false));
  }, []);

  const selectTemplate = (template: AffiliateEmailTemplate) => {
    setSelectedId(template.id);
    setEditingId(template.id);
    setForm({
      name: template.name,
      subject: template.subject,
      htmlBody: template.html_body,
      isActive: template.is_active,
      sendOnSignup: template.send_on_signup,
      sendOnApproval: template.send_on_approval,
    });
    setError('');
    setNotice('');
  };

  const startNewTemplate = () => {
    setSelectedId(null);
    setEditingId(null);
    setForm(emptyTemplate);
    setError('');
    setNotice('');
  };

  const saveTemplate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const result = await referralApi<{ template?: AffiliateEmailTemplate }>(
        editingId ? `/api/admin/email-templates/${editingId}` : '/api/admin/email-templates',
        {
          method: editingId ? 'PATCH' : 'POST',
          body: JSON.stringify(form),
        },
      );
      if (result.template) {
        setTemplates((current) => {
          const exists = current.some((template) => template.id === result.template!.id);
          return exists
            ? current.map((template) => template.id === result.template!.id ? result.template! : template)
            : [result.template!, ...current];
        });
        selectTemplate(result.template);
        setNotice(editingId ? 'Email template updated.' : 'Email template created.');
      } else {
        setEditingId(null);
        setSelectedId(null);
        setForm(emptyTemplate);
        await loadTemplates();
        setNotice(editingId ? 'Email template updated.' : 'Email template created.');
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to save the email template.');
    } finally {
      setSaving(false);
    }
  };

  const deleteTemplate = async () => {
    if (
      !selectedTemplate
      || ['welcome', 'approval-welcome'].includes(selectedTemplate.slug)
      || selectedTemplate.send_on_signup
      || selectedTemplate.send_on_approval
    ) return;
    if (!window.confirm(`Delete the "${selectedTemplate.name}" email template?`)) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await referralApi(`/api/admin/email-templates/${selectedTemplate.id}`, { method: 'DELETE' });
      startNewTemplate();
      await loadTemplates();
      setNotice('Email template deleted.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to delete the email template.');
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
      const result = await referralApi<{ sent: boolean; to: string }>('/api/admin/email-templates/test', {
        method: 'POST',
        body: JSON.stringify({
          to: testRecipient,
          subject: form.subject,
          htmlBody: form.htmlBody,
        }),
      });
      setNotice(`Test email sent to ${result.to}.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to send the test email.');
    } finally {
      setTesting(false);
    }
  };

  return (
    <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
        <div>
          <h2 className="text-xl font-extrabold text-slate-950">Affiliate email templates</h2>
          <p className="mt-2 max-w-3xl text-sm text-slate-600">
            Preview and edit welcome and reusable affiliate emails. Sample affiliate details appear only in the preview.
          </p>
        </div>
        <button type="button" className={buttonStyle} onClick={startNewTemplate}>New template</button>
      </div>

      <p className={`mt-4 rounded-xl px-4 py-3 text-sm ${smtpConfigured ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-900'}`}>
        {smtpConfigured
          ? 'SMTP delivery is configured. Active templates send on affiliate sign-up or admin approval when their trigger is enabled.'
          : 'SMTP delivery is not configured. Templates can be saved, but welcome emails will not send until SMTP settings are saved.'}
      </p>
      {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="mt-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice}</p>}

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(250px,0.7fr)_minmax(0,1.3fr)]">
        <form onSubmit={saveTemplate} className="space-y-4 rounded-xl border border-slate-200 p-4">
          <label className="block text-sm font-semibold text-slate-700">Saved template
            <select
              aria-label="Saved template"
              className={`${inputStyle} mt-2 bg-white`}
              value={selectedId ?? ''}
              onChange={(event) => {
                if (!event.target.value) {
                  startNewTemplate();
                  return;
                }
                const template = templates.find((item) => item.id === Number(event.target.value));
                if (template) selectTemplate(template);
              }}
            >
              <option value="">New template</option>
              {templates.map((template) => (
                <option key={template.id} value={template.id}>
                   {template.name}{template.send_on_signup ? ' · Welcome on sign-up' : ''}{template.send_on_approval ? ' · Welcome on approval' : ''}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-sm font-semibold text-slate-700">Template name
            <input className={`${inputStyle} mt-2`} required maxLength={100} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
          </label>
          <label className="block text-sm font-semibold text-slate-700">Email subject
            <input className={`${inputStyle} mt-2`} required maxLength={200} value={form.subject} onChange={(event) => setForm({ ...form, subject: event.target.value })} />
          </label>
          <label className="block text-sm font-semibold text-slate-700">HTML email body
            <textarea
              className={`${inputStyle} mt-2 min-h-80 font-mono text-xs leading-5`}
              required
              maxLength={30000}
              spellCheck={false}
              value={form.htmlBody}
              onChange={(event) => setForm({ ...form, htmlBody: event.target.value })}
            />
          </label>

          <label className="flex items-center gap-3 text-sm font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(event) => setForm({
                ...form,
                isActive: event.target.checked,
                sendOnSignup: event.target.checked ? form.sendOnSignup : false,
                sendOnApproval: event.target.checked ? form.sendOnApproval : false,
              })}
            />
            Template is active
          </label>
          <label className="flex items-center gap-3 text-sm font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={form.sendOnSignup}
              onChange={(event) => setForm({
                ...form,
                sendOnSignup: event.target.checked,
                isActive: event.target.checked || form.isActive,
              })}
            />
            Send this template on affiliate sign-up
          </label>
          <label className="flex items-center gap-3 text-sm font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={form.sendOnApproval}
              onChange={(event) => setForm({
                ...form,
                sendOnApproval: event.target.checked,
                isActive: event.target.checked || form.isActive,
              })}
            />
            Send this template when an admin approves an affiliate
          </label>
          <p className="text-xs text-slate-500">Only one active template can be selected for each email trigger.</p>

          <div className="rounded-lg bg-slate-50 p-3">
            <p className="text-xs font-bold text-slate-700">Template placeholders</p>
            <p className="mt-1 text-xs leading-5 text-slate-600">{placeholders.join(' · ')}</p>
          </div>

          <div className="flex flex-wrap gap-3">
            <button type="submit" disabled={saving || loading} className={buttonStyle}>
              {saving ? 'Saving…' : editingId ? 'Save changes' : 'Create template'}
            </button>
            {selectedTemplate && !['welcome', 'approval-welcome'].includes(selectedTemplate.slug) && !selectedTemplate.send_on_signup && !selectedTemplate.send_on_approval && (
              <button type="button" disabled={saving} className="rounded-xl border border-red-200 px-4 py-2.5 text-sm font-bold text-red-700 hover:bg-red-50 disabled:opacity-50" onClick={() => void deleteTemplate()}>
                Delete template
              </button>
            )}
          </div>
          {loading && <span className="text-xs text-slate-500">Loading templates…</span>}
        </form>

        <div className="min-w-0 rounded-xl border border-slate-200 p-4">
          <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h3 className="font-bold text-slate-900">Email preview</h3>
              <p className="text-xs text-slate-500">Test delivery to: {testRecipient || 'enter an email address below'}</p>
            </div>
            <p className="break-words text-xs text-slate-600">Subject: <span className="font-semibold">{previewSubject || '(no subject)'}</span></p>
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
              Uses the current template with sample affiliate details and sends only to the address above. The subject is marked [TEST].
            </p>
          </form>
          <iframe
            title="Affiliate email preview"
            sandbox=""
            srcDoc={previewBody}
            className="h-[620px] w-full rounded-lg border border-slate-200 bg-white"
          />
        </div>
      </div>
    </section>
  );
};

export default AffiliateEmailTemplateManager;
