import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BankDetails, ReferralCommission, ReferralProfile, dateLabel, referralApi, zar } from './referralApi';
import { useAuth } from './AuthContext';

interface AdminData {
  referrals: (ReferralProfile & {
    clicks: number;
    leads: number;
    outstanding_cents: number | string;
    paid_cents: number | string;
  })[];
  commissions: ReferralCommission[];
}

const inputStyle = 'w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100';
const buttonStyle = 'rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-50';

const ReferralAdminDashboardPage: React.FC = () => {
  const { isLoaded, user, logout } = useAuth();
  const isSignedIn = Boolean(user);
  const navigate = useNavigate();
  const [data, setData] = useState<AdminData>({ referrals: [], commissions: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ profileId: '', amount: '', description: '' });
  const [selectedProfile, setSelectedProfile] = useState<ReferralProfile | null>(null);
  const [bankDetails, setBankDetails] = useState<BankDetails | null>(null);
  const [resetLink, setResetLink] = useState('');
  const [resetLinkExpiry, setResetLinkExpiry] = useState('');
  const [passwordForm, setPasswordForm] = useState({ password: '', confirmPassword: '' });
  const [passwordError, setPasswordError] = useState('');
  const [passwordMessage, setPasswordMessage] = useState('');
  const [profileEdit, setProfileEdit] = useState({
    displayName: '', companyName: '', phone: '', isActive: true,
  });

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await referralApi<AdminData>('/api/admin/referrals'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load referral records.');
    } finally {
      setLoading(false);
    }
  }, []);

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
      await referralApi('/api/admin/commissions', {
        method: 'POST',
        body: JSON.stringify({ ...form, profileId: Number(form.profileId), amount: Number(form.amount) }),
      });
      setForm({ profileId: '', amount: '', description: '' });
      setNotice('Commission added to the referral account.');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add commission.');
    } finally {
      setSaving(false);
    }
  };

  const updateCommission = async (item: ReferralCommission, status: ReferralCommission['status']) => {
    setError('');
    try {
      await referralApi(`/api/admin/commissions/${item.id}`, {
        method: 'PATCH', body: JSON.stringify({ status }),
      });
      setNotice(`Commission marked ${status}.`);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update commission.');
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
      isActive: profile.is_active,
    });
  };

  const saveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedProfile) return;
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

  if (!isLoaded || loading) return <div className="min-h-screen bg-slate-50 px-4 py-24 text-center text-slate-600">Loading admin dashboard…</div>;
  if (!isSignedIn) {
    return <div className="min-h-screen bg-slate-50 px-4 py-24 text-center"><h1 className="text-3xl font-black text-slate-950">Admin sign in required</h1><Link className="mt-4 inline-block font-bold text-blue-700 underline" to="/sign-in">Sign in</Link></div>;
  }
  if (user?.role !== 'admin') {
    return <div className="min-h-screen bg-slate-50 px-4 py-24 text-center"><h1 className="text-3xl font-black text-slate-950">Administrator access required</h1><Link className="mt-4 inline-block font-bold text-blue-700 underline" to="/referral/dashboard">Open affiliate dashboard</Link></div>;
  }

  const totalOutstanding = data.referrals.reduce((sum, item) => sum + Number(item.outstanding_cents), 0);
  const totalPaid = data.referrals.reduce((sum, item) => sum + Number(item.paid_cents), 0);
  const totalClicks = data.referrals.reduce((sum, item) => sum + Number(item.clicks), 0);

  return (
    <section className="min-h-screen bg-slate-50 px-4 py-12 sm:py-16">
      <div className="mx-auto max-w-7xl">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-sm font-bold uppercase tracking-[0.18em] text-blue-700">IPT One · Administration</p>
            <h1 className="mt-2 text-3xl font-black text-slate-950 sm:text-4xl">Referral manager</h1>
            <p className="mt-2 text-slate-600">Manage partner profiles, link activity and commission payments.</p>
          </div>
          <div className="flex gap-3">
            <button className={buttonStyle} onClick={() => void refresh()}>Refresh data</button>
            <button className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50" onClick={() => void signOut()}>Sign out</button>
          </div>
        </div>
        {error && <p role="alert" className="mt-6 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
        {notice && <p role="status" className="mt-6 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ['Referral partners', data.referrals.length],
            ['Tracked link clicks', totalClicks],
            ['Outstanding commissions', zar(totalOutstanding)],
            ['Paid commissions', zar(totalPaid)],
          ].map(([label, value]) => <div key={label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-sm text-slate-500">{label}</p><p className="mt-3 text-2xl font-black text-slate-950">{value}</p></div>)}
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
          <form onSubmit={addCommission} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-xl font-extrabold text-slate-950">Add commission</h2>
            <p className="mt-2 text-sm text-slate-600">Record a manual commission in South African rand.</p>
            <label className="mt-5 block text-sm font-semibold text-slate-700">Referral partner
              <select className={`${inputStyle} mt-2`} required value={form.profileId} onChange={(e) => setForm({ ...form, profileId: e.target.value })}>
                <option value="">Choose a partner</option>
                {data.referrals.filter((profile) => profile.is_active).map((profile) => <option key={profile.id} value={profile.id}>{profile.display_name} · {profile.referral_code}</option>)}
              </select>
            </label>
            <label className="mt-4 block text-sm font-semibold text-slate-700">Amount (ZAR)
              <input className={`${inputStyle} mt-2`} required type="number" min="0.01" max="1000000" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
            </label>
            <label className="mt-4 block text-sm font-semibold text-slate-700">Description
              <input className={`${inputStyle} mt-2`} required maxLength={240} placeholder="e.g. Fibre installation referral" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </label>
            <button disabled={saving} className={`${buttonStyle} mt-5`}>{saving ? 'Saving…' : 'Add commission'}</button>
          </form>

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-6 py-5"><h2 className="text-xl font-extrabold text-slate-950">Referral profiles</h2><p className="mt-1 text-sm text-slate-600">Edit partner details or pause/refuse new referral tracking.</p></div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-100 text-left text-sm">
                <thead className="bg-slate-50 text-slate-600"><tr><th className="px-4 py-3">Partner</th><th className="px-4 py-3">Link activity</th><th className="px-4 py-3">Unpaid</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Action</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {!data.referrals.length && <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-500">No referral accounts yet. Partners appear after their first sign-in.</td></tr>}
                  {data.referrals.map((profile) => <tr key={profile.id} className="align-top">
                    <td className="px-4 py-4"><p className="font-bold text-slate-900">{profile.display_name}</p><p className="text-xs text-slate-500">{profile.email}</p><p className="mt-1 text-xs text-blue-700">{profile.referral_code}</p></td>
                    <td className="px-4 py-4 text-slate-700">{profile.clicks} clicks · {profile.leads} enquiries</td>
                    <td className="px-4 py-4 font-semibold">{zar(profile.outstanding_cents)}</td>
                    <td className="px-4 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${profile.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}`}>{profile.is_active ? 'Active' : 'Paused'}</span></td>
                    <td className="px-4 py-4"><button className="font-bold text-blue-700 underline" onClick={() => editProfile(profile)}>Manage</button></td>
                  </tr>)}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <section className="mt-8 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 px-6 py-5"><h2 className="text-xl font-extrabold text-slate-950">Commission ledger</h2><p className="mt-1 text-sm text-slate-600">Update each entry as it is approved or paid.</p></div>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100 text-left text-sm">
              <thead className="bg-slate-50 text-slate-600"><tr><th className="px-4 py-3">Partner</th><th className="px-4 py-3">Commission</th><th className="px-4 py-3">Amount</th><th className="px-4 py-3">Added</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Update</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {!data.commissions.length && <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">No commissions have been entered.</td></tr>}
                {data.commissions.map((item) => {
                  const nextStatus: ReferralCommission['status'] = item.status === 'pending' ? 'approved' : item.status === 'approved' ? 'paid' : 'pending';
                  return <tr key={item.id}>
                    <td className="px-4 py-4"><p className="font-bold">{item.display_name}</p><p className="text-xs text-slate-500">{item.referral_code}</p></td>
                    <td className="px-4 py-4">{item.description}</td><td className="px-4 py-4 font-bold">{zar(item.amount_cents)}</td><td className="px-4 py-4">{dateLabel(item.created_at)}</td>
                    <td className="px-4 py-4"><span className="font-bold capitalize">{item.status}</span></td>
                    <td className="px-4 py-4"><button className="font-bold text-blue-700 underline" onClick={() => void updateCommission(item, nextStatus)}>Mark {nextStatus}</button></td>
                  </tr>;
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {selectedProfile && <div role="dialog" aria-modal="true" aria-labelledby="edit-referral-title" className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/50 p-4">
        <div className="my-8 max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
          <div className="flex items-start justify-between gap-4"><div><h2 id="edit-referral-title" className="text-2xl font-black text-slate-950">Manage referral profile</h2><p className="mt-1 text-sm text-slate-500">{selectedProfile.email} · {selectedProfile.referral_code}</p></div><button aria-label="Close profile manager" className="rounded-lg px-3 py-1 text-xl text-slate-500 hover:bg-slate-100" onClick={() => { setSelectedProfile(null); setResetLink(''); setResetLinkExpiry(''); setPasswordForm({ password: '', confirmPassword: '' }); setPasswordError(''); setPasswordMessage(''); }}>×</button></div>
          <form onSubmit={saveProfile} className="mt-5 space-y-4">
            {[
              ['Full name', 'displayName'], ['Business name', 'companyName'], ['Phone', 'phone'],
            ].map(([label, key]) => <label key={key} className="block text-sm font-semibold text-slate-700">{label}<input className={`${inputStyle} mt-2`} maxLength={120} value={profileEdit[key as keyof typeof profileEdit] as string} onChange={(e) => setProfileEdit({ ...profileEdit, [key]: e.target.value })} /></label>)}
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
