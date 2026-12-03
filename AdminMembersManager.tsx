import React, { useCallback, useEffect, useState } from 'react';
import { referralApi } from './referralApi';

interface AdminMember {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  is_active: boolean;
  is_primary?: boolean;
  created_at: string;
}

interface MemberListResponse {
  members: AdminMember[];
}

const inputClass = 'mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100';
const buttonClass = 'rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-50';

const AdminMembersManager: React.FC = () => {
  const [members, setMembers] = useState<AdminMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [setupLink, setSetupLink] = useState('');
  const [setupExpiry, setSetupExpiry] = useState('');
  const [copied, setCopied] = useState(false);
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '' });

  const loadMembers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await referralApi<MemberListResponse>('/api/admin/members');
      setMembers(result.members);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load admin members.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMembers();
  }, [loadMembers]);

  const addMember = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    setSetupLink('');
    setSetupExpiry('');
    setCopied(false);
    try {
      const result = await referralApi<{
        member: AdminMember;
        setupPath: string;
        expiresAt: string;
      }>('/api/admin/members', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      setSetupLink(new URL(result.setupPath, window.location.origin).toString());
      setSetupExpiry(new Date(result.expiresAt).toLocaleString('en-ZA', { dateStyle: 'medium', timeStyle: 'short' }));
      setNotice(`Admin access added for ${result.member.email}. Share the one-time password setup link through a trusted channel.`);
      setForm({ firstName: '', lastName: '', email: '' });
      await loadMembers();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to add this admin member.');
    } finally {
      setSaving(false);
    }
  };

  const copySetupLink = async () => {
    try {
      await navigator.clipboard.writeText(setupLink);
      setCopied(true);
    } catch {
      setCopied(false);
      setError('Copy was unavailable. Select and copy the setup link from the field.');
    }
  };

  return (
    <div className="mt-8 space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-xl font-extrabold text-slate-950">Add an admin member</h2>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
          Admin members can access all admin pages and settings. A new member receives a one-time password setup link that expires after 30 minutes. Share it privately.
        </p>
        <form onSubmit={addMember} className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="text-sm font-semibold text-slate-700">
            First name
            <input className={inputClass} required maxLength={80} autoComplete="given-name" value={form.firstName} onChange={(event) => setForm({ ...form, firstName: event.target.value })} />
          </label>
          <label className="text-sm font-semibold text-slate-700">
            Last name
            <input className={inputClass} required maxLength={80} autoComplete="family-name" value={form.lastName} onChange={(event) => setForm({ ...form, lastName: event.target.value })} />
          </label>
          <label className="text-sm font-semibold text-slate-700 sm:col-span-2">
            Email address
            <input className={inputClass} required type="email" maxLength={254} autoComplete="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
          </label>
          <div className="sm:col-span-2">
            <button type="submit" disabled={saving} className={buttonClass}>{saving ? 'Adding admin…' : 'Add admin member'}</button>
          </div>
        </form>
        {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
        {notice && <p role="status" className="mt-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}
        {setupLink && <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-bold text-blue-950">One-time password setup link · expires {setupExpiry}</p>
            <button type="button" onClick={() => void copySetupLink()} className="rounded-lg border border-blue-300 bg-white px-3 py-2 text-sm font-bold text-blue-800 hover:bg-blue-100">{copied ? 'Copied' : 'Copy link'}</button>
          </div>
          <input aria-label="One-time password setup link" readOnly className={`${inputClass} bg-white`} value={setupLink} onFocus={(event) => event.currentTarget.select()} />
          <p className="mt-2 text-xs text-blue-900">This link works once. Anyone with it can set the new administrator’s password.</p>
        </div>}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-extrabold text-slate-950">Current admin members</h2>
            <p className="mt-1 text-sm text-slate-500">The primary administrator is protected and cannot be changed here.</p>
          </div>
          <button type="button" onClick={() => void loadMembers()} disabled={loading} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Refresh</button>
        </div>
        {loading ? <p role="status" className="mt-5 text-sm text-slate-500">Loading admin members…</p> : (
          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <tr><th className="px-3 py-3">Name</th><th className="px-3 py-3">Email</th><th className="px-3 py-3">Access</th><th className="px-3 py-3">Added</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {members.map((member) => (
                  <tr key={member.id}>
                    <td className="px-3 py-4 font-semibold text-slate-900">{[member.first_name, member.last_name].filter(Boolean).join(' ') || '—'}</td>
                    <td className="px-3 py-4 text-slate-600">{member.email}</td>
                    <td className="px-3 py-4">
                      <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${member.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                        {member.is_primary ? 'Primary admin' : member.is_active ? 'Admin' : 'Disabled'}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-4 text-slate-600">{new Date(member.created_at).toLocaleDateString('en-ZA', { dateStyle: 'medium' })}</td>
                  </tr>
                ))}
                {members.length === 0 && <tr><td colSpan={4} className="px-3 py-8 text-center text-slate-500">No admin accounts found.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};

export default AdminMembersManager;
