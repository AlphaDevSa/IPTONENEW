import { FormEvent, useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { referralApi } from './referralApi';

type SettingsSource = 'admin' | 'environment' | 'none';

type SmtpSettings = {
  configured: boolean;
  source: SettingsSource;
  host: string;
  port: number;
  secure: boolean;
  username: string;
  fromEmail: string;
  passwordSaved: boolean;
  submissionRecipients: string[];
};

type WhatsAppSettings = {
  configured: boolean;
  source: SettingsSource;
  phoneNumberId: string;
  templateName: string;
  templateLanguage: string;
  apiVersion: string;
  accessTokenSaved: boolean;
};

type SmtpForm = {
  host: string;
  port: string;
  secure: boolean;
  username: string;
  fromEmail: string;
  password: string;
  submissionRecipients: string;
};

type WhatsAppForm = {
  phoneNumberId: string;
  templateName: string;
  templateLanguage: string;
  apiVersion: string;
  accessToken: string;
};

type ProviderState = {
  loading: boolean;
  saving: boolean;
  testing: boolean;
  error: string;
  notice: string;
  testResult: string;
};

const emptySmtp: SmtpForm = {
  host: '',
  port: '587',
  secure: false,
  username: '',
  fromEmail: '',
  password: '',
  submissionRecipients: '',
};

const emptyWhatsApp: WhatsAppForm = {
  phoneNumberId: '',
  templateName: '',
  templateLanguage: 'en_US',
  apiVersion: 'v23.0',
  accessToken: '',
};

const initialProviderState: ProviderState = {
  loading: true,
  saving: false,
  testing: false,
  error: '',
  notice: '',
  testResult: '',
};

const fieldClass =
  'mt-2 block w-full rounded-lg border border-[#c9d8d7] bg-[#fffefa] px-3.5 py-2.5 text-sm text-[#183b3b] shadow-sm outline-none transition placeholder:text-[#849896] focus:border-[#087e78] focus:ring-2 focus:ring-[#087e78]/15 disabled:cursor-not-allowed disabled:bg-[#eff4f2]';

function sourceLabel(source: SettingsSource) {
  if (source === 'admin') return 'Administrator-saved';
  if (source === 'environment') return 'Environment';
  return 'Not configured';
}

function ProviderStatus({ settings }: { settings: { configured: boolean; source: SettingsSource } | null }) {
  if (!settings) return null;
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-bold ${
        settings.configured
          ? 'border-[#b7d9ca] bg-[#edf7f0] text-[#286443]'
          : 'border-[#e6d5b7] bg-[#fbf5e9] text-[#80602c]'
      }`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${settings.configured ? 'bg-[#3c9667]' : 'bg-[#c38a38]'}`} />
      {sourceLabel(settings.source)}
    </span>
  );
}

function Feedback({ state }: { state: ProviderState }) {
  return (
    <div className="space-y-3" aria-live="polite">
      {state.error && (
        <div role="alert" className="flex gap-3 rounded-lg border border-[#edc8c2] bg-[#fff3f0] px-4 py-3 text-sm text-[#8d392e]">
          <span className="mt-0.5 font-bold" aria-hidden="true">!</span>
          <span>{state.error}</span>
        </div>
      )}
      {state.notice && (
        <div role="status" className="flex gap-3 rounded-lg border border-[#b7d9ca] bg-[#edf7f0] px-4 py-3 text-sm text-[#286443]">
          <span className="mt-0.5 font-bold" aria-hidden="true">✓</span>
          <span>{state.notice}</span>
        </div>
      )}
      {state.testResult && (
        <div role="status" className="rounded-lg border border-[#b8d8d8] bg-[#eef7f6] px-4 py-3 text-sm text-[#245d5b]">
          {state.testResult}
        </div>
      )}
    </div>
  );
}

function LoadingPanel() {
  return (
    <div className="space-y-5" aria-label="Loading settings">
      <div className="h-5 w-44 animate-pulse rounded bg-[#e7eeeb]" />
      <div className="grid gap-5 sm:grid-cols-2">
        {[0, 1, 2, 3].map((item) => (
          <div key={item} className="space-y-2">
            <div className="h-3 w-28 animate-pulse rounded bg-[#e7eeeb]" />
            <div className="h-11 animate-pulse rounded-lg bg-[#eef3f1]" />
          </div>
        ))}
      </div>
    </div>
  );
}

export default function AdminSettingsPanel() {
  const location = useLocation();
  const navigate = useNavigate();
  const activeTab = new URLSearchParams(location.search).get('tab') === 'smtp' ? 'smtp' : 'whatsapp';
  const setActiveTab = (tab: 'whatsapp' | 'smtp') => {
    navigate({ pathname: '/admin/settings', search: `?tab=${tab}` });
  };
  const [smtpSettings, setSmtpSettings] = useState<SmtpSettings | null>(null);
  const [whatsAppSettings, setWhatsAppSettings] = useState<WhatsAppSettings | null>(null);
  const [smtpForm, setSmtpForm] = useState<SmtpForm>(emptySmtp);
  const [whatsAppForm, setWhatsAppForm] = useState<WhatsAppForm>(emptyWhatsApp);
  const [smtpState, setSmtpState] = useState<ProviderState>(initialProviderState);
  const [whatsAppState, setWhatsAppState] = useState<ProviderState>(initialProviderState);

  const loadSmtp = useCallback(async () => {
    setSmtpState((current) => ({ ...current, loading: true, error: '', notice: '', testResult: '' }));
    try {
      const settings = await referralApi<SmtpSettings>('/api/admin/smtp-settings');
      setSmtpSettings(settings);
      setSmtpForm({
        host: settings.host ?? '',
        port: String(settings.port || 587),
        secure: settings.secure,
        username: settings.username ?? '',
        fromEmail: settings.fromEmail ?? '',
        password: '',
        submissionRecipients: (settings.submissionRecipients ?? []).join('\n'),
      });
      setSmtpState((current) => ({ ...current, loading: false }));
    } catch (error) {
      setSmtpState((current) => ({
        ...current,
        loading: false,
        error: error instanceof Error ? error.message : 'SMTP settings could not be loaded.',
      }));
    }
  }, []);

  const loadWhatsApp = useCallback(async () => {
    setWhatsAppState((current) => ({ ...current, loading: true, error: '', notice: '', testResult: '' }));
    try {
      const settings = await referralApi<WhatsAppSettings>('/api/admin/whatsapp-settings');
      setWhatsAppSettings(settings);
      setWhatsAppForm({
        phoneNumberId: settings.phoneNumberId ?? '',
        templateName: settings.templateName ?? '',
        templateLanguage: settings.templateLanguage ?? 'en_US',
        apiVersion: settings.apiVersion ?? 'v23.0',
        accessToken: '',
      });
      setWhatsAppState((current) => ({ ...current, loading: false }));
    } catch (error) {
      setWhatsAppState((current) => ({
        ...current,
        loading: false,
        error: error instanceof Error ? error.message : 'WhatsApp settings could not be loaded.',
      }));
    }
  }, []);

  useEffect(() => {
    void loadSmtp();
    void loadWhatsApp();
  }, [loadSmtp, loadWhatsApp]);

  const saveSmtp = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSmtpState((current) => ({ ...current, saving: true, error: '', notice: '', testResult: '' }));
    try {
      const saved = await referralApi<SmtpSettings>('/api/admin/smtp-settings', {
        method: 'PUT',
        body: JSON.stringify({
          ...smtpForm,
          port: Number(smtpForm.port),
          submissionRecipients: smtpForm.submissionRecipients
            .split(/[\n,;]/)
            .map((email) => email.trim())
            .filter(Boolean),
        }),
      });
      setSmtpSettings(saved);
      setSmtpForm((current) => ({ ...current, password: '' }));
      setSmtpState((current) => ({
        ...current,
        saving: false,
        notice: 'SMTP settings saved. The password remains protected and will not be shown.',
      }));
    } catch (error) {
      setSmtpState((current) => ({
        ...current,
        saving: false,
        error: error instanceof Error ? error.message : 'SMTP settings could not be saved.',
      }));
    }
  };

  const saveWhatsApp = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setWhatsAppState((current) => ({ ...current, saving: true, error: '', notice: '', testResult: '' }));
    try {
      const saved = await referralApi<WhatsAppSettings>('/api/admin/whatsapp-settings', {
        method: 'PUT',
        body: JSON.stringify(whatsAppForm),
      });
      setWhatsAppSettings(saved);
      setWhatsAppForm((current) => ({ ...current, accessToken: '' }));
      setWhatsAppState((current) => ({
        ...current,
        saving: false,
        notice: 'WhatsApp Business settings saved. Your access token remains protected.',
      }));
    } catch (error) {
      setWhatsAppState((current) => ({
        ...current,
        saving: false,
        error: error instanceof Error ? error.message : 'WhatsApp settings could not be saved.',
      }));
    }
  };

  const testSmtp = async () => {
    setSmtpState((current) => ({ ...current, testing: true, error: '', notice: '', testResult: '' }));
    try {
      await referralApi<{ verified: true; sentEmail: false }>('/api/admin/smtp-settings/test', { method: 'POST' });
      setSmtpState((current) => ({
        ...current,
        testing: false,
        testResult: 'Connection verified. No email was sent.',
      }));
    } catch (error) {
      setSmtpState((current) => ({
        ...current,
        testing: false,
        error: error instanceof Error ? error.message : 'SMTP connection could not be verified.',
      }));
    }
  };

  const testWhatsApp = async () => {
    setWhatsAppState((current) => ({ ...current, testing: true, error: '', notice: '', testResult: '' }));
    try {
      const result = await referralApi<{ verified: true; displayPhoneNumber?: string; verifiedName?: string }>(
        '/api/admin/whatsapp-settings/test',
        { method: 'POST' },
      );
      const details = [
        result.displayPhoneNumber ? `Number: ${result.displayPhoneNumber}` : '',
        result.verifiedName ? `Verified name: ${result.verifiedName}` : '',
      ].filter(Boolean);
      setWhatsAppState((current) => ({
        ...current,
        testing: false,
        testResult: `Graph API connection verified. No message was sent.${details.length ? ` ${details.join(' · ')}` : ''}`,
      }));
    } catch (error) {
      setWhatsAppState((current) => ({
        ...current,
        testing: false,
        error: error instanceof Error ? error.message : 'WhatsApp connection could not be verified.',
      }));
    }
  };

  const isWhatsApp = activeTab === 'whatsapp';

  return (
    <div className="mx-auto mt-8 max-w-5xl space-y-6 text-[#183b3b]">
        <header className="relative overflow-hidden rounded-2xl bg-[#154c4a] px-6 py-7 text-[#f7f5eb] shadow-[0_12px_32px_rgba(18,67,63,0.13)] sm:px-9 sm:py-9">
          <div className="absolute -right-12 -top-20 h-64 w-64 rounded-full border border-[#75aaa0]/25" aria-hidden="true" />
          <div className="absolute -right-1 top-7 h-32 w-32 rounded-full border border-[#75aaa0]/30" aria-hidden="true" />
          <div className="relative max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#b6d7c7]">IPT One Telecoms · Administration</p>
            <h1 className="mt-3 font-[Georgia,serif] text-3xl font-semibold tracking-tight sm:text-4xl">Connection settings</h1>
            <p className="mt-3 max-w-xl text-sm leading-6 text-[#d5e6dd] sm:text-base">
              Manage the services that deliver your email and one-time passcodes. Credentials are stored securely and never displayed again.
            </p>
          </div>
          <div className="relative mt-6 flex items-center gap-2 text-xs font-medium text-[#c7ddd2]">
            <span className="inline-block h-2 w-2 rounded-full bg-[#a6d4ae]" />
            Administrator access · changes are saved to this account
          </div>
        </header>

        <section className="mt-6 overflow-hidden rounded-2xl border border-[#dce7e1] bg-[#fffefa] shadow-[0_8px_26px_rgba(30,74,65,0.06)]">
          <div className="border-b border-[#e3ebe6] px-5 pt-5 sm:px-8 sm:pt-7">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.15em] text-[#718d86]">Providers</p>
                <h2 className="mt-1 text-xl font-bold text-[#183b3b]">Choose a connection</h2>
              </div>
              <div className="flex gap-2" role="tablist" aria-label="Provider settings">
                <button
                  id="whatsapp-tab"
                  type="button"
                  role="tab"
                  aria-selected={isWhatsApp}
                  aria-controls="provider-panel"
                  onClick={() => setActiveTab('whatsapp')}
                  className={`rounded-t-lg border-b-[3px] px-4 py-3 text-sm font-bold transition-colors ${
                    isWhatsApp
                      ? 'border-[#087e78] bg-[#eff7f3] text-[#145d58]'
                      : 'border-transparent text-[#657d77] hover:bg-[#f5f8f5] hover:text-[#245b55]'
                  }`}
                >
                  WhatsApp Business
                </button>
                <button
                  id="smtp-tab"
                  type="button"
                  role="tab"
                  aria-selected={!isWhatsApp}
                  aria-controls="provider-panel"
                  onClick={() => setActiveTab('smtp')}
                  className={`rounded-t-lg border-b-[3px] px-4 py-3 text-sm font-bold transition-colors ${
                    !isWhatsApp
                      ? 'border-[#087e78] bg-[#eff7f3] text-[#145d58]'
                      : 'border-transparent text-[#657d77] hover:bg-[#f5f8f5] hover:text-[#245b55]'
                  }`}
                >
                  SMTP
                </button>
              </div>
            </div>
          </div>

          <div id="provider-panel" role="tabpanel" aria-labelledby={isWhatsApp ? 'whatsapp-tab' : 'smtp-tab'} className="px-5 py-6 sm:px-8 sm:py-8">
            {isWhatsApp ? (
              <div>
                <div className="mb-6 flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                  <div>
                    <h3 className="text-lg font-bold text-[#183b3b]">WhatsApp Business connection</h3>
                    <p className="mt-1 max-w-2xl text-sm leading-6 text-[#647b75]">
                      Connect Meta’s Graph API for authentication messages. Use a Meta-approved authentication template with one body text placeholder for the OTP.
                    </p>
                    <p className="mt-2 max-w-2xl text-sm leading-6 text-[#647b75]">
                      Customers must provide a WhatsApp number with every order. OTP verification becomes required only after valid WhatsApp Business details are saved here.
                    </p>
                  </div>
                  <ProviderStatus settings={whatsAppSettings} />
                </div>
                <Feedback state={whatsAppState} />
                {whatsAppState.loading ? (
                  <div className="mt-7"><LoadingPanel /></div>
                ) : whatsAppState.error && !whatsAppSettings ? (
                  <div className="mt-6 rounded-xl border border-[#e5e9e5] bg-[#f8faf7] p-5">
                    <p className="text-sm text-[#5c716d]">Your saved configuration was not changed. Try loading the settings again.</p>
                    <button type="button" onClick={() => void loadWhatsApp()} className="mt-4 rounded-lg border border-[#9db8b0] px-4 py-2 text-sm font-bold text-[#245b55] hover:bg-[#edf5f1]">Retry loading</button>
                  </div>
                ) : (
                  <form onSubmit={saveWhatsApp} className="mt-6 grid gap-x-5 gap-y-5 sm:grid-cols-2">
                    <label className="block text-sm font-semibold text-[#385651]">
                      Phone number ID
                      <input className={fieldClass} required maxLength={64} autoComplete="off" placeholder="Meta phone number ID" value={whatsAppForm.phoneNumberId} onChange={(event) => setWhatsAppForm({ ...whatsAppForm, phoneNumberId: event.target.value })} />
                    </label>
                    <label className="block text-sm font-semibold text-[#385651]">
                      Graph API version
                      <input className={fieldClass} required maxLength={16} placeholder="v23.0" value={whatsAppForm.apiVersion} onChange={(event) => setWhatsAppForm({ ...whatsAppForm, apiVersion: event.target.value })} />
                    </label>
                    <label className="block text-sm font-semibold text-[#385651]">
                      Approved authentication template
                      <input className={fieldClass} required maxLength={128} placeholder="your_authentication_template" value={whatsAppForm.templateName} onChange={(event) => setWhatsAppForm({ ...whatsAppForm, templateName: event.target.value })} />
                    </label>
                    <label className="block text-sm font-semibold text-[#385651]">
                      Template language code
                      <input className={fieldClass} required maxLength={16} placeholder="en_US" value={whatsAppForm.templateLanguage} onChange={(event) => setWhatsAppForm({ ...whatsAppForm, templateLanguage: event.target.value })} />
                    </label>
                    <label className="block text-sm font-semibold text-[#385651] sm:col-span-2">
                      Meta access token
                      <input
                        className={fieldClass}
                        type="password"
                        autoComplete="new-password"
                        required={!whatsAppSettings?.accessTokenSaved}
                        maxLength={4096}
                        placeholder={whatsAppSettings?.accessTokenSaved ? 'Saved token is protected' : 'Enter the permanent access token'}
                        value={whatsAppForm.accessToken}
                        onChange={(event) => setWhatsAppForm({ ...whatsAppForm, accessToken: event.target.value })}
                        aria-describedby="whatsapp-token-help"
                      />
                      <span id="whatsapp-token-help" className="mt-1.5 block text-xs font-normal leading-5 text-[#71847f]">
                        {whatsAppSettings?.accessTokenSaved ? 'A token is saved. Leave blank to keep it unchanged; saved tokens are never shown.' : 'The token is required for the first save and will not be displayed again.'}
                      </span>
                    </label>
                    <div className="mt-1 flex flex-wrap gap-3 border-t border-[#e5ece7] pt-5 sm:col-span-2">
                      <button type="submit" disabled={whatsAppState.saving || whatsAppState.loading} className="rounded-lg bg-[#087e78] px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#066c67] focus:outline-none focus:ring-2 focus:ring-[#087e78]/30 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60">
                        {whatsAppState.saving ? 'Saving settings…' : 'Save WhatsApp settings'}
                      </button>
                      <button type="button" disabled={!whatsAppSettings?.configured || whatsAppState.saving || whatsAppState.testing} onClick={() => void testWhatsApp()} className="rounded-lg border border-[#b7cbc3] bg-[#fffefa] px-5 py-2.5 text-sm font-bold text-[#245b55] transition hover:bg-[#f0f6f2] focus:outline-none focus:ring-2 focus:ring-[#087e78]/20 disabled:cursor-not-allowed disabled:opacity-50">
                        {whatsAppState.testing ? 'Verifying connection…' : 'Test saved connection'}
                      </button>
                      <p className="self-center text-xs text-[#71847f]">Verification checks the API connection; it does not send a message.</p>
                    </div>
                  </form>
                )}
              </div>
            ) : (
              <div>
                <div className="mb-6 flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                  <div>
                    <h3 className="text-lg font-bold text-[#183b3b]">Email delivery via SMTP</h3>
                    <p className="mt-1 max-w-2xl text-sm leading-6 text-[#647b75]">Configure the mailbox used for affiliate, order, and website submission email delivery.</p>
                  </div>
                  <ProviderStatus settings={smtpSettings} />
                </div>
                <Feedback state={smtpState} />
                {smtpState.loading ? (
                  <div className="mt-7"><LoadingPanel /></div>
                ) : smtpState.error && !smtpSettings ? (
                  <div className="mt-6 rounded-xl border border-[#e5e9e5] bg-[#f8faf7] p-5">
                    <p className="text-sm text-[#5c716d]">Your saved configuration was not changed. Try loading the settings again.</p>
                    <button type="button" onClick={() => void loadSmtp()} className="mt-4 rounded-lg border border-[#9db8b0] px-4 py-2 text-sm font-bold text-[#245b55] hover:bg-[#edf5f1]">Retry loading</button>
                  </div>
                ) : (
                  <form onSubmit={saveSmtp} className="mt-6 grid gap-x-5 gap-y-5 sm:grid-cols-2">
                    <label className="block text-sm font-semibold text-[#385651]">
                      SMTP server
                      <input className={fieldClass} required maxLength={253} autoComplete="url" placeholder="mail.example.co.za" value={smtpForm.host} onChange={(event) => setSmtpForm({ ...smtpForm, host: event.target.value })} />
                    </label>
                    <label className="block text-sm font-semibold text-[#385651]">
                      Port
                      <input className={fieldClass} required type="number" min="1" max="65535" step="1" inputMode="numeric" value={smtpForm.port} onChange={(event) => setSmtpForm({ ...smtpForm, port: event.target.value })} />
                    </label>
                    <label className="block text-sm font-semibold text-[#385651]">
                      Connection security
                      <select className={fieldClass} value={smtpForm.secure ? 'ssl' : 'starttls'} onChange={(event) => setSmtpForm({ ...smtpForm, secure: event.target.value === 'ssl' })}>
                        <option value="starttls">STARTTLS (commonly port 587)</option>
                        <option value="ssl">TLS/SSL (commonly port 465)</option>
                      </select>
                    </label>
                    <label className="block text-sm font-semibold text-[#385651]">
                      SMTP username
                      <input className={fieldClass} required maxLength={254} autoComplete="username" value={smtpForm.username} onChange={(event) => setSmtpForm({ ...smtpForm, username: event.target.value })} />
                    </label>
                    <label className="block text-sm font-semibold text-[#385651]">
                      Sender email address
                      <input className={fieldClass} type="email" maxLength={254} autoComplete="email" placeholder="Defaults to SMTP username" value={smtpForm.fromEmail} onChange={(event) => setSmtpForm({ ...smtpForm, fromEmail: event.target.value })} />
                    </label>
                    <label className="block text-sm font-semibold text-[#385651]">
                      SMTP password
                      <input className={fieldClass} type="password" autoComplete="new-password" required={!smtpSettings?.passwordSaved} maxLength={512} placeholder={smtpSettings?.passwordSaved ? 'Saved password is protected' : 'Enter the mailbox or app password'} value={smtpForm.password} onChange={(event) => setSmtpForm({ ...smtpForm, password: event.target.value })} aria-describedby="smtp-password-help" />
                      <span id="smtp-password-help" className="mt-1.5 block text-xs font-normal text-[#71847f]">
                        {smtpSettings?.passwordSaved ? 'Leave blank to keep the saved password. Passwords are never shown again.' : 'Enter the mailbox or app password; it will not be displayed again.'}
                      </span>
                    </label>
                    <label className="block text-sm font-semibold text-[#385651] sm:col-span-2">
                      Submission recipient email addresses
                      <textarea className={`${fieldClass} min-h-28 resize-y`} rows={4} maxLength={6000} required placeholder={'info@iptone.co.za\nadmin@iptone.co.za'} value={smtpForm.submissionRecipients} onChange={(event) => setSmtpForm({ ...smtpForm, submissionRecipients: event.target.value })} aria-describedby="smtp-recipients-help" />
                      <span id="smtp-recipients-help" className="mt-1.5 block text-xs font-normal leading-5 text-[#71847f]">
                        One address per line, or separate addresses with commas. These inboxes receive website submissions, affiliate sign-ups, and order notices.
                      </span>
                    </label>
                    <div className="mt-1 flex flex-wrap gap-3 border-t border-[#e5ece7] pt-5 sm:col-span-2">
                      <button type="submit" disabled={smtpState.saving || smtpState.loading} className="rounded-lg bg-[#087e78] px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#066c67] focus:outline-none focus:ring-2 focus:ring-[#087e78]/30 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60">
                        {smtpState.saving ? 'Saving settings…' : 'Save SMTP settings'}
                      </button>
                      <button type="button" disabled={!smtpSettings?.configured || smtpState.saving || smtpState.testing} onClick={() => void testSmtp()} className="rounded-lg border border-[#b7cbc3] bg-[#fffefa] px-5 py-2.5 text-sm font-bold text-[#245b55] transition hover:bg-[#f0f6f2] focus:outline-none focus:ring-2 focus:ring-[#087e78]/20 disabled:cursor-not-allowed disabled:opacity-50">
                        {smtpState.testing ? 'Verifying connection…' : 'Test saved connection'}
                      </button>
                      <p className="self-center text-xs text-[#71847f]">This verifies SMTP connectivity. No email is sent.</p>
                    </div>
                  </form>
                )}
              </div>
            )}
          </div>
        </section>

        <footer className="mt-5 flex flex-col gap-2 px-1 text-xs leading-5 text-[#70837d] sm:flex-row sm:items-center sm:justify-between">
          <span>Changes are applied to future deliveries.</span>
          <span>Secrets are never returned to this page after saving.</span>
        </footer>
    </div>
  );
}
