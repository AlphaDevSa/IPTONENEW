import React, { useCallback, useEffect, useState } from 'react';
import { referralApi } from './referralApi';

type DeliveryFailure = 'sales_notification' | 'customer_confirmation';

interface FormSubmission {
  id: number;
  form_name: string;
  source_path: string;
  submitted_email: string | null;
  fields: Record<string, string>;
  channel: 'formspree' | 'order_email' | 'affiliate_signup';
  delivery_status: 'received' | 'email_pending' | 'sent' | 'delivery_failed';
  delivery_failures: DeliveryFailure[];
  created_at: string;
}

interface SubmissionResponse {
  submissions: FormSubmission[];
  total: number;
  forms: string[];
}

const PAGE_SIZE = 50;
const inputStyle = 'w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100';

const labelFor = (key: string) => key
  .replace(/^_/, '')
  .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
  .replace(/[_-]+/g, ' ')
  .replace(/\b\w/g, (letter) => letter.toUpperCase());

const statusLabel: Record<FormSubmission['delivery_status'], string> = {
  received: 'Received',
  email_pending: 'Email pending',
  sent: 'Sent',
  delivery_failed: 'Delivery failed',
};

const channelLabel: Record<FormSubmission['channel'], string> = {
  formspree: 'Website enquiry',
  order_email: 'Order',
  affiliate_signup: 'Affiliate sign-up',
};

const deliveryFailureLabel: Record<DeliveryFailure, string> = {
  sales_notification: 'Sales notification failed',
  customer_confirmation: 'Customer confirmation failed',
};

const deliveryFailureLabels = (submission: FormSubmission) =>
  (submission.delivery_failures || [])
    .filter((failure): failure is DeliveryFailure => failure in deliveryFailureLabel)
    .map((failure) => deliveryFailureLabel[failure]);

const isWholesaleSubmission = (submission: FormSubmission) => {
  const subject = submission.fields?._subject || '';
  return subject.startsWith('New Wholesale Partner Application')
    || subject === 'New Service Inquiry: VoIP Billing Platform Demo'
    || subject === 'New Service Inquiry: Wholesale Rate Sheet Request';
};

const AdminFormSubmissions: React.FC = () => {
  const [result, setResult] = useState<SubmissionResponse>({ submissions: [], total: 0, forms: [] });
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [formFilter, setFormFilter] = useState('');
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<FormSubmission | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [deleteSuccess, setDeleteSuccess] = useState('');
  const [retryingFailure, setRetryingFailure] = useState<DeliveryFailure | null>(null);
  const [retryError, setRetryError] = useState('');
  const [retrySuccess, setRetrySuccess] = useState('');
  const failedWholesaleSubmissions = result.submissions.filter((submission) =>
    submission.channel === 'formspree'
    && submission.delivery_status === 'delivery_failed'
    && isWholesaleSubmission(submission),
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(offset) });
    if (search) params.set('q', search);
    if (formFilter) params.set('form', formFilter);
    try {
      setResult(await referralApi<SubmissionResponse>(`/api/admin/form-submissions?${params.toString()}`));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load submissions.');
    } finally {
      setLoading(false);
    }
  }, [formFilter, offset, search]);

  useEffect(() => {
    void load();
  }, [load]);

  const searchSubmissions = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSelectedIds(new Set());
    setOffset(0);
    setSearch(searchInput.trim());
  };

  const changeFormFilter = (value: string) => {
    setSelectedIds(new Set());
    setFormFilter(value);
    setOffset(0);
  };

  const allVisibleSelected = result.submissions.length > 0
    && result.submissions.every((submission) => selectedIds.has(submission.id));

  const toggleSubmission = (id: number) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setDeleteError('');
    setDeleteSuccess('');
  };

  const toggleAllVisible = () => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (allVisibleSelected) {
        result.submissions.forEach((submission) => next.delete(submission.id));
      } else {
        result.submissions.forEach((submission) => next.add(submission.id));
      }
      return next;
    });
    setDeleteError('');
    setDeleteSuccess('');
  };

  const deleteSubmission = async (submission: FormSubmission) => {
    const confirmed = window.confirm(
      'Delete this submission record from IPT One? This cannot be undone. It removes only the admin log entry; it does not delete sent emails, cancel an order, or remove an affiliate account.',
    );
    if (!confirmed) return;

    setDeletingId(submission.id);
    setDeleteError('');
    setDeleteSuccess('');
    try {
      await referralApi<{ deleted: boolean }>(`/api/admin/form-submissions/${submission.id}`, { method: 'DELETE' });
      setSelectedIds((current) => {
        const next = new Set(current);
        next.delete(submission.id);
        return next;
      });
      if (selected?.id === submission.id) setSelected(null);
      if (result.submissions.length === 1 && offset > 0) {
        setOffset(Math.max(0, offset - PAGE_SIZE));
      } else {
        await load();
      }
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Unable to delete this submission.');
    } finally {
      setDeletingId(null);
    }
  };

  const deleteSelectedSubmissions = async () => {
    const ids = Array.from(selectedIds);
    if (!ids.length) return;
    const confirmed = window.confirm(
      `Permanently delete ${ids.length} selected submission record${ids.length === 1 ? '' : 's'} from IPT One? This cannot be undone. It removes only the admin log entries; it does not delete sent emails, cancel orders, or remove affiliate accounts.`,
    );
    if (!confirmed) return;

    setBulkDeleting(true);
    setDeleteError('');
    setDeleteSuccess('');
    try {
      const response = await referralApi<{ deletedIds: number[]; count: number }>('/api/admin/form-submissions/bulk-delete', {
        method: 'POST',
        body: JSON.stringify({ ids }),
      });
      setSelectedIds(new Set());
      if (selected && response.deletedIds.includes(selected.id)) setSelected(null);
      setDeleteSuccess(`Deleted ${response.count} submission record${response.count === 1 ? '' : 's'}.`);
      if (result.submissions.every((submission) => response.deletedIds.includes(submission.id)) && offset > 0) {
        setOffset((value) => Math.max(0, value - PAGE_SIZE));
      } else {
        await load();
      }
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Unable to delete the selected submissions.');
    } finally {
      setBulkDeleting(false);
    }
  };

  const retryDelivery = async (failure: DeliveryFailure) => {
    if (!selected) return;
    setRetryingFailure(failure);
    setRetryError('');
    setRetrySuccess('');
    try {
      const updated = await referralApi<{
        delivery_status: FormSubmission['delivery_status'];
        delivery_failures: DeliveryFailure[];
      }>(`/api/admin/form-submissions/${selected.id}/retry`, {
        method: 'POST',
        body: JSON.stringify({ failure }),
      });
      setSelected({
        ...selected,
        delivery_status: updated.delivery_status,
        delivery_failures: updated.delivery_failures,
      });
      setRetrySuccess(`${deliveryFailureLabel[failure].replace(' failed', '')} resent successfully.`);
      await load();
    } catch (err) {
      setRetryError(err instanceof Error ? err.message : 'Unable to retry this email.');
    } finally {
      setRetryingFailure(null);
    }
  };

  return (
    <section className="mt-8 space-y-5">
      <div className="rounded-2xl border border-blue-100 bg-blue-50 px-5 py-4 text-sm text-blue-900">
        Website enquiries are automatically deleted after 90 days; orders and affiliate sign-ups follow their existing retention rules. Admins can permanently delete any record here. This removes only the admin log entry, not sent emails, completed orders, or affiliate accounts.
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <form onSubmit={searchSubmissions} className="grid gap-3 md:grid-cols-[minmax(200px,1fr)_minmax(190px,280px)_auto]">
          <label className="sr-only" htmlFor="submission-search">Search submissions</label>
          <input
            id="submission-search"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            className={inputStyle}
            placeholder="Search name, email or submission details"
          />
          <label className="sr-only" htmlFor="submission-form-filter">Filter by form</label>
          <select id="submission-form-filter" value={formFilter} onChange={(event) => changeFormFilter(event.target.value)} className={inputStyle}>
            <option value="">All form types</option>
            {result.forms.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
          <button type="submit" className="rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-800">Search</button>
        </form>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-slate-500">{loading ? 'Loading submissions…' : `${result.total.toLocaleString()} submission${result.total === 1 ? '' : 's'}`}</p>
          <div className="flex flex-wrap items-center gap-2">
            {selectedIds.size > 0 && (
              <button
                type="button"
                onClick={() => void deleteSelectedSubmissions()}
                disabled={bulkDeleting || deletingId !== null}
                className="rounded-xl bg-red-700 px-4 py-2 text-sm font-bold text-white hover:bg-red-800 disabled:opacity-50"
              >
                {bulkDeleting ? 'Deleting selected…' : `Delete selected (${selectedIds.size})`}
              </button>
            )}
            <button type="button" onClick={() => { setSelectedIds(new Set()); void load(); }} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50">Refresh list</button>
          </div>
        </div>
        {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
        {deleteError && !selected && <p role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{deleteError}</p>}
        {deleteSuccess && <p role="status" className="mt-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{deleteSuccess}</p>}
        {failedWholesaleSubmissions.length > 0 && (
          <div role="alert" aria-live="polite" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
            <p className="font-bold">Wholesale email delivery needs attention</p>
            <ul className="mt-2 space-y-1">
              {failedWholesaleSubmissions.map((submission) => (
                <li key={submission.id}>
                  <button
                    type="button"
                    onClick={() => setSelected(submission)}
                    className="font-semibold underline decoration-red-300 underline-offset-2 hover:text-red-700"
                  >
                    Submission #{submission.id}: {deliveryFailureLabels(submission).join(' · ') || 'Delivery failed'}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="w-12 px-3 py-3">
                  <input
                    type="checkbox"
                    aria-label="Select all submissions on this page"
                    checked={allVisibleSelected}
                    disabled={loading || result.submissions.length === 0 || bulkDeleting || deletingId !== null}
                    onChange={toggleAllVisible}
                    className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-500"
                  />
                </th>
                <th className="px-3 py-3">Submitted</th>
                <th className="px-3 py-3">Form</th>
                <th className="px-3 py-3">Email</th>
                <th className="px-3 py-3">Page</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3"><span className="sr-only">Details</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!loading && result.submissions.length === 0 && <tr><td colSpan={7} className="px-3 py-10 text-center text-slate-500">No submissions found.</td></tr>}
              {result.submissions.map((submission) => (
                <tr key={submission.id} className="align-top hover:bg-slate-50">
                  <td className="px-3 py-4">
                    <input
                      type="checkbox"
                      aria-label={`Select submission: ${submission.form_name} (#${submission.id})`}
                      checked={selectedIds.has(submission.id)}
                      disabled={bulkDeleting || deletingId !== null}
                      onChange={() => toggleSubmission(submission.id)}
                      className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-500"
                    />
                  </td>
                  <td className="whitespace-nowrap px-3 py-4 text-slate-600">{new Date(submission.created_at).toLocaleString('en-ZA', { dateStyle: 'medium', timeStyle: 'short' })}</td>
                  <td className="max-w-[260px] px-3 py-4 font-semibold text-slate-900">{submission.form_name}</td>
                  <td className="px-3 py-4 text-slate-600">{submission.submitted_email || '—'}</td>
                  <td className="px-3 py-4 text-slate-600">{submission.source_path}</td>
                  <td className="whitespace-nowrap px-3 py-4">
                    <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${submission.delivery_status === 'sent' ? 'bg-emerald-50 text-emerald-700' : submission.delivery_status === 'delivery_failed' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800'}`}>
                      {statusLabel[submission.delivery_status]}
                    </span>
                    {submission.delivery_status === 'delivery_failed' && deliveryFailureLabels(submission).map((label) => (
                      <p key={label} className="mt-1 text-xs font-semibold text-red-700">{label}</p>
                    ))}
                  </td>
                  <td className="px-3 py-4 text-right">
                    <div className="flex justify-end gap-3">
                      <button
                        type="button"
                        aria-label={`View submission: ${submission.form_name}`}
                        onClick={() => setSelected(submission)}
                        className="whitespace-nowrap font-bold text-blue-700 hover:text-blue-900"
                      >
                        View submission
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete submission: ${submission.form_name}`}
                        disabled={deletingId !== null || bulkDeleting}
                        onClick={() => void deleteSubmission(submission)}
                        className="whitespace-nowrap font-bold text-red-700 hover:text-red-900 disabled:opacity-50"
                      >
                        {deletingId === submission.id ? 'Deleting…' : 'Delete'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <p className="text-xs text-slate-500">Showing {result.total === 0 ? 0 : offset + 1}–{Math.min(offset + PAGE_SIZE, result.total)} of {result.total}</p>
          <div className="flex gap-2">
            <button type="button" disabled={offset === 0 || loading} onClick={() => { setSelectedIds(new Set()); setOffset((value) => Math.max(0, value - PAGE_SIZE)); }} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-40">Previous</button>
            <button type="button" disabled={offset + PAGE_SIZE >= result.total || loading} onClick={() => { setSelectedIds(new Set()); setOffset((value) => value + PAGE_SIZE); }} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-40">Next</button>
          </div>
        </div>
      </div>

      {selected && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelected(null); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="submission-detail-title" className="max-h-[90vh] w-full max-w-2xl overflow-hidden rounded-2xl bg-white shadow-2xl">
          <header className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
            <div>
              <h2 id="submission-detail-title" className="text-xl font-extrabold text-slate-950">{selected.form_name}</h2>
              <p className="mt-1 text-sm text-slate-500">
                {new Date(selected.created_at).toLocaleString('en-ZA', { dateStyle: 'full', timeStyle: 'short' })} · {selected.source_path}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Record type: {channelLabel[selected.channel]} · Delivery: {statusLabel[selected.delivery_status]}
              </p>
              {selected.delivery_status === 'delivery_failed' && (
                <div className="mt-2 space-y-2">
                  <p className="text-xs font-semibold text-red-700">
                    {deliveryFailureLabels(selected).join(' · ') || 'Failure type not recorded'}
                  </p>
                  {selected.channel === 'formspree' && isWholesaleSubmission(selected)
                    && selected.delivery_failures.map((failure) => (
                      <button
                        key={failure}
                        type="button"
                        disabled={retryingFailure !== null}
                        onClick={() => void retryDelivery(failure)}
                        className="mr-2 rounded-lg border border-blue-200 px-3 py-1.5 text-sm font-bold text-blue-700 hover:bg-blue-50 disabled:opacity-50"
                      >
                        {retryingFailure === failure
                          ? 'Retrying…'
                          : `Retry ${deliveryFailureLabel[failure].replace(' failed', '').toLowerCase()}`}
                      </button>
                    ))}
                </div>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                aria-label={`Delete submission: ${selected.form_name}`}
                disabled={deletingId !== null || bulkDeleting}
                onClick={() => void deleteSubmission(selected)}
                className="rounded-lg border border-red-200 px-3 py-1.5 text-sm font-bold text-red-700 hover:bg-red-50 disabled:opacity-50"
              >
                {deletingId === selected.id ? 'Deleting…' : 'Delete submission'}
              </button>
              <button type="button" aria-label="Close details" onClick={() => setSelected(null)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-bold text-slate-600 hover:bg-slate-50">Close</button>
            </div>
          </header>
          {deleteError && <p role="alert" className="mx-5 mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{deleteError}</p>}
          {retryError && <p role="alert" className="mx-5 mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{retryError}</p>}
          {retrySuccess && <p role="status" className="mx-5 mt-4 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{retrySuccess}</p>}
          <div className="max-h-[70vh] space-y-3 overflow-y-auto p-5">
            {Object.entries(selected.fields || {}).map(([key, value]) => (
              <div key={key} className="grid gap-1 border-b border-slate-100 pb-3 sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-4">
                <p className="text-sm font-semibold text-slate-500">{labelFor(key)}</p>
                <p className="whitespace-pre-wrap break-words text-sm text-slate-900">{value || '—'}</p>
              </div>
            ))}
          </div>
        </section>
      </div>}
    </section>
  );
};

export default AdminFormSubmissions;
