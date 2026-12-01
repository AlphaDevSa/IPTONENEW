import { Router } from 'express';
import type { Pool } from 'pg';
import { isAffiliateCommissionServicePath } from '../affiliateLandingPages';
import { requireAdmin, type AuthRequest } from './auth';

const validText = (value: unknown, max: number) =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';

const zarToCents = (value: unknown): number | null => {
  const text = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
  if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(text)) return null;
  const [whole, fraction = ''] = text.split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(cents) && cents > 0 && cents <= 100_000_000 ? cents : null;
};

const commissionPercentFrom = (value: unknown): number | null => {
  const text = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
  if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(text)) return null;
  const percent = Number(text);
  return Number.isFinite(percent) && percent >= 0 && percent <= 100 ? percent : null;
};

export function createAdminReferralCommissionRouter(pool: Pool) {
  const router = Router();

  router.get('/referrals', requireAdmin, async (_req, res) => {
    try {
      const result = await pool.query(
        `SELECT p.id, p.referral_code, p.landing_path, p.display_name, p.email, p.company_name, p.phone, p.commission_percent, p.is_active, p.created_at,
            (SELECT COUNT(*)::int FROM referral_events e WHERE e.profile_id = p.id AND e.event_type = 'click') AS clicks,
            (SELECT COUNT(*)::int FROM referral_events e WHERE e.profile_id = p.id AND e.event_type = 'lead') AS leads,
            (SELECT COALESCE(SUM(c.amount_cents), 0)::bigint FROM referral_commissions c WHERE c.profile_id = p.id AND c.status <> 'paid') AS outstanding_cents,
            (SELECT COALESCE(SUM(c.amount_cents), 0)::bigint FROM referral_commissions c WHERE c.profile_id = p.id AND c.status = 'paid') AS paid_cents
         FROM referral_profiles p
         ORDER BY p.created_at DESC`,
      );
      const commissions = await pool.query(
        `SELECT c.id, c.profile_id, c.amount_cents, c.currency, c.description, c.status, c.created_at, c.paid_at,
            c.sale_amount_cents, c.commission_rate_percent, c.service_path,
            p.display_name, p.email, p.referral_code
         FROM referral_commissions c JOIN referral_profiles p ON p.id = c.profile_id
         ORDER BY c.created_at DESC`,
      );
      res.json({ referrals: result.rows, commissions: commissions.rows });
    } catch {
      res.status(500).json({ error: 'Unable to load the admin dashboard.' });
    }
  });

  router.patch('/commissions/:id', requireAdmin, async (req, res) => {
    const id = Number(req.params.id);
    const status = req.body?.status;
    if (!Number.isSafeInteger(id) || id < 1 || !['pending', 'approved', 'paid'].includes(status)) {
      return res.status(400).json({ error: 'Invalid commission update.' });
    }
    try {
      const result = await pool.query(
        `UPDATE referral_commissions SET status = $1, updated_at = NOW(),
           paid_at = CASE WHEN $1 = 'paid' THEN COALESCE(paid_at, NOW()) ELSE NULL END
         WHERE id = $2 RETURNING id`,
        [status, id],
      );
      if (!result.rowCount) return res.status(404).json({ error: 'Commission not found.' });
      res.json({ saved: true });
    } catch {
      res.status(500).json({ error: 'Unable to update commission.' });
    }
  });

  router.get('/referral-service-rates', requireAdmin, async (_req, res) => {
    try {
      const result = await pool.query(
        `SELECT profile_id, service_path, commission_percent, updated_at
         FROM referral_service_commission_rates
         ORDER BY profile_id, service_path`,
      );
      res.json({ serviceRates: result.rows });
    } catch {
      res.status(500).json({ error: 'Unable to load service commission rates. Apply the affiliate service commission database update and try again.' });
    }
  });

  router.put('/referrals/:id/service-rates', requireAdmin, async (req, res) => {
    const profileId = Number(req.params.id);
    const servicePath = validText(req.body?.servicePath, 300);
    if (!Number.isSafeInteger(profileId) || profileId < 1) {
      return res.status(400).json({ error: 'Invalid referral profile.' });
    }
    if (!isAffiliateCommissionServicePath(servicePath)) {
      return res.status(400).json({ error: 'Choose a supported service.' });
    }
    const clearingRate = req.body?.commissionPercent === null;
    const commissionPercent = clearingRate ? null : commissionPercentFrom(req.body?.commissionPercent);
    if (!clearingRate && commissionPercent === null) {
      return res.status(400).json({ error: 'Commission rate must be between 0 and 100 percent, with up to two decimal places.' });
    }

    try {
      const profile = await pool.query('SELECT id FROM referral_profiles WHERE id = $1', [profileId]);
      if (!profile.rowCount) return res.status(404).json({ error: 'Referral profile not found.' });

      if (clearingRate) {
        await pool.query(
          'DELETE FROM referral_service_commission_rates WHERE profile_id = $1 AND service_path = $2',
          [profileId, servicePath],
        );
        return res.json({ saved: true, removed: true, servicePath });
      }

      const result = await pool.query(
        `INSERT INTO referral_service_commission_rates (profile_id, service_path, commission_percent, updated_at)
         VALUES ($1, $2, $3, NOW())
         ON CONFLICT (profile_id, service_path)
         DO UPDATE SET commission_percent = EXCLUDED.commission_percent, updated_at = NOW()
         RETURNING profile_id, service_path, commission_percent, updated_at`,
        [profileId, servicePath, commissionPercent],
      );
      res.json({ saved: true, serviceRate: result.rows[0] });
    } catch {
      res.status(500).json({ error: 'Unable to save the service commission rate.' });
    }
  });

  router.post('/commissions', requireAdmin, async (req, res) => {
    const profileId = Number(req.body?.profileId);
    const calculationMode = req.body?.calculationMode === undefined ? 'manual' : req.body.calculationMode;
    const manualAmountCents = calculationMode === 'manual' ? zarToCents(req.body?.amount) : null;
    const saleAmountCents = calculationMode === 'sale' ? zarToCents(req.body?.saleAmount) : null;
    const servicePath = calculationMode === 'sale' ? validText(req.body?.servicePath, 300) : null;
    const description = validText(req.body?.description, 240);
    if (!Number.isSafeInteger(profileId) || profileId < 1 || !description) {
      return res.status(400).json({ error: 'Enter a referral and a description.' });
    }
    if (calculationMode !== 'sale' && calculationMode !== 'manual') {
      return res.status(400).json({ error: 'Choose a valid commission method.' });
    }
    if (calculationMode === 'manual' && manualAmountCents === null) {
      return res.status(400).json({ error: 'Enter a valid manual commission amount.' });
    }
    if (calculationMode === 'sale' && saleAmountCents === null) {
      return res.status(400).json({ error: 'Enter a sale amount between R0.01 and R1,000,000.00.' });
    }
    if (calculationMode === 'sale' && !isAffiliateCommissionServicePath(servicePath)) {
      return res.status(400).json({ error: 'Choose the service for this sale.' });
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const profile = await client.query<{ commission_percent: number | string }>(
        'SELECT commission_percent FROM referral_profiles WHERE id = $1 AND is_active = TRUE FOR UPDATE',
        [profileId],
      );
      if (!profile.rowCount) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Active referral profile not found.' });
      }

      let amountCents: number;
      let rateSnapshot: number | null = null;
      let servicePathSnapshot: string | null = null;
      if (calculationMode === 'sale') {
        const serviceRate = await client.query<{ commission_percent: number | string }>(
          `SELECT commission_percent
           FROM referral_service_commission_rates
           WHERE profile_id = $1 AND service_path = $2`,
          [profileId, servicePath],
        );
        rateSnapshot = Number(serviceRate.rows[0]?.commission_percent ?? profile.rows[0].commission_percent);
        servicePathSnapshot = servicePath;
        if (!Number.isFinite(rateSnapshot) || rateSnapshot <= 0 || rateSnapshot > 100) {
          await client.query('ROLLBACK');
          return res.status(409).json({ error: 'Set a commission rate greater than 0% for this service or its affiliate profile first.' });
        }
        const rateBasisPoints = Math.round(rateSnapshot * 100);
        amountCents = Math.round((saleAmountCents! * rateBasisPoints) / 10_000);
        if (amountCents < 1) {
          await client.query('ROLLBACK');
          return res.status(400).json({ error: 'The calculated commission is less than R0.01.' });
        }
      } else {
        amountCents = manualAmountCents!;
      }

      await client.query(
        `INSERT INTO referral_commissions
           (profile_id, amount_cents, description, created_by, sale_amount_cents, commission_rate_percent, service_path)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          profileId,
          amountCents,
          description,
          (req as AuthRequest).authUser!.id,
          calculationMode === 'sale' ? saleAmountCents : null,
          rateSnapshot,
          servicePathSnapshot,
        ],
      );
      await client.query('COMMIT');
      res.status(201).json({ saved: true, amountCents, saleAmountCents, commissionRatePercent: rateSnapshot, servicePath: servicePathSnapshot });
    } catch {
      await client.query('ROLLBACK').catch(() => undefined);
      res.status(500).json({ error: 'Unable to add commission.' });
    } finally {
      client.release();
    }
  });

  return router;
}
