import React, { useCallback, useEffect, useState } from 'react';
import { affiliateCommissionServiceLabel } from './affiliateLandingPages';
import { referralApi, zar } from './referralApi';

type AffiliateOrder = {
  id: string;
  submissionId: string;
  profileId: number;
  referralCode: string;
  affiliateName: string;
  affiliateEmail: string;
  affiliateCompany: string;
  affiliatePhone: string;
  customerName: string;
  customerEmail: string | null;
  orderReference: string;
  servicePath: string;
  sourcePath: string;
  formName: string;
  orderFields: Record<string, string>;
  createdAt: string;
  commissionRatePercent: number | string;
};

type Props = {
  onCommissionCreated: () => void;
};

const inputClass = 'w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100';
const secondaryButton = 'rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50';

const dateLabel = (value: string) => new Date(value).toLocaleString('en-ZA', { dateStyle: 'medium', timeStyle: 'short' });
const labelFor = (key: string) => key
  .replace(/^_/, '')
  .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
  .replace(/[_-]+/g, ' ')
  .replace(/\b\w/g, (letter) => letter.toUpperCase());

const amountFromFields = (fields: Record<string, string>) => (
  fields.total_due_now
  || fields.total_signup_cost
  || fields.upfront_payment_due
  || fields.monthly_recurring
  || 'Not provided'
);

const AdminAffiliateOrders: React.FC<Props> = ({ onCommissionCreated }) => {
  const [orders, setOrders] = useState<AffiliateOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<AffiliateOrder | null>(null);
  const [saleAmount, setSaleAmount] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await referralApi<{ orders: AffiliateOrder[] }>('/api/admin/affiliate-orders');
      setOrders(result.orders || []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load affiliate-attributed orders.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openConfirmation = (order: AffiliateOrder) => {
    setConfirming(order);
    setSaleAmount('');
    setError('');
    setNotice('');
  };

  const confirmOrder = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!confirming) return;
    setBusyId(confirming.id);
    setError('');
    setNotice('');
    try {
      const result = await referralApi<{
        commissionId: number;
        amountCents: number;
        commissionRatePercent: number;
      }>(`/api/admin/affiliate-orders/${confirming.id}/confirm`, {
        method: 'POST',
        body: JSON.stringify({ saleAmount }),
      });
      setNotice(`Order ${confirming.orderReference} confirmed. Commission ${zar(result.amountCents)} was added to the ledger.`);
      setConfirming(null);
      await load();
      onCommissionCreated();
    } catch (confirmError) {
      setError(confirmError instanceof Error ? confirmError.message : 'Unable to confirm the affiliate order.');
    } finally {
      setBusyId(null);
    }
  };

  const rejectOrder = async (order: AffiliateOrder) => {
    const confirmed = window.confirm(
      `Reject affiliate commission for ${order.orderReference}? No commission will be created for this order.`,
    );
    if (!confirmed) return;
    const note = window.prompt('Optional reason for rejecting this affiliate order:', '') || '';
    setBusyId(order.id);
    setError('');
    setNotice('');
    try {
      await referralApi(`/api/admin/affiliate-orders/${order.id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ note }),
      });
      setNotice(`Affiliate order ${order.orderReference} was rejected. No commission was created.`);
      await load();
    } catch (rejectError) {
      setError(rejectError instanceof Error ? rejectError.message : 'Unable to reject the affiliate order.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-5">
        <div>
          <h2 className="text-xl font-extrabold text-slate-950">Affiliate orders awaiting confirmation</h2>
          <p className="mt-1 text-sm text-slate-600">Clicks and enquiries do not create commissions. Confirm a completed sale to add its commission to the ledger.</p>
        </div>
        <button type="button" className={secondaryButton} onClick={() => void load()} disabled={loading}>
          {loading ? 'Refreshing…' : 'Refresh orders'}
        </button>
      </div>

      {error && <p role="alert" className="mx-6 mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
      {notice && <p role="status" className="mx-6 mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}

      {loading ? (
        <p className="px-6 py-10 text-center text-sm text-slate-500">Loading affiliate orders…</p>
      ) : orders.length === 0 ? (
        <p className="px-6 py-10 text-center text-sm text-slate-500">No affiliate-attributed orders are waiting for confirmation.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-[1050px] w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Customer and order</th>
                <th className="px-4 py-3">Affiliate</th>
                <th className="px-4 py-3">Service</th>
                <th className="px-4 py-3">Order estimate</th>
                <th className="px-4 py-3">Rate</th>
                <th className="px-4 py-3">Submitted</th>
                <th className="px-4 py-3">Review</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {orders.map((order) => (
                <tr key={order.id} className="align-top">
                  <td className="px-4 py-4">
                    <p className="font-bold text-slate-950">{order.customerName}</p>
                    <p className="mt-1 text-xs text-slate-600">{order.customerEmail || 'No customer email'}</p>
                    <p className="mt-2 font-semibold text-blue-800">{order.orderReference}</p>
                    <p className="mt-1 text-xs text-slate-500">{order.formName}</p>
                  </td>
                  <td className="px-4 py-4">
                    <p className="font-bold text-slate-900">{order.affiliateName}</p>
                    <p className="mt-1 text-xs text-slate-600">{order.referralCode}</p>
                    {order.affiliateCompany && <p className="mt-1 text-xs text-slate-600">{order.affiliateCompany}</p>}
                    <p className="mt-1 break-all text-xs text-slate-500">{order.affiliateEmail || 'No affiliate email'}</p>
                    {order.affiliatePhone && <p className="mt-1 text-xs text-slate-500">{order.affiliatePhone}</p>}
                  </td>
                  <td className="px-4 py-4">
                    <p className="font-semibold text-slate-800">{affiliateCommissionServiceLabel(order.servicePath)}</p>
                    <p className="mt-1 text-xs text-slate-500">Order opened from {order.sourcePath}</p>
                  </td>
                  <td className="px-4 py-4 font-semibold text-slate-800">{amountFromFields(order.orderFields || {})}</td>
                  <td className="px-4 py-4">{Number(order.commissionRatePercent || 0).toFixed(2)}%</td>
                  <td className="whitespace-nowrap px-4 py-4 text-slate-600">{dateLabel(order.createdAt)}</td>
                  <td className="px-4 py-4">
                    <div className="flex flex-col items-start gap-2">
                      <button type="button" className="rounded-xl bg-blue-700 px-3 py-2 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-50" onClick={() => openConfirmation(order)} disabled={busyId === order.id}>
                        Confirm sale
                      </button>
                      <button type="button" className="text-sm font-bold text-red-700 underline disabled:opacity-50" onClick={() => void rejectOrder(order)} disabled={busyId === order.id}>
                        Reject
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {confirming && (
        <div role="dialog" aria-modal="true" aria-labelledby="affiliate-order-confirm-title" className="fixed inset-0 z-[80] flex items-center justify-center overflow-y-auto bg-slate-950/60 p-4">
          <section className="my-auto max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <p className="text-xs font-bold uppercase tracking-wide text-blue-700">Confirm referred sale</p>
            <h3 id="affiliate-order-confirm-title" className="mt-1 text-2xl font-black text-slate-950">{confirming.orderReference}</h3>
            <div className="mt-4 grid gap-3 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-2">
              <p><span className="text-slate-500">Customer:</span> <strong>{confirming.customerName}</strong></p>
              <p><span className="text-slate-500">Affiliate:</span> <strong>{confirming.affiliateName} ({confirming.referralCode})</strong></p>
              <p><span className="text-slate-500">Service:</span> <strong>{affiliateCommissionServiceLabel(confirming.servicePath)}</strong></p>
              <p><span className="text-slate-500">Configured rate:</span> <strong>{Number(confirming.commissionRatePercent || 0).toFixed(2)}%</strong></p>
              <p className="sm:col-span-2"><span className="text-slate-500">Customer email:</span> <strong>{confirming.customerEmail || '—'}</strong></p>
            </div>
            <details className="mt-4">
              <summary className="cursor-pointer text-sm font-bold text-blue-800">Review submitted order details</summary>
              <div className="mt-3 space-y-2 rounded-xl border border-slate-200 p-4">
                {Object.entries(confirming.orderFields || {}).filter(([key]) => !/^(_|affiliate_|agent_|partner)/i.test(key)).map(([key, value]) => (
                  <div key={key} className="grid gap-1 border-b border-slate-100 pb-2 text-sm sm:grid-cols-[180px_minmax(0,1fr)]">
                    <span className="font-semibold text-slate-500">{labelFor(key)}</span>
                    <span className="break-words text-slate-900">{value || '—'}</span>
                  </div>
                ))}
              </div>
            </details>
            <form className="mt-5" onSubmit={(event) => void confirmOrder(event)}>
              <label className="block text-sm font-semibold text-slate-700">
                Confirmed commissionable sale amount (ZAR)
                <input className={`${inputClass} mt-2`} type="number" min="0.01" max="1000000" step="0.01" required value={saleAmount} onChange={(event) => setSaleAmount(event.target.value)} />
              </label>
              <p className="mt-2 text-xs text-slate-500">Enter the actual sale amount you have verified. The commission is calculated using the rate shown above and will appear as pending in the ledger.</p>
              {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
              <div className="mt-5 flex flex-wrap justify-end gap-2">
                <button type="button" className={secondaryButton} onClick={() => setConfirming(null)} disabled={busyId === confirming.id}>Cancel</button>
                <button type="submit" className="rounded-xl bg-blue-700 px-4 py-2 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-50" disabled={busyId === confirming.id}>
                  {busyId === confirming.id ? 'Confirming…' : 'Confirm sale and create commission'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </section>
  );
};

export default AdminAffiliateOrders;
