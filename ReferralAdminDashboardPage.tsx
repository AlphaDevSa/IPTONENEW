import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { BankDetails, ReferralApiError, ReferralCommission, ReferralCommissionSaveResult, ReferralCommissionStatusHistory, ReferralProfile, ReferralServiceCommissionRate, commissionReference, dateLabel, referralApi, zar } from './referralApi';
import { affiliateCommissionServiceLabel, affiliateCommissionServices, affiliateLandingPages, affiliateTrackedUrl } from './affiliateLandingPages';
import { TelephoneInput } from './components/TelephoneInput';
import { getTelephoneValidationError } from './telephoneValidation';
import { useAuth } from './AuthContext';
import OrderEmailTemplateManager from './OrderEmailTemplateManager';
import WebsiteEmailTemplateManager from './WebsiteEmailTemplateManager';
import AdminFormSubmissions from './AdminFormSubmissions';
import AffiliateEmailTemplateManager from './AffiliateEmailTemplateManager';
import KeywordExplorerPanel from './components/KeywordExplorerPanel';
import AdminMembersManager from './AdminMembersManager';
import AdminCustomerApplications from './AdminCustomerApplications';
import AdminAffiliateOrders from './AdminAffiliateOrders';

interface AdminData {
  referrals: (ReferralProfile & {
    clicks: number;
    leads: number;
    outstanding_cents: number | string;
    paid_cents: number | string;
  })[];
  commissions: ReferralCommission[];
}

interface SmtpSettingsData {
  configured: boolean;
  source: 'admin' | 'environment' | 'none';
  host: string;
  port: number;
  secure: boolean;
  username: string;
  fromEmail: string;
  passwordSaved: boolean;
  submissionRecipients: string[];
}

const newSmtpForm = { host: '', port: '587', secure: false, username: '', fromEmail: '', password: '', submissionRecipients: '' };
const inputStyle = 'w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100';
const buttonStyle = 'rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-50';
const commissionSaveAttemptStorageKey = 'ipt-one:admin:commission-save-attempt';
const adminNavigation = [
  { label: 'Admin Dashboard', path: '/admin', description: 'Admin overview at a glance' },
  { label: 'Referral Profiles', path: '/admin/profiles', description: 'Affiliate accounts and rates' },
  { label: 'Commissions', path: '/admin/commissions', description: 'Add and review payouts' },
  { label: 'Affiliate Emails', path: '/admin/affiliate-emails', description: 'Welcome and reusable templates' },
  { label: 'Order Emails', path: '/admin/order-emails', description: 'Sales and customer messages' },
  { label: 'Website Emails', path: '/admin/website-emails', description: 'Coverage, contact, and service enquiry messages' },
  { label: 'Form Submissions', path: '/admin/submissions', description: 'Orders and website enquiries' },
  { label: 'Customer Applications', path: '/admin/customer-applications', description: 'Private customer details and documents' },
  { label: 'SMTP Settings', path: '/admin/smtp-settings', description: 'Email delivery configuration' },
  { label: 'Keyword Explorer', path: '/admin/keyword-explorer', description: 'Organise search phrases and page mappings' },
  { label: 'Admin Members', path: '/admin/members', description: 'Manage administrator access' },
];

const zarInputToCents = (value: string): number | null => {
  const trimmed = value.trim();
  if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(trimmed)) return null;
  const [whole, fraction = ''] = trimmed.split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(cents) && cents > 0 && cents <= 100_000_000 ? cents : null;
};

const commissionFingerprint = async (userId: string, form: {
  profileId: string;
  calculationMode: 'sale' | 'manual';
  servicePath: string;
  saleAmount: string;
  amount: string;
  description: string;
}) => {
  const data = new TextEncoder().encode(JSON.stringify({ userId, form }));
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
};

const ReferralAdminDashboardPage: React.FC = () => {
  const { isLoaded, user, logout } = useAuth();
  const isSignedIn = Boolean(user);
  const location = useLocation();
  const navigate = useNavigate();
  const [data, setData] = useState<AdminData>({ referrals: [], commissions: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [expandedCommissionHistory, setExpandedCommissionHistory] = useState<Record<number, boolean>>({});
  const [commissionHistory, setCommissionHistory] = useState<Record<number, {
    loading: boolean;
    entries: ReferralCommissionStatusHistory[];
    error: string;
  }>>({});
  const [commissionReasons, setCommissionReasons] = useState<Record<number, string>>({});
  const [staleCommissionStatuses, setStaleCommissionStatuses] = useState<Record<number, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [smtpConfigured, setSmtpConfigured] = useState(false);
  const [smtpSettings, setSmtpSettings] = useState<SmtpSettingsData | null>(null);
  const [smtpForm, setSmtpForm] = useState(newSmtpForm);
  const [smtpSaving, setSmtpSaving] = useState(false);
  const [smtpTesting, setSmtpTesting] = useState(false);
  const [smtpError, setSmtpError] = useState('');
  const [smtpNotice, setSmtpNotice] = useState('');
  const smtpFormTouched = useRef(false);
  const [form, setForm] = useState({
    profileId: '',
    calculationMode: 'sale' as 'sale' | 'manual',
    servicePath: '',
    saleAmount: '',
    amount: '',
    description: '',
  });
  const commissionSaveAttempt = useRef<{ fingerprint: string; idempotencyKey: string } | null>(null);
  const [selectedProfile, setSelectedProfile] = useState<ReferralProfile | null>(null);
  const [bankDetails, setBankDetails] = useState<BankDetails | null>(null);
  const [resetLink, setResetLink] = useState('');
  const [resetLinkExpiry, setResetLinkExpiry] = useState('');
  const [passwordForm, setPasswordForm] = useState({ password: '', confirmPassword: '' });
  const [passwordError, setPasswordError] = useState('');
  const [passwordMessage, setPasswordMessage] = useState('');
  const [profileEdit, setProfileEdit] = useState({
    displayName: '', companyName: '', phone: '', commissionPercent: '0', isActive: true,
  });
  const [serviceRates, setServiceRates] = useState<ReferralServiceCommissionRate[]>([]);
  const [serviceRatesError, setServiceRatesError] = useState('');
  const [serviceRateSaving, setServiceRateSaving] = useState(false);
  const [serviceRateProfileId, setServiceRateProfileId] = useState('');
  const [serviceRatePath, setServiceRatePath] = useState<string>(affiliateCommissionServices[0]?.path || '');
  const [serviceRatePercent, setServiceRatePercent] = useState('');
  const [trackedLinkProfileId, setTrackedLinkProfileId] = useState('');
  const [linkCopiedPath, setLinkCopiedPath] = useState('');

  useEffect(() => {
    const existingRate = serviceRates.find((rate) => (
      String(rate.profile_id) === serviceRateProfileId && rate.service_path === serviceRatePath
    ));
    setServiceRatePercent(existingRate ? String(existingRate.commission_percent) : '');
  }, [serviceRates, serviceRateProfileId, serviceRatePath]);

  const updateSmtpForm = (changes: Partial<typeof newSmtpForm>) => {
    smtpFormTouched.current = true;
    setSmtpForm((current) => ({ ...current, ...changes }));
  };

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    setSmtpError('');
    let dashboardRefreshed = false;
    const smtpRequest = referralApi<SmtpSettingsData>('/api/admin/smtp-settings')
      .then((smtpData) => {
        setSmtpConfigured(smtpData.configured);
        setSmtpSettings(smtpData);
        if (!smtpFormTouched.current) {
          setSmtpForm({
            host: smtpData.host,
            port: String(smtpData.port),
            secure: smtpData.secure,
            username: smtpData.username,
            fromEmail: smtpData.fromEmail,
            password: '',
            submissionRecipients: (smtpData.submissionRecipients || []).join('\n'),
          });
        }
      })
      .catch((err) => setSmtpError(err instanceof Error ? err.message : 'Unable to load SMTP settings.'));
    const serviceRatesRequest = referralApi<{ serviceRates: ReferralServiceCommissionRate[] }>('/api/admin/referral-service-rates')
      .then((result) => {
        setServiceRates(result.serviceRates || []);
        setServiceRatesError('');
      })
      .catch((err) => setServiceRatesError(err instanceof Error ? err.message : 'Unable to load service commission rates.'));
    try {
      const result = await referralApi<AdminData>('/api/admin/referrals');
      setData(result);
      dashboardRefreshed = true;
      const firstProfileId = result.referrals[0]?.id ? String(result.referrals[0].id) : '';
      setServiceRateProfileId((current) => current || firstProfileId);
      setTrackedLinkProfileId((current) => current || firstProfileId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load referral records.');
    } finally {
      setLoading(false);
    }
    await Promise.all([smtpRequest, serviceRatesRequest]);
    return dashboardRefreshed;
  }, []);

  const saveSmtpSettings = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSmtpSaving(true);
    setSmtpError('');
    setSmtpNotice('');
    try {
      const result = await referralApi<SmtpSettingsData>('/api/admin/smtp-settings', {
        method: 'PUT',
        body: JSON.stringify({
          ...smtpForm,
          port: Number(smtpForm.port),
          submissionRecipients: smtpForm.submissionRecipients.split(/[\n,;]+/).map((email) => email.trim()).filter(Boolean),
        }),
      });
      setSmtpConfigured(result.configured);
      setSmtpSettings(result);
      setSmtpForm({
        host: result.host,
        port: String(result.port),
        secure: result.secure,
        username: result.username,
        fromEmail: result.fromEmail,
        password: '',
        submissionRecipients: (result.submissionRecipients || []).join('\n'),
      });
      smtpFormTouched.current = false;
      setSmtpNotice('SMTP settings and submission recipients saved securely. Test the connection before relying on email delivery.');
    } catch (err) {
      setSmtpError(err instanceof Error ? err.message : 'Unable to save SMTP settings.');
    } finally {
      setSmtpSaving(false);
    }
  };

  const testSmtpConnection = async () => {
    setSmtpTesting(true);
    setSmtpError('');
    setSmtpNotice('');
    try {
      await referralApi('/api/admin/smtp-settings/test', { method: 'POST' });
      setSmtpNotice('SMTP connection verified. No test email was sent.');
    } catch (err) {
      setSmtpError(err instanceof Error ? err.message : 'SMTP connection test failed.');
    } finally {
      setSmtpTesting(false);
    }
  };

  useEffect(() => {
    if (isSignedIn) void refresh();
    else if (isLoaded) setLoading(false);
  }, [isLoaded, isSignedIn, user?.id, refresh]);

  const addCommission = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const fingerprint = await commissionFingerprint(user?.id || '', form);
      let attempt = commissionSaveAttempt.current?.fingerprint === fingerprint
        ? commissionSaveAttempt.current
        : null;
      if (!attempt) {
        const savedAttempt = localStorage.getItem(commissionSaveAttemptStorageKey);
        if (savedAttempt) {
          try {
            const parsed = JSON.parse(savedAttempt) as Partial<{ fingerprint: string; idempotencyKey: string }>;
            if (parsed.fingerprint === fingerprint && typeof parsed.idempotencyKey === 'string') {
              attempt = { fingerprint, idempotencyKey: parsed.idempotencyKey };
            }
          } catch {
            localStorage.removeItem(commissionSaveAttemptStorageKey);
          }
        }
      }
      if (!attempt) attempt = { fingerprint, idempotencyKey: crypto.randomUUID() };
      commissionSaveAttempt.current = attempt;
      localStorage.setItem(commissionSaveAttemptStorageKey, JSON.stringify(attempt));

      const result = await referralApi<ReferralCommissionSaveResult>('/api/admin/commissions', {
        method: 'POST',
        body: JSON.stringify({ ...form, profileId: Number(form.profileId), idempotencyKey: attempt.idempotencyKey }),
      });
      localStorage.removeItem(commissionSaveAttemptStorageKey);
      commissionSaveAttempt.current = null;
      setForm({ profileId: '', calculationMode: 'sale', servicePath: '', saleAmount: '', amount: '', description: '' });
      const referenceMessage = Number.isSafeInteger(result.commissionId) && Number(result.commissionId) > 0
        ? ` Reference: ${commissionReference(Number(result.commissionId))}.`
        : '';
      setNotice(result.duplicate
        ? `This commission was already saved. No duplicate was added.${referenceMessage}`
        : `Commission added to the referral account.${referenceMessage}`);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add commission.');
    } finally {
      setSaving(false);
    }
  };

  const saveServiceRate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!serviceRateProfileId || !serviceRatePath) return;
    setServiceRateSaving(true);
    setError('');
    setNotice('');
    try {
      const result = await referralApi<{ serviceRate: ReferralServiceCommissionRate }>(
        `/api/admin/referrals/${serviceRateProfileId}/service-rates`,
        {
          method: 'PUT',
          body: JSON.stringify({ servicePath: serviceRatePath, commissionPercent: serviceRatePercent }),
        },
      );
      setServiceRates((current) => [
        ...current.filter((rate) => !(String(rate.profile_id) === serviceRateProfileId && rate.service_path === serviceRatePath)),
        result.serviceRate,
      ]);
      setNotice(`${affiliateCommissionServiceLabel(serviceRatePath)} rate saved for ${data.referrals.find((profile) => String(profile.id) === serviceRateProfileId)?.display_name || 'the referral profile'}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save the service commission rate.');
    } finally {
      setServiceRateSaving(false);
    }
  };

  const removeServiceRate = async (rate: ReferralServiceCommissionRate) => {
    setServiceRateSaving(true);
    setError('');
    setNotice('');
    try {
      await referralApi(`/api/admin/referrals/${rate.profile_id}/service-rates`, {
        method: 'PUT',
        body: JSON.stringify({ servicePath: rate.service_path, commissionPercent: null }),
      });
      setServiceRates((current) => current.filter((item) => (
        !(item.profile_id === rate.profile_id && item.service_path === rate.service_path)
      )));
      setNotice(`${affiliateCommissionServiceLabel(rate.service_path)} now uses the affiliate-wide fallback rate.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove the service rate.');
    } finally {
      setServiceRateSaving(false);
    }
  };

  const copyTrackedLink = async (path: string, referralCode: string) => {
    const url = affiliateTrackedUrl(path, referralCode);
    try {
      await navigator.clipboard.writeText(url);
      setLinkCopiedPath(path);
      setNotice(`${affiliateLandingPages.find((page) => page.path === path)?.label || 'Tracked link'} copied.`);
    } catch {
      setError('Clipboard access is unavailable. Copy the link from its field.');
    }
  };

  const updateCommission = async (item: ReferralCommission, status: ReferralCommission['status'], reason: string) => {
    if (status === 'paid' && !window.confirm(
      `Mark ${zar(item.amount_cents)} for ${item.display_name || 'this referral partner'} as paid? This will update paid commission totals.`,
    )) return;
    setError('');
    try {
      await referralApi(`/api/admin/commissions/${item.id}`, {
        method: 'PATCH', body: JSON.stringify({ status, expectedStatus: item.status, reason }),
      });
      setCommissionReasons((current) => ({ ...current, [item.id]: '' }));
      setNotice(`Commission marked ${status}.`);
      await refresh();
      if (expandedCommissionHistory[item.id]) {
        setCommissionHistory((current) => ({
          ...current,
          [item.id]: { loading: true, entries: [], error: '' },
        }));
        try {
          const result = await referralApi<{ history: ReferralCommissionStatusHistory[] }>(
            `/api/admin/commissions/${item.id}/status-history`,
          );
          setCommissionHistory((current) => ({
            ...current,
            [item.id]: { loading: false, entries: result.history, error: '' },
          }));
        } catch (historyError) {
          setCommissionHistory((current) => ({
            ...current,
            [item.id]: {
              loading: false,
              entries: [],
              error: historyError instanceof Error ? historyError.message : 'Unable to load commission history.',
            },
          }));
        }
      } else {
        setCommissionHistory((current) => {
          const next = { ...current };
          delete next[item.id];
          return next;
        });
      }
    } catch (err) {
      if (
        err instanceof ReferralApiError
        && err.status === 409
        && ['pending', 'approved', 'paid'].includes(String(err.payload.currentStatus))
      ) {
        const currentStatus = err.payload.currentStatus as ReferralCommission['status'];
        setData((current) => ({
          ...current,
          commissions: current.commissions.map((commission) => (
            commission.id === item.id ? { ...commission, status: currentStatus } : commission
          )),
        }));
        setStaleCommissionStatuses((current) => ({ ...current, [item.id]: true }));
        setError('');
        setNotice(`Commission #${item.id} is now ${currentStatus}. Refresh the dashboard before updating it again.`);
        return;
      }
      setError(err instanceof Error ? err.message : 'Unable to update commission.');
    }
  };

  const toggleCommissionHistory = async (commissionId: number) => {
    const isExpanded = Boolean(expandedCommissionHistory[commissionId]);
    setExpandedCommissionHistory((current) => ({ ...current, [commissionId]: !isExpanded }));
    const cachedHistory = commissionHistory[commissionId];
    if (isExpanded || (cachedHistory && !cachedHistory.error)) return;
    setCommissionHistory((current) => ({
      ...current,
      [commissionId]: { loading: true, entries: [], error: '' },
    }));
    try {
      const result = await referralApi<{ history: ReferralCommissionStatusHistory[] }>(
        `/api/admin/commissions/${commissionId}/status-history`,
      );
      setCommissionHistory((current) => ({
        ...current,
        [commissionId]: { loading: false, entries: result.history, error: '' },
      }));
    } catch (err) {
      setCommissionHistory((current) => ({
        ...current,
        [commissionId]: {
          loading: false,
          entries: [],
          error: err instanceof Error ? err.message : 'Unable to load commission history.',
        },
      }));
    }
  };

  const editProfile = (profile: ReferralProfile & { clicks: number; leads: number }) => {
    setSelectedProfile(profile);
    setBankDetails(null);
    setResetLink('');
    setResetLinkExpiry('');
    setPasswordForm({ password: '', confirmPassword: '' });
    setPasswordError('');
    setPasswordMessage('');
    setProfileEdit({
      displayName: profile.display_name,
      companyName: profile.company_name || '',
      phone: profile.phone || '',
      commissionPercent: String(profile.commission_percent ?? 0),
      isActive: profile.is_active,
    });
  };

  const saveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedProfile) return;
    const telephoneError = getTelephoneValidationError(profileEdit.phone, 'Phone number');
    if (telephoneError) {
      setError(telephoneError);
      return;
    }
    setSaving(true);
    setError('');
    try {
      await referralApi(`/api/admin/referrals/${selectedProfile.id}`, {
        method: 'PATCH', body: JSON.stringify(profileEdit),
      });
      setNotice('Referral profile updated.');
      setSelectedProfile(null);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update profile.');
    } finally {
      setSaving(false);
    }
  };

  const viewBankDetails = async () => {
    if (!selectedProfile) return;
    setError('');
    try {
      const response = await referralApi<{ bankDetails: BankDetails }>(`/api/admin/referrals/${selectedProfile.id}/bank-details`);
      setBankDetails(response.bankDetails);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to open payout details.');
    }
  };

  const createPasswordResetLink = async () => {
    if (!selectedProfile) return;
    setError('');
    setNotice('');
    try {
      const result = await referralApi<{ resetPath: string; expiresAt: string }>(
        `/api/admin/referrals/${selectedProfile.id}/password-reset-link`,
        { method: 'POST' },
      );
      setResetLink(new URL(result.resetPath, window.location.origin).toString());
      setResetLinkExpiry(result.expiresAt);
      setNotice('One-time password reset link created. Send it to the affiliate through a trusted channel.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create a password reset link.');
    }
  };

  const changeAffiliatePassword = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedProfile) return;
    setPasswordError('');
    setPasswordMessage('');
    if (passwordForm.password !== passwordForm.confirmPassword) {
      setPasswordError('The passwords do not match.');
      return;
    }
    if (passwordForm.password.length < 12 || passwordForm.password.length > 128) {
      setPasswordError('Use a password between 12 and 128 characters.');
      return;
    }

    setSaving(true);
    try {
      await referralApi(`/api/admin/referrals/${selectedProfile.id}/password`, {
        method: 'POST',
        body: JSON.stringify({ password: passwordForm.password }),
      });
      setPasswordForm({ password: '', confirmPassword: '' });
      setPasswordMessage('Password changed. All active sessions were signed out; share the new password securely.');
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : 'Unable to change the affiliate password.');
    } finally {
      setSaving(false);
    }
  };

  const copyResetLink = async () => {
    if (!resetLink) return;
    try {
      await navigator.clipboard.writeText(resetLink);
      setNotice('Password reset link copied. It expires after 30 minutes and works once.');
    } catch {
      setNotice('Copy the reset link from the field below and share it through a trusted channel.');
    }
  };

  const signOut = async () => {
    await logout();
    navigate('/', { replace: true });
  };

  if (!isLoaded) return <div className="min-h-screen bg-slate-50 px-4 py-24 text-center text-slate-600">Checking administrator access…</div>;
  if (!isSignedIn) {
    return <div className="min-h-screen bg-slate-50 px-4 py-24 text-center"><h1 className="text-3xl font-black text-slate-950">Admin sign in required</h1><Link className="mt-4 inline-block font-bold text-blue-700 underline" to="/sign-in">Sign in</Link></div>;
  }
  if (user?.role !== 'admin') {
    return <div className="min-h-screen bg-slate-50 px-4 py-24 text-center"><h1 className="text-3xl font-black text-slate-950">Administrator access required</h1><Link className="mt-4 inline-block font-bold text-blue-700 underline" to="/referral/dashboard">Open affiliate dashboard</Link></div>;
  }

  const totalOutstanding = data.referrals.reduce((sum, item) => sum + Number(item.outstanding_cents), 0);
  const totalPaid = data.referrals.reduce((sum, item) => sum + Number(item.paid_cents), 0);
  const totalClicks = data.referrals.reduce((sum, item) => sum + Number(item.clicks), 0);
  const selectedAffiliate = data.referrals.find((profile) => String(profile.id) === form.profileId);
  const selectedServiceOverride = serviceRates.find((rate) => (
    String(rate.profile_id) === form.profileId && rate.service_path === form.servicePath
  ));
  const selectedCommissionRate = Number(selectedServiceOverride?.commission_percent ?? selectedAffiliate?.commission_percent ?? 0);
  const selectedRateLabel = selectedServiceOverride ? 'Service-specific rate' : 'Affiliate-wide fallback rate';
  const saleAmountCents = zarInputToCents(form.saleAmount);
  const calculatedCommissionCents = saleAmountCents !== null && selectedCommissionRate > 0
    ? Math.round(saleAmountCents * Math.round(selectedCommissionRate * 100) / 10000)
    : null;
  const activePage = adminNavigation.find((item) => item.path === location.pathname) || adminNavigation[0];
  const isOverviewPage = activePage.label === 'Admin Dashboard';
  const isProfilesPage = activePage.label === 'Referral Profiles';
  const isCommissionsPage = activePage.label === 'Commissions';
  const isAffiliateEmailsPage = activePage.label === 'Affiliate Emails';
  const isOrderEmailsPage = activePage.label === 'Order Emails';
  const isWebsiteEmailsPage = activePage.label === 'Website Emails';
  const isFormSubmissionsPage = activePage.label === 'Form Submissions';
  const isCustomerApplicationsPage = activePage.label === 'Customer Applications';
  const isSmtpSettingsPage = activePage.label === 'SMTP Settings';
  const isKeywordExplorerPage = activePage.label === 'Keyword Explorer';
  const isAdminMembersPage = activePage.label === 'Admin Members';
  const trackedLinkProfile = data.referrals.find((profile) => String(profile.id) === trackedLinkProfileId);
  const selectedRateProfile = data.referrals.find((profile) => String(profile.id) === serviceRateProfileId);
  const profileServiceRates = serviceRates.filter((rate) => String(rate.profile_id) === serviceRateProfileId);

  return (
    <section className="min-h-screen bg-[#f3f6fb] text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1600px] flex-col gap-4 px-4 py-5 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-700 text-lg font-black text-white">IP</span>
            <div><p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">IPT One</p><p className="text-lg font-extrabold text-slate-950">Admin Dashboard</p></div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-2 hidden text-sm text-slate-500 sm:inline">{user?.email}</span>
            <button className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50" onClick={() => void refresh()}>Refresh</button>
            <button className={buttonStyle} onClick={() => void signOut()}>Sign out</button>
          </div>
        </div>
      </header>
      <div className="mx-auto grid grid-cols-1 max-w-[1600px] gap-6 px-4 py-5 sm:px-6 lg:grid-cols-[260px_minmax(0,1fr)] lg:px-8 lg:py-8">
        <aside className="h-fit rounded-2xl border border-slate-200 bg-white p-3 shadow-sm lg:sticky lg:top-6">
          <p className="px-3 pb-2 pt-2 text-xs font-bold uppercase tracking-wider text-slate-400">Manage</p>
          <nav aria-label="Admin sections" className="flex gap-2 overflow-x-auto lg:flex-col lg:overflow-visible">
            {adminNavigation.filter((item) => item.path !== '/admin/members' || user?.isPrimaryAdmin).map((item) => {
              const isActive = item.path === activePage.path;
              return <Link key={item.path} to={item.path} aria-current={isActive ? 'page' : undefined} className={`min-w-max rounded-xl px-3 py-3 transition-colors lg:min-w-0 ${isActive ? 'bg-blue-50 text-blue-800 ring-1 ring-inset ring-blue-100' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-950'}`}>
                <span className="block text-sm font-bold">{item.label}</span>
                <span className={`mt-0.5 hidden text-xs lg:block ${isActive ? 'text-blue-700' : 'text-slate-400'}`}>{item.description}</span>
              </Link>;
            })}
          </nav>
          <div className="mt-4 hidden rounded-xl bg-slate-50 p-3 lg:block"><p className="text-xs font-semibold text-slate-500">Signed in as</p><p className="mt-1 break-all text-sm font-bold text-slate-800">{user?.email}</p></div>
        </aside>
        <main className="min-w-0">
          <div className="mb-6">
            <p className="text-sm font-semibold text-blue-700">IPT One · Admin Dashboard</p>
            <h1 className="mt-1 text-3xl font-black tracking-tight text-slate-950">{activePage.label}</h1>
            <p className="mt-1 text-sm text-slate-500">{activePage.description}</p>
          </div>
        {error && <p role="alert" className="mt-6 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
        {notice && <p role="status" className="mt-6 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}
        {loading && <p role="status" className="mt-4 text-sm text-slate-500">Loading admin records…</p>}

        {isOverviewPage && <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {[
            ['Affiliate profiles', data.referrals.length],
            ['Awaiting approval', data.referrals.filter((profile) => !profile.is_active).length],
            ['Tracked link clicks', totalClicks],
            ['Outstanding commissions', zar(totalOutstanding)],
            ['Paid commissions', zar(totalPaid)],
          ].map(([label, value]) => <div key={label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-sm text-slate-500">{label}</p><p className="mt-3 text-2xl font-black text-slate-950">{value}</p></div>)}
        </div>}

        {isOverviewPage && <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {adminNavigation.slice(1).filter((item) => item.path !== '/admin/members' || user?.isPrimaryAdmin).map((item) => <Link key={item.path} to={item.path} className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-md">
            <span className="text-base font-extrabold text-slate-900 group-hover:text-blue-800">{item.label}</span>
            <p className="mt-2 text-sm text-slate-500">{item.description}</p>
            <span className="mt-4 inline-block text-sm font-bold text-blue-700">Open section →</span>
          </Link>)}
        </div>}

        {(isCommissionsPage || isProfilesPage) && <div className="mt-8 grid gap-6 lg:grid-cols-1">
          {isCommissionsPage && <form onSubmit={addCommission} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-xl font-extrabold text-slate-950">Add commission</h2>
            <p className="mt-2 text-sm text-slate-600">Calculate commission from a sale or record a manual adjustment.</p>
            <label className="mt-5 block text-sm font-semibold text-slate-700">Referral partner
              <select className={`${inputStyle} mt-2`} required value={form.profileId} onChange={(e) => setForm({ ...form, profileId: e.target.value })}>
                <option value="">{loading ? 'Loading affiliates…' : 'Choose a partner'}</option>
                {data.referrals.filter((profile) => profile.is_active).map((profile) => <option key={profile.id} value={profile.id}>{profile.display_name} · {profile.referral_code} · {Number(profile.commission_percent ?? 0).toFixed(2)}%</option>)}
              </select>
            </label>
            <fieldset className="mt-4">
              <legend className="text-sm font-semibold text-slate-700">Commission method</legend>
              <div className="mt-2 flex flex-wrap gap-4 text-sm text-slate-700">
                <label className="flex items-center gap-2">
                  <input type="radio" name="commission-method" checked={form.calculationMode === 'sale'} onChange={() => setForm({ ...form, calculationMode: 'sale' })} />
                  Calculate from sale
                </label>
                <label className="flex items-center gap-2">
                  <input type="radio" name="commission-method" checked={form.calculationMode === 'manual'} onChange={() => setForm({ ...form, calculationMode: 'manual' })} />
                  Manual adjustment
                </label>
              </div>
            </fieldset>
            {form.calculationMode === 'sale' ? (
              <>
                <label className="mt-4 block text-sm font-semibold text-slate-700">Service
                  <select
                    className={`${inputStyle} mt-2`}
                    required
                    value={form.servicePath}
                    onChange={(event) => setForm({ ...form, servicePath: event.target.value })}
                  >
                    <option value="">Choose a service</option>
                    {affiliateCommissionServices.map((service) => <option key={service.path} value={service.path}>{service.label}</option>)}
                  </select>
                </label>
                <label className="mt-4 block text-sm font-semibold text-slate-700">Commissionable sale amount (ZAR)
                  <input
                    className={`${inputStyle} mt-2`}
                    required
                    type="number"
                    min="0.01"
                    max="1000000"
                    step="0.01"
                    value={form.saleAmount}
                    onChange={(event) => setForm({ ...form, saleAmount: event.target.value })}
                  />
                </label>
                <div className="mt-3 rounded-xl bg-slate-50 p-3 text-sm">
                  {!selectedAffiliate
                    ? <p className="text-slate-600">Choose an affiliate to see the saved rate and commission calculation.</p>
                    : !form.servicePath
                      ? <p className="text-slate-600">Choose a service to use its saved rate or the affiliate-wide fallback.</p>
                    : selectedCommissionRate <= 0
                      ? <p className="text-amber-800">No active rate applies to this service. Set a rate for the service or affiliate, or use a manual adjustment.</p>
                      : (
                        <div className="flex flex-wrap justify-between gap-2">
                          <span className="text-slate-600">{selectedRateLabel}: <strong className="text-slate-900">{selectedCommissionRate.toFixed(2)}%</strong></span>
                          <span className="font-bold text-slate-900">Calculated: {calculatedCommissionCents === null ? '—' : zar(calculatedCommissionCents)}</span>
                        </div>
                      )}
                </div>
              </>
            ) : (
              <label className="mt-4 block text-sm font-semibold text-slate-700">Commission amount (ZAR)
                <input className={`${inputStyle} mt-2`} required type="number" min="0.01" max="1000000" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
              </label>
            )}
            <label className="mt-4 block text-sm font-semibold text-slate-700">Description
              <input className={`${inputStyle} mt-2`} required maxLength={240} placeholder="e.g. Fibre installation referral" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </label>
            <button disabled={saving || (form.calculationMode === 'sale' && (!selectedAffiliate || !form.servicePath || selectedCommissionRate <= 0 || saleAmountCents === null))} className={`${buttonStyle} mt-5`}>{saving ? 'Saving…' : 'Add commission'}</button>
          </form>}

          {isProfilesPage && <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-6 py-5"><h2 className="text-xl font-extrabold text-slate-950">Referral profiles</h2><p className="mt-1 text-sm text-slate-600">Edit partner details or pause/refuse new referral tracking.</p></div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-100 text-left text-sm">
                <thead className="bg-slate-50 text-slate-600"><tr><th className="px-4 py-3">Partner</th><th className="px-4 py-3">Link activity</th><th className="px-4 py-3">Unpaid</th><th className="px-4 py-3">Rate</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Action</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {!data.referrals.length && <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">No affiliate sign-ups yet.</td></tr>}
                  {data.referrals.map((profile) => <tr key={profile.id} className="align-top">
                    <td className="px-4 py-4"><p className="font-bold text-slate-900">{profile.display_name}</p><p className="text-xs text-slate-500">{profile.email}</p><p className="mt-1 text-xs text-blue-700">{profile.referral_code}</p></td>
                    <td className="px-4 py-4 text-slate-700">{profile.clicks} clicks · {profile.leads} enquiries</td>
                    <td className="px-4 py-4 font-semibold">{zar(profile.outstanding_cents)}</td>
                    <td className="px-4 py-4 font-semibold text-slate-700">{Number(profile.commission_percent ?? 0).toFixed(2)}%</td>
                    <td className="px-4 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${profile.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}`}>{profile.is_active ? 'Active' : 'Paused'}</span></td>
                    <td className="px-4 py-4"><button className="font-bold text-blue-700 underline" onClick={() => editProfile(profile)}>Manage</button></td>
                  </tr>)}
                </tbody>
              </table>
            </div>
          </section>}
        </div>}

        {isCommissionsPage && <div className="mt-8 grid gap-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-xl font-extrabold text-slate-950">Tracked links for every page</h2>
            <p className="mt-2 text-sm text-slate-600">Choose a referral profile to generate links for every supported destination. Each link keeps the existing referral code.</p>
            <label className="mt-5 block max-w-xl text-sm font-semibold text-slate-700">Referral profile
              <select
                className={`${inputStyle} mt-2`}
                value={trackedLinkProfileId}
                onChange={(event) => setTrackedLinkProfileId(event.target.value)}
              >
                <option value="">Choose a referral profile</option>
                {data.referrals.map((profile) => <option key={profile.id} value={profile.id}>{profile.display_name} · {profile.referral_code}{profile.is_active ? '' : ' · Paused'}</option>)}
              </select>
            </label>
            {trackedLinkProfile && !trackedLinkProfile.is_active && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">This profile is paused, so its links will not record referral activity until the profile is activated.</p>}
            {trackedLinkProfile && <div className="mt-5 overflow-x-auto rounded-xl border border-slate-200">
              <table className="min-w-full divide-y divide-slate-100 text-left text-sm">
                <thead className="bg-slate-50 text-slate-600"><tr><th className="px-4 py-3">Destination</th><th className="px-4 py-3">Tracked link</th><th className="px-4 py-3">Copy</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {affiliateLandingPages.map((page) => <tr key={page.path}>
                    <td className="whitespace-nowrap px-4 py-3"><span className="font-semibold text-slate-900">{page.label}</span><span className="ml-2 text-xs text-slate-500">{page.path}</span></td>
                    <td className="min-w-[300px] px-4 py-3"><input aria-label={`Tracked link: ${page.label}`} className={inputStyle} readOnly value={affiliateTrackedUrl(page.path, trackedLinkProfile.referral_code)} /></td>
                    <td className="px-4 py-3"><button type="button" className="font-bold text-blue-700 underline" onClick={() => void copyTrackedLink(page.path, trackedLinkProfile.referral_code)}>{linkCopiedPath === page.path ? 'Copied' : `Copy ${page.label} link`}</button></td>
                  </tr>)}
                </tbody>
              </table>
            </div>}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-xl font-extrabold text-slate-950">Service commission rates</h2>
            <p className="mt-2 text-sm text-slate-600">Set a percentage for a specific referral profile and service. Services without an override use the profile’s affiliate-wide rate.</p>
            {serviceRatesError && <p role="alert" className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">{serviceRatesError}</p>}
            <form onSubmit={saveServiceRate} className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <label className="block text-sm font-semibold text-slate-700">Referral profile
                <select className={`${inputStyle} mt-2`} required value={serviceRateProfileId} onChange={(event) => setServiceRateProfileId(event.target.value)}>
                  <option value="">Choose a profile</option>
                  {data.referrals.map((profile) => <option key={profile.id} value={profile.id}>{profile.display_name}</option>)}
                </select>
              </label>
              <label className="block text-sm font-semibold text-slate-700">Service
                <select className={`${inputStyle} mt-2`} required value={serviceRatePath} onChange={(event) => setServiceRatePath(event.target.value)}>
                  {affiliateCommissionServices.map((service) => <option key={service.path} value={service.path}>{service.label}</option>)}
                </select>
              </label>
              <label className="block text-sm font-semibold text-slate-700">Commission rate (%)
                <input className={`${inputStyle} mt-2`} required type="number" min="0" max="100" step="0.01" value={serviceRatePercent} onChange={(event) => setServiceRatePercent(event.target.value)} />
              </label>
              <div className="flex flex-col justify-end gap-2">
                <p className="text-xs text-slate-500">{selectedRateProfile ? `Affiliate-wide fallback: ${Number(selectedRateProfile.commission_percent ?? 0).toFixed(2)}%` : 'Choose a profile to view its fallback rate.'}</p>
                <button type="submit" disabled={serviceRateSaving || !serviceRateProfileId} className={buttonStyle}>{serviceRateSaving ? 'Saving…' : 'Save service rate'}</button>
              </div>
            </form>
            <div className="mt-5 overflow-x-auto rounded-xl border border-slate-200">
              <table className="min-w-full divide-y divide-slate-100 text-left text-sm">
                <thead className="bg-slate-50 text-slate-600"><tr><th className="px-4 py-3">Service override</th><th className="px-4 py-3">Rate</th><th className="px-4 py-3">Action</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {!profileServiceRates.length && <tr><td colSpan={3} className="px-4 py-5 text-slate-500">{serviceRateProfileId ? 'No service-specific rates. Sale commissions use the affiliate-wide fallback.' : 'Choose a referral profile to manage service rates.'}</td></tr>}
                  {profileServiceRates.map((rate) => <tr key={rate.service_path}>
                    <td className="px-4 py-3 font-semibold text-slate-900">{affiliateCommissionServiceLabel(rate.service_path)}</td>
                    <td className="px-4 py-3">{Number(rate.commission_percent).toFixed(2)}%</td>
                    <td className="px-4 py-3"><button type="button" disabled={serviceRateSaving} className="font-bold text-blue-700 underline disabled:opacity-50" onClick={() => void removeServiceRate(rate)}>Remove override</button></td>
                  </tr>)}
                </tbody>
              </table>
            </div>
          </section>
        </div>}

        {isCommissionsPage && <div className="mt-8">
          <AdminAffiliateOrders onCommissionCreated={() => { void refresh(); }} />
        </div>}

        {isCommissionsPage && <section className="mt-8 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 px-6 py-5"><h2 className="text-xl font-extrabold text-slate-950">Commission ledger</h2><p className="mt-1 text-sm text-slate-600">Update each entry as it is approved or paid.</p></div>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100 text-left text-sm">
              <thead className="bg-slate-50 text-slate-600"><tr><th className="px-4 py-3">Partner</th><th className="px-4 py-3">Commission</th><th className="px-4 py-3">Amount</th><th className="px-4 py-3">Added</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Update</th><th className="px-4 py-3">History</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {!data.commissions.length && <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-500">No commissions have been entered.</td></tr>}
                {data.commissions.map((item) => {
                  const nextStatus: ReferralCommission['status'] = item.status === 'pending' ? 'approved' : item.status === 'approved' ? 'paid' : 'pending';
                  const statusIsStale = staleCommissionStatuses[item.id];
                  return <React.Fragment key={item.id}>
                  <tr>
                    <td className="px-4 py-4"><p className="font-bold">{item.display_name}</p><p className="text-xs text-slate-500">{item.referral_code}</p><p className="mt-1 break-all text-xs font-semibold text-slate-600 sm:hidden">Ref: {commissionReference(item.id)}</p></td>
                    <td className="px-4 py-4">
                      <p>{item.description}</p>
                      <p className="mt-1 break-all text-xs font-semibold text-slate-600">Reference: {commissionReference(item.id)}</p>
                      {item.service_path && <p className="mt-1 text-xs font-semibold text-slate-600">Service: {affiliateCommissionServiceLabel(item.service_path)}</p>}
                      {item.sale_amount_cents != null && item.commission_rate_percent != null && <p className="mt-1 text-xs text-slate-500">Sale {zar(item.sale_amount_cents)} × {Number(item.commission_rate_percent).toFixed(2)}%</p>}
                      {item.customer_name && <p className="mt-1 text-xs font-semibold text-slate-700">Customer: {item.customer_name}</p>}
                      {item.order_reference && <p className="mt-1 text-xs font-semibold text-slate-700">Order: {item.order_reference}</p>}
                    </td><td className="px-4 py-4 font-bold">{zar(item.amount_cents)}</td><td className="px-4 py-4">{dateLabel(item.created_at)}</td>
                    <td className="px-4 py-4"><span className="font-bold capitalize">{item.status}</span></td>
                    <td className="min-w-56 px-4 py-4">
                      {statusIsStale && <div className="mb-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900" role="alert">
                        <p>This commission is now <strong className="capitalize">{item.status}</strong>. Refresh before trying again.</p>
                        <button
                          className="mt-1 font-bold underline"
                          onClick={() => {
                            void refresh().then((refreshed) => {
                              if (!refreshed) return;
                              setStaleCommissionStatuses((current) => {
                                const next = { ...current };
                                delete next[item.id];
                                return next;
                              });
                            });
                          }}
                        >Refresh dashboard</button>
                      </div>}
                      <label className="block text-xs font-semibold text-slate-600">
                        Reason (optional)
                        <textarea
                          aria-label={`Reason for commission #${item.id} status update`}
                          className={`${inputStyle} mt-1`}
                          maxLength={300}
                          rows={2}
                          placeholder="Add context for this update"
                          value={commissionReasons[item.id] || ''}
                          onChange={(event) => setCommissionReasons((current) => ({ ...current, [item.id]: event.target.value }))}
                        />
                      </label>
                      <button disabled={saving || statusIsStale} className="mt-2 font-bold text-blue-700 underline disabled:opacity-50" onClick={() => void updateCommission(item, nextStatus, commissionReasons[item.id] || '')}>Mark {nextStatus}</button>
                    </td>
                    <td className="px-4 py-4"><button className="font-bold text-blue-700 underline" aria-expanded={Boolean(expandedCommissionHistory[item.id])} onClick={(event) => {
                      if (!expandedCommissionHistory[item.id] && window.matchMedia('(max-width: 639px)').matches) {
                        const scroller = event.currentTarget.closest('table')?.parentElement;
                        if (scroller instanceof HTMLElement) scroller.scrollLeft = 0;
                      }
                      void toggleCommissionHistory(item.id);
                    }}>{expandedCommissionHistory[item.id] ? 'Hide history' : 'View history'}</button></td>
                  </tr>
                  {expandedCommissionHistory[item.id] && <tr>
                    <td colSpan={7} className="bg-slate-50 px-6 py-4">
                      <div className="w-[calc(100vw-6rem)] min-w-0 sm:w-auto">
                        <h3 className="break-words font-bold text-slate-900">Status history · Commission #{item.id}</h3>
                        <p className="mt-1 text-xs text-slate-500">Each saved update is listed, including repeated statuses.</p>
                        {commissionHistory[item.id]?.loading && <p className="mt-3 text-sm text-slate-600">Loading history…</p>}
                        {commissionHistory[item.id]?.error && <p role="alert" className="mt-3 text-sm text-red-700">{commissionHistory[item.id].error}</p>}
                        {!commissionHistory[item.id]?.loading && !commissionHistory[item.id]?.error && (
                          commissionHistory[item.id]?.entries.length
                            ? <ol className="mt-3 space-y-2">
                                {commissionHistory[item.id].entries.map((entry) => <li key={entry.id} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
                                  <span className="break-words font-semibold capitalize">Update #{entry.id}: {entry.previous_status} → {entry.new_status}</span>
                                  <span className="ml-2 text-slate-600">by {entry.changed_by_email}</span>
                                  <time className="ml-2 text-slate-500" dateTime={entry.changed_at}>{new Date(entry.changed_at).toLocaleString('en-ZA', { dateStyle: 'medium', timeStyle: 'short' })}</time>
                                  {entry.reason && <p className="mt-1 break-words whitespace-pre-wrap text-slate-700">Reason: {entry.reason}</p>}
                                </li>)}
                              </ol>
                            : <p className="mt-3 text-sm text-slate-600">No status updates recorded yet.</p>
                        )}
                      </div>
                    </td>
                  </tr>}
                  </React.Fragment>;
                })}
              </tbody>
            </table>
          </div>
        </section>}

        {isSmtpSettingsPage && <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
            <div>
              <h2 className="text-xl font-extrabold text-slate-950">Email delivery settings</h2>
              <p className="mt-2 text-sm text-slate-600">Configure the SMTP connection used to deliver affiliate and order emails.</p>
            </div>
          </div>
          {isSmtpSettingsPage && <div className="mt-5 rounded-xl border border-slate-200 p-4">
            <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
              <div>
                <h3 className="font-bold text-slate-900">SMTP delivery settings</h3>
                <p className="mt-1 text-xs text-slate-600">
                  {smtpSettings?.configured
                    ? smtpSettings.source === 'admin' ? 'Using administrator-saved settings.' : 'Using the SMTP_URL environment setting.'
                    : 'No SMTP connection is set up yet.'}
                </p>
              </div>
              <span className="text-xs text-slate-500">Passwords are encrypted and never shown again.</span>
            </div>
            {smtpError && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{smtpError}</p>}
            {smtpNotice && <p role="status" className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{smtpNotice}</p>}
            <form onSubmit={saveSmtpSettings} className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-semibold text-slate-700">SMTP server
                <input className={`${inputStyle} mt-2`} required maxLength={253} placeholder="mail.example.co.za" value={smtpForm.host} onChange={(event) => updateSmtpForm({ host: event.target.value })} />
              </label>
              <label className="block text-sm font-semibold text-slate-700">Port
                <input className={`${inputStyle} mt-2`} required type="number" min="1" max="65535" step="1" value={smtpForm.port} onChange={(event) => updateSmtpForm({ port: event.target.value })} />
              </label>
              <label className="block text-sm font-semibold text-slate-700">Connection security
                <select
                  className={`${inputStyle} mt-2 bg-white text-slate-900`}
                  value={smtpForm.secure ? 'ssl' : 'starttls'}
                  onChange={(event) => updateSmtpForm({ secure: event.target.value === 'ssl' })}
                >
                  <option value="starttls">STARTTLS (commonly port 587)</option>
                  <option value="ssl">TLS/SSL (commonly port 465)</option>
                </select>
              </label>
              <label className="block text-sm font-semibold text-slate-700">SMTP username
                <input className={`${inputStyle} mt-2`} required maxLength={254} autoComplete="username" value={smtpForm.username} onChange={(event) => updateSmtpForm({ username: event.target.value })} />
              </label>
              <label className="block text-sm font-semibold text-slate-700">Sender email address
                <input className={`${inputStyle} mt-2`} type="email" maxLength={254} placeholder="Defaults to SMTP username" value={smtpForm.fromEmail} onChange={(event) => updateSmtpForm({ fromEmail: event.target.value })} />
              </label>
              <label className="block text-sm font-semibold text-slate-700">SMTP password
                <input
                  className={`${inputStyle} mt-2`}
                  type="password"
                  autoComplete="new-password"
                  required={!smtpSettings?.passwordSaved}
                  maxLength={512}
                  value={smtpForm.password}
                  onChange={(event) => updateSmtpForm({ password: event.target.value })}
                />
                <span className="mt-1 block text-xs font-normal text-slate-500">{smtpSettings?.passwordSaved ? 'Leave blank to keep the saved password.' : 'Enter the mailbox or app password.'}</span>
              </label>
              <label className="block text-sm font-semibold text-slate-700 sm:col-span-2">Submission recipient email addresses
                <textarea
                  className={`${inputStyle} mt-2 min-h-28`}
                  rows={4}
                  maxLength={6000}
                  required
                  placeholder={'info@iptone.co.za\nadmin@iptone.co.za'}
                  value={smtpForm.submissionRecipients}
                  onChange={(event) => updateSmtpForm({ submissionRecipients: event.target.value })}
                  aria-describedby="smtp-submission-recipients-help"
                />
                <span id="smtp-submission-recipients-help" className="mt-1 block text-xs font-normal text-slate-500">
                  With SMTP configured, each address receives website submissions, affiliate sign-ups and order notices. Without SMTP, existing Formspree fallbacks remain. Customer confirmations are sent separately.
                </span>
              </label>
              <div className="flex flex-wrap items-end gap-3 sm:col-span-2">
                <button type="submit" disabled={smtpSaving} className={buttonStyle}>{smtpSaving ? 'Saving…' : 'Save SMTP settings'}</button>
                <button type="button" disabled={!smtpConfigured || smtpSaving || smtpTesting} onClick={() => void testSmtpConnection()} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                  {smtpTesting ? 'Testing…' : 'Test saved connection'}
                </button>
              </div>
            </form>
          </div>}
        </section>}

        {isAffiliateEmailsPage && <AffiliateEmailTemplateManager smtpConfigured={smtpConfigured} />}
        {isOrderEmailsPage && <OrderEmailTemplateManager />}
        {isWebsiteEmailsPage && <WebsiteEmailTemplateManager />}
        {isFormSubmissionsPage && <AdminFormSubmissions />}
        {isCustomerApplicationsPage && <AdminCustomerApplications />}
        {isKeywordExplorerPage && <div className="mt-8"><KeywordExplorerPanel /></div>}
        {isAdminMembersPage && user?.isPrimaryAdmin && <AdminMembersManager />}
        {isAdminMembersPage && !user?.isPrimaryAdmin && <p role="alert" className="mt-8 rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">Only the primary administrator can manage admin members.</p>}
        </main>
      </div>

      {selectedProfile && <div role="dialog" aria-modal="true" aria-labelledby="edit-referral-title" className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-slate-950/50 p-4">
        <div className="my-8 max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
          <div className="flex items-start justify-between gap-4"><div><h2 id="edit-referral-title" className="text-2xl font-black text-slate-950">Manage referral profile</h2><p className="mt-1 text-sm text-slate-500">{selectedProfile.email} · {selectedProfile.referral_code}</p></div><button aria-label="Close profile manager" className="rounded-lg px-3 py-1 text-xl text-slate-500 hover:bg-slate-100" onClick={() => { setSelectedProfile(null); setResetLink(''); setResetLinkExpiry(''); setPasswordForm({ password: '', confirmPassword: '' }); setPasswordError(''); setPasswordMessage(''); }}>×</button></div>
          <form onSubmit={saveProfile} className="mt-5 space-y-4">
            {[
              ['Full name', 'displayName'], ['Business name', 'companyName'], ['Phone', 'phone'],
            ].map(([label, key]) => <label key={key} className="block text-sm font-semibold text-slate-700">{label}{key === 'phone' ? <TelephoneInput className={`${inputStyle} mt-2`} value={profileEdit.phone} onChange={(e) => setProfileEdit({ ...profileEdit, phone: e.target.value })} /> : <input className={`${inputStyle} mt-2`} maxLength={120} value={profileEdit[key as keyof typeof profileEdit] as string} onChange={(e) => setProfileEdit({ ...profileEdit, [key]: e.target.value })} />}</label>)}
            <label className="block text-sm font-semibold text-slate-700">Commission rate (%)
              <input
                className={`${inputStyle} mt-2`}
                type="number"
                min="0"
                max="100"
                step="0.01"
                inputMode="decimal"
                required
                value={profileEdit.commissionPercent}
                onChange={(event) => setProfileEdit({ ...profileEdit, commissionPercent: event.target.value })}
              />
              <span className="mt-1 block text-xs font-normal text-slate-500">Used for future sale-based calculations. Existing commission entries are unchanged.</span>
            </label>
            <label className="flex items-center gap-3 rounded-xl bg-slate-50 p-3 text-sm font-semibold text-slate-700"><input type="checkbox" checked={profileEdit.isActive} onChange={(e) => setProfileEdit({ ...profileEdit, isActive: e.target.checked })} />Allow this partner’s referral links to track new activity</label>
            <button disabled={saving} className={buttonStyle}>{saving ? 'Saving…' : 'Save profile'}</button>
          </form>
          <div className="mt-6 border-t border-slate-100 pt-5">
            <h3 className="font-bold text-slate-900">Change affiliate password</h3>
            <p className="mt-1 text-xs text-slate-500">Set a new password now. This signs the affiliate out of all active sessions; share the new password through a trusted channel.</p>
            {passwordError && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{passwordError}</p>}
            {passwordMessage && <p role="status" className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{passwordMessage}</p>}
            <form onSubmit={changeAffiliatePassword} className="mt-3 space-y-3">
              <label className="block text-xs font-semibold text-slate-600">New password
                <input
                  type="password"
                  autoComplete="new-password"
                  minLength={12}
                  maxLength={128}
                  required
                  value={passwordForm.password}
                  onChange={(event) => setPasswordForm({ ...passwordForm, password: event.target.value })}
                  className={`${inputStyle} mt-1`}
                />
              </label>
              <label className="block text-xs font-semibold text-slate-600">Confirm new password
                <input
                  type="password"
                  autoComplete="new-password"
                  minLength={12}
                  maxLength={128}
                  required
                  value={passwordForm.confirmPassword}
                  onChange={(event) => setPasswordForm({ ...passwordForm, confirmPassword: event.target.value })}
                  className={`${inputStyle} mt-1`}
                />
              </label>
              <button type="submit" disabled={saving} className={buttonStyle}>{saving ? 'Changing…' : 'Change password'}</button>
            </form>
            <div className="mt-5 border-t border-slate-100 pt-4">
              <h4 className="text-sm font-bold text-slate-900">Or send a one-time reset link</h4>
              <p className="mt-1 text-xs text-slate-500">Email delivery is disabled. Generate a link and share it through a trusted channel. It expires in 30 minutes.</p>
              <button type="button" disabled={saving} className="mt-3 rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50" onClick={() => void createPasswordResetLink()}>Generate reset link</button>
              {resetLink && <div className="mt-3 space-y-2">
                <label className="block text-xs font-semibold text-slate-600">One-time reset link
                  <input readOnly value={resetLink} className={`${inputStyle} mt-1 text-xs`} onFocus={(event) => event.currentTarget.select()} />
                </label>
                <button type="button" className="rounded-xl bg-blue-700 px-4 py-2 text-sm font-bold text-white hover:bg-blue-800" onClick={() => void copyResetLink()}>Copy reset link</button>
                <p className="text-xs text-slate-500">Expires {new Date(resetLinkExpiry).toLocaleString('en-ZA')} and can only be used once.</p>
              </div>}
            </div>
          </div>
          <div className="mt-6 border-t border-slate-100 pt-5">
            <h3 className="font-bold text-slate-900">Payout bank details</h3>
            <p className="mt-1 text-xs text-slate-500">Sensitive account data is encrypted in storage. Only reveal it when needed for a payout.</p>
            <button className="mt-3 rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50" onClick={() => void viewBankDetails()}>View bank details</button>
            {bankDetails && <dl className="mt-4 grid gap-2 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-2">
              {Object.entries(bankDetails).map(([key, value]) => <div key={key}><dt className="text-xs capitalize text-slate-500">{key.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`)}</dt><dd className="break-all font-semibold text-slate-900">{value}</dd></div>)}
            </dl>}
          </div>
        </div>
      </div>}
    </section>
  );
};

export default ReferralAdminDashboardPage;
