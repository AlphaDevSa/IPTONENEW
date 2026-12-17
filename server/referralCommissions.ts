import { Router } from 'express';
import type { Pool } from 'pg';
import { affiliateCommissionServiceLabel, isAffiliateCommissionServicePath } from '../affiliateLandingPages';
import { requireAdmin, type AuthRequest } from './auth';
import { sendAffiliateApprovalEmail, type AffiliateApprovalEmailProfile, type AffiliateWelcomeEmailStatus } from './email';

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

export function createAdminReferralCommissionRouter(
  pool: Pool,
  sendApprovalEmail: (
    pool: Pool,
    profile: AffiliateApprovalEmailProfile,
  ) => Promise<AffiliateWelcomeEmailStatus> = sendAffiliateApprovalEmail,
) {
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
            c.customer_name, c.order_reference,
            p.display_name, p.email, p.referral_code
         FROM referral_commissions c JOIN referral_profiles p ON p.id = c.profile_id
         ORDER BY c.created_at DESC`,
      );
      res.json({ referrals: result.rows, commissions: commissions.rows });
    } catch {
      res.status(500).json({ error: 'Unable to load the admin dashboard.' });
    }
  });

  router.post('/referrals/:id/approve', requireAdmin, async (request, response) => {
    const profileId = Array.isArray(request.params.id) ? request.params.id[0] : request.params.id;
    if (!/^\d+$/.test(profileId) || !Number.isSafeInteger(Number(profileId)) || Number(profileId) < 1) {
      return response.status(400).json({ error: 'Invalid referral profile.' });
    }
    try {
      const result = await pool.query<AffiliateApprovalEmailProfile & { id: number }>(
        `UPDATE referral_profiles
         SET is_active = TRUE, updated_at = NOW()
         WHERE id = $1
         RETURNING id, email, display_name, referral_code, landing_path`,
        [Number(profileId)],
      );
      if (!result.rows[0]) return response.status(404).json({ error: 'Referral profile not found.' });
      let emailStatus: AffiliateWelcomeEmailStatus = 'failed';
      try {
        emailStatus = await sendApprovalEmail(pool, result.rows[0]);
      } catch {
        emailStatus = 'failed';
      }
      return response.json({ approved: true, id: result.rows[0].id, emailStatus });
    } catch {
      return response.status(500).json({ error: 'Unable to approve the affiliate.' });
    }
  });

  router.get('/affiliate-orders', requireAdmin, async (_req, res) => {
    try {
      const result = await pool.query(
        `SELECT a.id::text AS id, a.order_submission_id::text AS "submissionId",
            a.profile_id AS "profileId", a.referral_code AS "referralCode",
            a.affiliate_name AS "affiliateName", a.affiliate_email AS "affiliateEmail",
            a.affiliate_company AS "affiliateCompany", a.affiliate_phone AS "affiliatePhone",
            a.customer_name AS "customerName", fs.submitted_email AS "customerEmail",
            a.order_reference AS "orderReference", a.service_path AS "servicePath",
            a.source_path AS "sourcePath", fs.form_name AS "formName",
            fs.fields AS "orderFields", a.created_at AS "createdAt",
            COALESCE(service_rate.commission_percent, profile.commission_percent) AS "commissionRatePercent"
         FROM referral_order_attributions a
         JOIN referral_profiles profile ON profile.id = a.profile_id
         JOIN form_submissions fs ON fs.id = a.order_submission_id
         LEFT JOIN referral_service_commission_rates service_rate
           ON service_rate.profile_id = a.profile_id AND service_rate.service_path = a.service_path
         WHERE a.status = 'pending'
         ORDER BY a.created_at DESC
         LIMIT 500`,
      );
      return res.json({ orders: result.rows });
    } catch {
      return res.status(500).json({ error: 'Unable to load affiliate-attributed orders. Publish the latest database schema and try again.' });
    }
  });

  router.post('/affiliate-orders/:id/confirm', requireAdmin, async (req, res) => {
    const attributionId = Number(req.params.id);
    const saleAmountCents = zarToCents(req.body?.saleAmount);
    if (!Number.isSafeInteger(attributionId) || attributionId < 1) {
      return res.status(400).json({ error: 'Invalid affiliate order.' });
    }
    if (saleAmountCents === null) {
      return res.status(400).json({ error: 'Enter the confirmed commissionable sale amount.' });
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const attribution = await client.query<{
        id: number;
        order_submission_id: number;
        profile_id: number;
        affiliate_name: string;
        customer_name: string;
        order_reference: string;
        service_path: string;
        status: string;
        commission_id: number | null;
      }>(
        `SELECT id, order_submission_id, profile_id, affiliate_name, customer_name,
            order_reference, service_path, status, commission_id
         FROM referral_order_attributions
         WHERE id = $1
         FOR UPDATE`,
        [attributionId],
      );
      const order = attribution.rows[0];
      if (!order) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Affiliate order not found.' });
      }
      if (order.status === 'confirmed' && order.commission_id) {
        const saved = await client.query<{ amount_cents: number }>(
          'SELECT amount_cents FROM referral_commissions WHERE id = $1',
          [order.commission_id],
        );
        await client.query('COMMIT');
        return res.json({
          saved: true,
          duplicate: true,
          commissionId: order.commission_id,
          amountCents: Number(saved.rows[0]?.amount_cents || 0),
        });
      }
      if (order.status !== 'pending') {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: 'This affiliate order has already been reviewed.' });
      }

      const profile = await client.query<{ commission_percent: number | string }>(
        'SELECT commission_percent FROM referral_profiles WHERE id = $1 FOR UPDATE',
        [order.profile_id],
      );
      if (!profile.rowCount) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Affiliate profile not found.' });
      }
      const serviceRate = await client.query<{ commission_percent: number | string }>(
        `SELECT commission_percent
         FROM referral_service_commission_rates
         WHERE profile_id = $1 AND service_path = $2`,
        [order.profile_id, order.service_path],
      );
      const commissionRate = Number(serviceRate.rows[0]?.commission_percent ?? profile.rows[0].commission_percent);
      if (!Number.isFinite(commissionRate) || commissionRate <= 0 || commissionRate > 100) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: 'Set a commission rate greater than 0% for this service or its affiliate profile first.' });
      }
      const commissionCents = Math.round((saleAmountCents * Math.round(commissionRate * 100)) / 10_000);
      if (commissionCents < 1) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'The calculated commission is less than R0.01.' });
      }

      const admin = (req as AuthRequest).authUser!;
      const serviceLabel = affiliateCommissionServiceLabel(order.service_path);
      const inserted = await client.query<{ id: number }>(
        `INSERT INTO referral_commissions
           (profile_id, amount_cents, description, created_by, sale_amount_cents,
            commission_rate_percent, service_path, status, order_submission_id,
            customer_name, order_reference)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending', $8, $9, $10)
         RETURNING id`,
        [
          order.profile_id,
          commissionCents,
          `Confirmed ${serviceLabel} order · ${order.order_reference}`.slice(0, 240),
          admin.id,
          saleAmountCents,
          commissionRate,
          order.service_path,
          order.order_submission_id,
          order.customer_name,
          order.order_reference,
        ],
      );
      const commissionId = inserted.rows[0]?.id;
      if (!commissionId) throw new Error('Commission record was not created.');

      await client.query(
        `UPDATE referral_order_attributions
         SET status = 'confirmed', sale_amount_cents = $1, commission_id = $2,
             reviewed_by = $3, reviewed_at = NOW()
         WHERE id = $4 AND status = 'pending'`,
        [saleAmountCents, commissionId, admin.id, attributionId],
      );
      await client.query('COMMIT');
      return res.status(201).json({
        saved: true,
        duplicate: false,
        commissionId,
        amountCents: commissionCents,
        saleAmountCents,
        commissionRatePercent: commissionRate,
        servicePath: order.service_path,
      });
    } catch {
      await client.query('ROLLBACK').catch(() => undefined);
      return res.status(500).json({ error: 'Unable to confirm the affiliate order.' });
    } finally {
      client.release();
    }
  });

  router.post('/affiliate-orders/:id/reject', requireAdmin, async (req, res) => {
    const attributionId = Number(req.params.id);
    const rawNote = req.body?.note;
    if (!Number.isSafeInteger(attributionId) || attributionId < 1
      || (rawNote !== undefined && typeof rawNote !== 'string')
      || (typeof rawNote === 'string' && rawNote.trim().length > 300)) {
      return res.status(400).json({ error: 'Invalid affiliate order review.' });
    }
    const admin = (req as AuthRequest).authUser!;
    try {
      const result = await pool.query(
        `UPDATE referral_order_attributions
         SET status = 'rejected', decision_note = $1, reviewed_by = $2, reviewed_at = NOW()
         WHERE id = $3 AND status = 'pending'
         RETURNING id`,
        [typeof rawNote === 'string' ? rawNote.trim() || null : null, admin.id, attributionId],
      );
      if (!result.rowCount) return res.status(409).json({ error: 'This affiliate order has already been reviewed or is unavailable.' });
      return res.json({ saved: true });
    } catch {
      return res.status(500).json({ error: 'Unable to reject the affiliate order.' });
    }
  });

  router.patch('/commissions/:id', requireAdmin, async (req, res) => {
    const id = Number(req.params.id);
    const status = req.body?.status;
    const expectedStatus = req.body?.expectedStatus;
    const rawReason = req.body?.reason;
    if (
      !Number.isSafeInteger(id)
      || id < 1
      || !['pending', 'approved', 'paid'].includes(status)
      || !['pending', 'approved', 'paid'].includes(expectedStatus)
      || (rawReason !== undefined && typeof rawReason !== 'string')
      || (typeof rawReason === 'string' && rawReason.trim().length > 300)
    ) {
      return res.status(400).json({ error: 'Invalid commission update.' });
    }
    const reason = typeof rawReason === 'string' ? rawReason.trim() || null : null;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const commission = await client.query<{ status: string }>(
        'SELECT status FROM referral_commissions WHERE id = $1 FOR UPDATE',
        [id],
      );
      if (!commission.rowCount) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Commission not found.' });
      }
      const admin = (req as AuthRequest).authUser!;
      const previousStatus = commission.rows[0].status;
      if (previousStatus !== expectedStatus) {
        await client.query('ROLLBACK');
        return res.status(409).json({
          error: 'This commission changed since it was loaded. Refresh the dashboard before trying again.',
          currentStatus: previousStatus,
        });
      }
      await client.query(
        `UPDATE referral_commissions SET status = $1, updated_at = NOW(),
           paid_at = CASE WHEN $1 = 'paid' THEN COALESCE(paid_at, NOW()) ELSE NULL END
         WHERE id = $2`,
        [status, id],
      );
      await client.query(
        `INSERT INTO referral_commission_status_history
           (commission_id, previous_status, new_status, changed_by, changed_by_email, reason)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [id, previousStatus, status, admin.id, admin.email, reason],
      );
      await client.query('COMMIT');
      res.json({ saved: true });
    } catch {
      await client.query('ROLLBACK').catch(() => undefined);
      res.status(500).json({ error: 'Unable to update commission.' });
    } finally {
      client.release();
    }
  });

  router.get('/commissions/:id/status-history', requireAdmin, async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) {
      return res.status(400).json({ error: 'Invalid commission.' });
    }
    try {
      const result = await pool.query(
        `SELECT id, commission_id, previous_status, new_status, changed_by,
            changed_by_email, changed_at, reason
         FROM referral_commission_status_history
         WHERE commission_id = $1
         ORDER BY changed_at DESC, id DESC`,
        [id],
      );
      res.json({ history: result.rows });
    } catch {
      res.status(500).json({ error: 'Unable to load commission status history.' });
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
    const idempotencyKey = validText(req.body?.idempotencyKey, 100);
    const calculationMode = req.body?.calculationMode === undefined ? 'manual' : req.body.calculationMode;
    const manualAmountCents = calculationMode === 'manual' ? zarToCents(req.body?.amount) : null;
    const saleAmountCents = calculationMode === 'sale' ? zarToCents(req.body?.saleAmount) : null;
    const servicePath = calculationMode === 'sale' ? validText(req.body?.servicePath, 300) : null;
    const description = validText(req.body?.description, 240);
    if (!Number.isSafeInteger(profileId) || profileId < 1 || !description) {
      return res.status(400).json({ error: 'Enter a referral and a description.' });
    }
    if (!/^[a-f\d-]{36}$/i.test(idempotencyKey)) {
      return res.status(400).json({ error: 'Refresh the page and try saving the commission again.' });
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
      const adminId = (req as AuthRequest).authUser!.id;
      const findSavedCommission = () => client.query<{
        id: number;
        profile_id: number;
        amount_cents: number | string;
        description: string;
        sale_amount_cents: number | string | null;
        commission_rate_percent: number | string | null;
        service_path: string | null;
      }>(
        `SELECT id, profile_id, amount_cents, description, sale_amount_cents,
            commission_rate_percent, service_path
         FROM referral_commissions
         WHERE created_by = $1 AND idempotency_key = $2`,
        [adminId, idempotencyKey],
      );
      const respondWithSavedCommission = async (saved: Awaited<ReturnType<typeof findSavedCommission>>) => {
        const commission = saved.rows[0];
        if (!commission) return false;
        const sameIntent = Number(commission.profile_id) === profileId
          && commission.description === description
          && (calculationMode === 'sale'
            ? Number(commission.sale_amount_cents) === saleAmountCents && commission.service_path === servicePath
            : commission.sale_amount_cents === null
              && commission.service_path === null
              && Number(commission.amount_cents) === manualAmountCents);
        if (!sameIntent) {
          await client.query('ROLLBACK');
          res.status(409).json({ error: 'This save request was already used for a different commission. Start a new commission entry.' });
          return true;
        }
        await client.query('COMMIT');
        res.status(200).json({
          saved: true,
          duplicate: true,
          commissionId: commission.id,
          amountCents: Number(commission.amount_cents),
          saleAmountCents: commission.sale_amount_cents === null ? null : Number(commission.sale_amount_cents),
          commissionRatePercent: commission.commission_rate_percent === null ? null : Number(commission.commission_rate_percent),
          servicePath: commission.service_path,
        });
        return true;
      };
      if (await respondWithSavedCommission(await findSavedCommission())) return;

      const profile = await client.query<{ commission_percent: number | string }>(
        'SELECT commission_percent FROM referral_profiles WHERE id = $1 AND is_active = TRUE FOR UPDATE',
        [profileId],
      );
      if (!profile.rowCount) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Active referral profile not found.' });
      }
      // A concurrent retry may have completed while this request waited for the profile lock.
      if (await respondWithSavedCommission(await findSavedCommission())) return;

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

      const inserted = await client.query<{ id: number }>(
        `INSERT INTO referral_commissions
           (profile_id, amount_cents, description, created_by, sale_amount_cents, commission_rate_percent, service_path, idempotency_key)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (created_by, idempotency_key) WHERE idempotency_key IS NOT NULL DO NOTHING
         RETURNING id`,
        [
          profileId,
          amountCents,
          description,
          adminId,
          calculationMode === 'sale' ? saleAmountCents : null,
          rateSnapshot,
          servicePathSnapshot,
          idempotencyKey,
        ],
      );
      if (!inserted.rowCount && await respondWithSavedCommission(await findSavedCommission())) return;
      await client.query('COMMIT');
      res.status(201).json({
        saved: true,
        duplicate: false,
        commissionId: inserted.rows[0]?.id,
        amountCents,
        saleAmountCents: calculationMode === 'sale' ? saleAmountCents : null,
        commissionRatePercent: rateSnapshot,
        servicePath: servicePathSnapshot,
      });
    } catch {
      await client.query('ROLLBACK').catch(() => undefined);
      res.status(500).json({ error: 'Unable to add commission.' });
    } finally {
      client.release();
    }
  });

  return router;
}
