import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { BankDetails, ReferralCommission, ReferralProfile, dateLabel, referralApi, zar } from './referralApi';
import ReferralPortalHeader from './components/ReferralPortalHeader';
import { Logo } from './components/Logo';
import { TelephoneInput } from './components/TelephoneInput';
import { useAuth } from './AuthContext';
import { affiliateCommissionServiceLabel, affiliateLandingPages, affiliateTrackedUrl } from './affiliateLandingPages';
import { getTelephoneValidationError } from './telephoneValidation';

interface DashboardData {
  role: 'admin' | 'referral';
  name?: string;
  profile?: ReferralProfile;
  activity?: { clicks: number; leads: number };
  commissions?: ReferralCommission[];
  bankDetails?: BankDetails | null;
}

const fieldClass = 'mt-2 w-full rounded-xl border border-gray-200 px-4 py-3 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100';
const labelClass = 'text-sm font-semibold text-gray-700';
const ReferralDashboardPage: React.FC = () => {
  const { isLoaded, user, logout } = useAuth();
  const isSignedIn = Boolean(user);
  const location = useLocation();
  const navigate = useNavigate();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [profileForm, setProfileForm] = useState({ displayName: '', companyName: '', phone: '' });
  const [selectedLandingPath, setSelectedLandingPath] = useState('/');
  const [copiedLandingPath, setCopiedLandingPath] = useState('');
  const [bankForm, setBankForm] = useState<BankDetails>({
    accountHolder: '', bankName: '', branchCode: '', accountType: '', accountNumber: '',
  });

  const refresh = async () => {
    setLoading(true);
    setError('');
    try {
      const result = await referralApi<DashboardData>('/api/referrals/me');
      setData(result);
      if (result.profile) {
        setProfileForm({
          displayName: result.profile.display_name,
          companyName: result.profile.company_name || '',
          phone: result.profile.phone || '',
        });
        setSelectedLandingPath(result.profile.landing_path || '/');
      }
      if (result.bankDetails) setBankForm(result.bankDetails);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load your account.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isSignedIn) void refresh();
    else if (isLoaded) setLoading(false);
  }, [isLoaded, isSignedIn, user?.id]);

  const referralLink = useMemo(() => {
    if (!data?.profile) return '';
    const landingPath = data.profile.landing_path || '/';
    return affiliateTrackedUrl(landingPath, data.profile.referral_code);
  }, [data?.profile?.landing_path, data?.profile?.referral_code]);

  const saveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    const telephoneError = getTelephoneValidationError(profileForm.phone, 'WhatsApp number');
    if (telephoneError) {
      setError(telephoneError);
      return;
    }
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await referralApi('/api/referrals/me/profile', {
        method: 'PUT',
        body: JSON.stringify(profileForm),
      });
      setNotice('Your profile has been saved.');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save your profile.');
    } finally {
      setSaving(false);
    }
  };

  const saveLandingPage = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const result = await referralApi<{ landingPath: string }>('/api/referrals/me/landing-page', {
        method: 'PUT',
        body: JSON.stringify({ landingPath: selectedLandingPath }),
      });
      setData((current) => current?.profile
        ? { ...current, profile: { ...current.profile, landing_path: result.landingPath } }
        : current);
      setNotice('Referral link destination saved. Your tracking code is unchanged.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save your referral landing page.');
    } finally {
      setSaving(false);
    }
  };

  const saveBank = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await referralApi('/api/referrals/me/bank-details', {
        method: 'PUT',
        body: JSON.stringify(bankForm),
      });
      setNotice('Your payout details have been saved securely.');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save payout details.');
    } finally {
      setSaving(false);
    }
  };

  const signOut = useCallback(async (reason: 'manual' | 'idle' = 'manual') => {
    let logoutError = '';
    try {
      await logout();
    } catch {
      logoutError = 'The server could not confirm logout. Close this browser if it is shared.';
    }
    navigate('/sign-in', {
      replace: true,
      state: {
        ...(reason === 'idle' ? { idleLogout: true } : {}),
        ...(logoutError ? { logoutError } : {}),
      },
    });
  }, [logout, navigate]);

  useEffect(() => {
    if (!isLoaded || user?.role !== 'affiliate') return;

    const idleTimeoutMs = 10 * 60 * 1000;
    let lastActivityAt = Date.now();
    let timeoutId: number | undefined;
    let logoutStarted = false;

    const checkIdle = () => {
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      if (logoutStarted) return;

      const remainingMs = idleTimeoutMs - (Date.now() - lastActivityAt);
      if (remainingMs <= 0) {
        logoutStarted = true;
        void signOut('idle');
        return;
      }

      timeoutId = window.setTimeout(checkIdle, remainingMs);
    };

    const recordActivity = () => {
      lastActivityAt = Date.now();
      checkIdle();
    };

    const activityEvents: (keyof WindowEventMap)[] = ['pointerdown', 'pointermove', 'keydown', 'scroll', 'touchstart'];
    activityEvents.forEach((eventName) => window.addEventListener(eventName, recordActivity, { passive: true }));
    const checkWhenVisible = () => {
      if (document.visibilityState === 'visible') checkIdle();
    };
    document.addEventListener('visibilitychange', checkWhenVisible);
    window.addEventListener('focus', checkWhenVisible);
    window.addEventListener('pageshow', checkWhenVisible);
    checkIdle();

    return () => {
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      activityEvents.forEach((eventName) => window.removeEventListener(eventName, recordActivity));
      document.removeEventListener('visibilitychange', checkWhenVisible);
      window.removeEventListener('focus', checkWhenVisible);
      window.removeEventListener('pageshow', checkWhenVisible);
    };
  }, [isLoaded, signOut, user?.id, user?.role]);

  if (!isLoaded || loading) {
    return (
      <section className="min-h-screen bg-slate-50 px-4 py-8">
        <div className="mx-auto max-w-6xl">
          <ReferralPortalHeader />
          <p className="py-16 text-center text-gray-600">Loading referral dashboard…</p>
        </div>
      </section>
    );
  }
  if (!isSignedIn) {
    return (
      <section className="min-h-screen bg-gray-50 px-4 py-8 sm:py-12">
        <div className="mx-auto max-w-6xl">
          <div className="mx-auto max-w-xl rounded-3xl border border-gray-200 bg-white p-8 text-center shadow-sm sm:p-10">
            <Link to="/" aria-label="IPT One main site" className="mb-6 inline-flex">
              <Logo className="h-12 w-auto sm:h-14" />
            </Link>
            <p className="text-sm font-bold uppercase tracking-widest text-blue-700">IPT One referrals</p>
            <h1 className="mt-3 text-3xl font-black text-gray-900">Your affiliate dashboard</h1>
            <p className="mt-3 text-gray-600">Sign in to manage your referral profile, link, payout details and commissions.</p>
            <div className="mt-7 flex flex-wrap justify-center gap-3">
              <Link className="rounded-xl bg-blue-700 px-5 py-3 font-bold text-white hover:bg-blue-800" to="/sign-in">Sign in</Link>
              <Link className="rounded-xl border border-gray-300 px-5 py-3 font-bold text-gray-800 hover:bg-gray-50" to="/sign-up">Create account</Link>
            </div>
            <p className="mt-6 text-sm">
              <Link to="/" className="font-semibold text-blue-700 hover:underline">Back to Main Site</Link>
            </p>
          </div>
        </div>
      </section>
    );
  }
  if (data?.role === 'admin') {
    return <Navigate to="/admin" replace />;
  }
  if (!data?.profile) {
    return (
      <section className="min-h-screen bg-slate-50 px-4 py-8">
        <div className="mx-auto max-w-6xl">
          <ReferralPortalHeader />
          <p className="py-12 text-center text-red-700">{error || 'Your referral profile is not available.'}</p>
        </div>
      </section>
    );
  }

  const totalOwed = (data.commissions || []).filter((item) => item.status !== 'paid').reduce((sum, item) => sum + Number(item.amount_cents), 0);
  const totalPaid = (data.commissions || []).filter((item) => item.status === 'paid').reduce((sum, item) => sum + Number(item.amount_cents), 0);
  const welcomeEmailStatus = (location.state as { welcomeEmailStatus?: string } | null)?.welcomeEmailStatus;
  const copyLink = async (link: string, label: string, path: string) => {
    try {
      await navigator.clipboard.writeText(link);
      setCopiedLandingPath(path);
      setNotice(`${label} referral link copied.`);
    } catch {
      setNotice(`Copy unavailable. Select and copy this ${label} link: ${link}`);
    }
  };

  return (
    <section className="min-h-screen bg-slate-50 px-4 py-12 sm:py-16">
      <div className="mx-auto max-w-6xl">
        <ReferralPortalHeader />
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div>
            <p className="text-sm font-bold uppercase tracking-[0.18em] text-blue-700">Partner portal</p>
            <h1 className="mt-2 text-3xl font-black text-slate-950 sm:text-4xl">Welcome, {data.profile.display_name || 'Partner'}</h1>
            <p className="mt-2 text-slate-600">Your referral activity, commissions and account details.</p>
          </div>
          <div className="flex gap-3">
            <button onClick={() => void refresh()} className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50">Refresh dashboard</button>
            <button onClick={() => void signOut()} className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50">Log out</button>
          </div>
        </div>

        {error && <p role="alert" className="mt-6 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
        {notice && <p role="status" className="mt-6 break-all rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}
        {welcomeEmailStatus && <p role="status" className={`mt-6 rounded-xl px-4 py-3 text-sm ${welcomeEmailStatus === 'sent' ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-900'}`}>
          {welcomeEmailStatus === 'sent'
            ? 'A welcome email has been sent to your email address.'
            : welcomeEmailStatus === 'not_configured'
              ? 'Your account was created, but welcome email delivery is not configured yet. Contact IPT One.'
              : welcomeEmailStatus === 'no_template'
                ? 'Your account was created, but no active welcome email template is set. Contact IPT One.'
                : 'Your account was created, but the welcome email could not be sent. Contact IPT One.'}
        </p>}
        {!data.profile.is_active && <p className="mt-6 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">{user?.emailVerified ? 'Your referral account is paused. Links below will not record clicks or enquiries, and no referral credit will be earned until IPT One reactivates your account. Contact IPT One for help.' : 'Your profile is awaiting IPT One approval. Links below will not record referral activity until IPT One activates your account.'}</p>}

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ['Link clicks', data.activity?.clicks || 0],
            ['Enquiries', data.activity?.leads || 0],
            ['Outstanding commission', zar(totalOwed)],
            ['Paid commission', zar(totalPaid)],
          ].map(([label, value]) => (
            <div key={label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-sm text-slate-500">{label}</p><p className="mt-3 text-2xl font-black text-slate-950">{value}</p>
            </div>
          ))}
        </div>

        <form onSubmit={saveProfile} className="mt-8 max-w-3xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-xl font-extrabold text-slate-950">Referral profile</h2>
          <p className="mt-2 text-sm text-slate-600">Update the contact information attached to your partner account.</p>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <label className={labelClass}>Full name<input className={fieldClass} required maxLength={120} value={profileForm.displayName} onChange={(e) => setProfileForm({ ...profileForm, displayName: e.target.value })} /></label>
            <label className={labelClass}>Business name<input className={fieldClass} maxLength={120} value={profileForm.companyName} onChange={(e) => setProfileForm({ ...profileForm, companyName: e.target.value })} /></label>
            <label className={labelClass}>WhatsApp number<TelephoneInput className={fieldClass} value={profileForm.phone} onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })} aria-invalid={!!error} /></label>
          </div>
          <button disabled={saving} className="mt-5 rounded-xl bg-slate-900 px-5 py-3 font-bold text-white disabled:opacity-50">{saving ? 'Saving…' : 'Save profile'}</button>
        </form>

        <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-xl font-extrabold text-slate-950">Your saved referral link</h2>
          <p className="mt-2 text-sm text-slate-600">Share this link to record visits and enquiries from your referrals when your account is active.</p>
          <div className="mt-4 flex min-w-0 flex-col gap-3 sm:flex-row">
            <input aria-label="Referral link" readOnly value={referralLink} className={`${fieldClass} min-w-0 sm:flex-1`} />
            <button onClick={() => void copyLink(referralLink, 'Saved', data.profile?.landing_path || '/')} className="shrink-0 rounded-xl bg-blue-700 px-5 py-3 font-bold text-white hover:bg-blue-800">Copy link</button>
          </div>
          <p className="mt-3 text-xs text-slate-500">Code: <strong>{data.profile.referral_code}</strong></p>
          <form onSubmit={saveLandingPage} className="mt-5 border-t border-slate-100 pt-5">
            <label className={labelClass}>Landing page
              <select
                className={fieldClass}
                value={selectedLandingPath}
                onChange={(event) => setSelectedLandingPath(event.target.value)}
              >
                {affiliateLandingPages.map((page) => (
                  <option key={page.path} value={page.path}>{page.label}</option>
                ))}
              </select>
            </label>
            <p className="mt-2 text-xs text-slate-500">Choose where visitors land. Your IPT One domain and referral tracking code stay on the link.</p>
            <button
              type="submit"
              disabled={saving || selectedLandingPath === (data.profile.landing_path || '/')}
              className="mt-4 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Save landing page'}
            </button>
          </form>
        </section>

        <div className="mt-8 grid gap-6 lg:grid-cols-2">
          <form onSubmit={saveBank} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-xl font-extrabold text-slate-950">Payout bank details</h2>
            <p className="mt-2 text-sm text-slate-600">Details are encrypted before they are stored and are only available to you and IPT One administrators.</p>
            {[
              ['Account holder', 'accountHolder', 'text'],
              ['Bank name', 'bankName', 'text'],
              ['Branch code', 'branchCode', 'text'],
              ['Account type', 'accountType', 'text'],
              ['Account number', 'accountNumber', 'text'],
            ].map(([label, key, type]) => (
              <label key={key} className={`${labelClass} mt-4 block`}>{label}
                <input className={fieldClass} required type={type} autoComplete="off" maxLength={120} value={bankForm[key as keyof BankDetails]} onChange={(e) => setBankForm({ ...bankForm, [key]: e.target.value })} />
              </label>
            ))}
            <button disabled={saving} className="mt-5 rounded-xl bg-slate-900 px-5 py-3 font-bold text-white disabled:opacity-50">{saving ? 'Saving…' : data.bankDetails ? 'Update bank details' : 'Save bank details'}</button>
          </form>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-xl font-extrabold text-slate-950">Commission history</h2>
            <p className="mt-2 text-sm text-slate-600">Amounts and payment statuses recorded by IPT One.</p>
            <div className="mt-4 space-y-3">
              {!data.commissions?.length && <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">No commissions have been added yet.</p>}
              {data.commissions?.map((item) => (
                <article key={item.id} className="flex flex-col justify-between gap-2 rounded-xl border border-slate-100 p-4 sm:flex-row sm:items-center">
                  <div>
                    <p className="font-bold text-slate-900">{item.description}</p>
                    {item.service_path && <p className="mt-1 text-xs font-semibold text-slate-600">{affiliateCommissionServiceLabel(item.service_path)} · {Number(item.commission_rate_percent ?? 0).toFixed(2)}%</p>}
                    <p className="mt-1 text-xs text-slate-500">{dateLabel(item.created_at)}</p>
                  </div>
                  <div className="sm:text-right"><p className="font-black text-slate-900">{zar(item.amount_cents)}</p><span className={`mt-1 inline-block rounded-full px-2.5 py-1 text-xs font-bold capitalize ${item.status === 'paid' ? 'bg-emerald-100 text-emerald-800' : item.status === 'approved' ? 'bg-blue-100 text-blue-800' : 'bg-amber-100 text-amber-800'}`}>{item.status}</span></div>
                </article>
              ))}
            </div>
          </section>
        </div>

        <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-xl font-extrabold text-slate-950">Links for every destination</h2>
          <p className="mt-2 text-sm text-slate-600">Choose the page that best fits your audience. Each link uses your referral code and the IPT One website.</p>
          <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
            <table className="min-w-full divide-y divide-slate-100 text-left text-sm">
              <thead className="bg-slate-50 text-slate-600">
                <tr><th className="px-4 py-3">Destination</th><th className="px-4 py-3">Referral link</th><th className="px-4 py-3">Copy</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {affiliateLandingPages.map((page) => {
                  const link = affiliateTrackedUrl(page.path, data.profile!.referral_code);
                  return <tr key={page.path}>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span className="font-semibold text-slate-900">{page.label}</span>
                      <span className="ml-2 text-xs text-slate-500">{page.path}</span>
                    </td>
                    <td className="min-w-[300px] px-4 py-3">
                      <input aria-label={`Referral link: ${page.label}`} className={fieldClass} readOnly value={link} />
                    </td>
                    <td className="px-4 py-3">
                      <button type="button" className="whitespace-nowrap font-bold text-blue-700 underline" onClick={() => void copyLink(link, page.label, page.path)}>
                        {copiedLandingPath === page.path ? 'Copied' : `Copy ${page.label} link`}
                      </button>
                    </td>
                  </tr>;
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </section>
  );
};

export default ReferralDashboardPage;
