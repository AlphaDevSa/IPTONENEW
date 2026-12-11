export interface ReferralProfile {
  id: number;
  referral_code: string;
  landing_path: string;
  display_name: string;
  email?: string;
  company_name: string;
  phone: string;
  commission_percent?: number | string;
  is_active: boolean;
  created_at: string;
}

export interface ReferralCommission {
  id: number;
  profile_id: number;
  amount_cents: number;
  currency: string;
  description: string;
  status: 'pending' | 'approved' | 'paid';
  created_at: string;
  paid_at: string | null;
  sale_amount_cents?: number | string | null;
  commission_rate_percent?: number | string | null;
  service_path?: string | null;
  customer_name?: string | null;
  order_reference?: string | null;
  display_name?: string;
  email?: string;
  referral_code?: string;
}

export interface ReferralCommissionSaveResult {
  saved: boolean;
  duplicate?: boolean;
  commissionId?: number;
  amountCents?: number;
  saleAmountCents?: number | null;
  commissionRatePercent?: number | null;
  servicePath?: string | null;
}

export interface ReferralCommissionStatusHistory {
  id: number;
  commission_id: number;
  previous_status: ReferralCommission['status'];
  new_status: ReferralCommission['status'];
  changed_by: string | null;
  changed_by_email: string;
  changed_at: string;
  reason: string | null;
}

export interface ReferralServiceCommissionRate {
  profile_id: number;
  service_path: string;
  commission_percent: number | string;
  updated_at?: string;
}

export interface BankDetails {
  accountHolder: string;
  bankName: string;
  branchCode: string;
  accountType: string;
  accountNumber: string;
}

export class ReferralApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly payload: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ReferralApiError';
  }
}

export async function referralApi<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    ...options,
    credentials: 'same-origin',
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ReferralApiError(
      typeof payload.error === 'string' ? payload.error : `Request failed (${response.status}).`,
      response.status,
      payload,
    );
  }
  return payload as T;
}

export const zar = (amountCents: number | string) =>
  new Intl.NumberFormat('en-ZA', { style: 'currency', currency: 'ZAR' })
    .format(Number(amountCents) / 100);

export const dateLabel = (value: string) =>
  new Date(value).toLocaleDateString('en-ZA', { dateStyle: 'medium' });

export const commissionReference = (commissionId: number) => `#${commissionId}`;
