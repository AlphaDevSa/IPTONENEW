import crypto from 'node:crypto';
import { mkdir, readFile, unlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Router, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import type { Pool, PoolClient } from 'pg';
import { createRateLimiter, requireAdmin } from './auth';
import { emailPattern } from './smtpSettings';
import { isValidTenDigitTelephone } from '../telephoneValidation';

export const CUSTOMER_APPLICATION_INVITE_BUSINESS_DAYS = 3;
export const CUSTOMER_APPLICATION_MAX_FILE_BYTES = 10 * 1024 * 1024;
export const CUSTOMER_APPLICATION_TERMS_URL = 'https://iptone.co.za/terms-and-conditions';

const applicationBusinessTimeZone = 'Africa/Johannesburg';
const applicationBusinessDateFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: applicationBusinessTimeZone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

const dateTimePartsInApplicationTimeZone = (date: Date) => {
  const parts = applicationBusinessDateFormatter.formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((entry) => entry.type === type)?.value);
  return {
    year: part('year'),
    month: part('month'),
    day: part('day'),
    hour: part('hour'),
    minute: part('minute'),
    second: part('second'),
  };
};

export const addApplicationBusinessDays = (start: Date, businessDays: number) => {
  if (!Number.isFinite(start.getTime()) || !Number.isInteger(businessDays) || businessDays < 0) {
    throw new RangeError('A valid start date and non-negative whole business-day count are required.');
  }

  const startParts = dateTimePartsInApplicationTimeZone(start);
  const targetDate = new Date(Date.UTC(startParts.year, startParts.month - 1, startParts.day));
  let daysRemaining = businessDays;
  while (daysRemaining > 0) {
    targetDate.setUTCDate(targetDate.getUTCDate() + 1);
    const weekday = targetDate.getUTCDay();
    if (weekday !== 0 && weekday !== 6) daysRemaining -= 1;
  }

  const localTimeAsUtc = Date.UTC(
    targetDate.getUTCFullYear(),
    targetDate.getUTCMonth(),
    targetDate.getUTCDate(),
    startParts.hour,
    startParts.minute,
    startParts.second,
  );
  const offsetParts = dateTimePartsInApplicationTimeZone(new Date(localTimeAsUtc));
  const localOffsetAsUtc = Date.UTC(
    offsetParts.year,
    offsetParts.month - 1,
    offsetParts.day,
    offsetParts.hour,
    offsetParts.minute,
    offsetParts.second,
  );
  const offsetMilliseconds = localOffsetAsUtc - localTimeAsUtc;
  return new Date(localTimeAsUtc - offsetMilliseconds + start.getUTCMilliseconds());
};

const publicSiteOrigin = 'https://iptone.co.za';
const temporaryUploadDirectory = path.join(os.tmpdir(), 'iptone-customer-application-uploads');

const isMissingApplicationDeliveryHistory = (error: unknown) => {
  if (!error || typeof error !== 'object') return false;
  const databaseError = error as { code?: unknown; message?: unknown };
  return databaseError.code === '42P01'
    && typeof databaseError.message === 'string'
    && databaseError.message.includes('customer_application_link_deliveries');
};

const isMissingCustomerReceiptTracking = (error: unknown) => {
  if (!error || typeof error !== 'object') return false;
  const databaseError = error as { code?: unknown; message?: unknown };
  return databaseError.code === '42703'
    && typeof databaseError.message === 'string'
    && (
      databaseError.message.includes('customer_receipt_delivery_status')
      || databaseError.message.includes('customer_receipt_attempted_at')
    );
};

const isMissingCustomerReceiptHistory = (error: unknown) => {
  if (!error || typeof error !== 'object') return false;
  const databaseError = error as { code?: unknown; message?: unknown };
  return databaseError.code === '42P01'
    && typeof databaseError.message === 'string'
    && databaseError.message.includes('customer_application_receipt_deliveries');
};

const customerApplicationReceiptLockKey = "hashtextextended('iptone:customer-application-receipt:' || $1::text, 0)";

const lockCustomerApplicationReceipt = async (client: PoolClient, applicationId: string | number) => {
  await client.query(`SELECT pg_advisory_lock(${customerApplicationReceiptLockKey})`, [applicationId]);
};

const tryLockCustomerApplicationReceipt = async (client: PoolClient, applicationId: string | number) => {
  const result = await client.query<{ acquired: boolean }>(
    `SELECT pg_try_advisory_lock(${customerApplicationReceiptLockKey}) AS acquired`,
    [applicationId],
  );
  return Boolean(result.rows[0]?.acquired);
};

const unlockCustomerApplicationReceipt = async (client: PoolClient, applicationId: string | number) => {
  const result = await client.query<{ released: boolean }>(
    `SELECT pg_advisory_unlock(${customerApplicationReceiptLockKey}) AS released`,
    [applicationId],
  );
  if (!result.rows[0]?.released) throw new Error('Customer application receipt lock was not released.');
};

const customerApplicationLinkEmailLockKey = "hashtextextended('iptone:customer-application-link-email:' || $1::text, 0)";
const customerApplicationLinkEmailCustomerQueueLockKey = "hashtextextended('iptone:customer-application-link-email-customer-queue:' || $1::text, 0)";

const tryLockCustomerApplicationLinkEmail = async (client: PoolClient, applicationId: string | number) => {
  const result = await client.query<{ acquired: boolean }>(
    `SELECT pg_try_advisory_lock(${customerApplicationLinkEmailLockKey}) AS acquired`,
    [applicationId],
  );
  return Boolean(result.rows[0]?.acquired);
};

const lockCustomerApplicationLinkEmailCustomerQueue = async (
  client: PoolClient,
  applicationId: string | number,
) => {
  await client.query(`SELECT pg_advisory_lock(${customerApplicationLinkEmailCustomerQueueLockKey})`, [applicationId]);
};

const unlockCustomerApplicationLinkEmailCustomerQueue = async (
  client: PoolClient,
  applicationId: string | number,
) => {
  const result = await client.query<{ released: boolean }>(
    `SELECT pg_advisory_unlock(${customerApplicationLinkEmailCustomerQueueLockKey}) AS released`,
    [applicationId],
  );
  if (!result.rows[0]?.released) throw new Error('Customer application link email customer queue lock was not released.');
};

const unlockCustomerApplicationLinkEmail = async (client: PoolClient, applicationId: string | number) => {
  const result = await client.query<{ released: boolean }>(
    `SELECT pg_advisory_unlock(${customerApplicationLinkEmailLockKey}) AS released`,
    [applicationId],
  );
  if (!result.rows[0]?.released) throw new Error('Customer application link email lock was not released.');
};

const recordCustomerReceiptAttempt = async (
  pool: Pool,
  applicationId: string | number,
  source: 'submission' | 'admin_resend',
  deliveryStatus: 'sent' | 'failed',
  attemptedAt: string | null,
) => {
  try {
    await pool.query(
      `INSERT INTO customer_application_receipt_deliveries
         (application_id, source, delivery_status, attempted_at)
       VALUES ($1, $2, $3, COALESCE($4::timestamptz, NOW()))`,
      [applicationId, source, deliveryStatus, attemptedAt],
    );
    return true;
  } catch (error) {
    console.warn(
      isMissingCustomerReceiptHistory(error)
        ? 'Customer application receipt history has not been deployed.'
        : 'Customer application receipt attempt could not be recorded.',
    );
    return false;
  }
};

const orderPaymentTotal = (fields: Record<string, unknown> | null, ...keys: string[]) => {
  if (!fields) return null;
  const normalizedFields = new Map(Object.entries(fields).map(([key, value]) => [
    key.toLowerCase().replace(/[_\s-]/g, ''),
    typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '',
  ]));
  for (const key of keys) {
    const value = normalizedFields.get(key.toLowerCase().replace(/[_\s-]/g, ''));
    if (value !== undefined && value !== '') return value;
  }
  return null;
};

const paymentTotalsFromOrderFields = (fields: Record<string, unknown> | null): CustomerApplicationPaymentTotals => ({
  amountDueNow: orderPaymentTotal(fields, 'total_due_now', 'total_signup_cost', 'upfront_payment_due'),
  monthlyRecurring: orderPaymentTotal(fields, 'monthly_recurring', 'monthly_cost'),
});

const documentDefinitions = {
  proofOfAddress: { label: 'Proof of address', requiredFor: ['individual', 'company'] },
  idDocument: { label: 'ID document or passport', requiredFor: ['individual', 'company'] },
  companyRegistration: { label: 'Company registration document', requiredFor: ['company'] },
} as const;

type DocumentKey = keyof typeof documentDefinitions;
type ApplicantType = 'individual' | 'company';
type CustomerApplicationPaymentTotals = {
  amountDueNow: string | null;
  monthlyRecurring: string | null;
};
type ApplicationDocument = {
  contentType: 'application/pdf' | 'image/jpeg' | 'image/png';
  extension: 'pdf' | 'jpg' | 'png';
  size: number;
};

export type CustomerApplicationEmailAttachment = {
  filename: string;
  contentType: ApplicationDocument['contentType'];
  content: Buffer;
};

export type CustomerApplicationSubmissionEmail = {
  reference: string;
  details: CustomerApplicationDetails;
  attachments: CustomerApplicationEmailAttachment[];
};

export type CustomerApplicationEmailDelivery = {
  adminNotificationsSent: boolean;
  customerConfirmationSent: boolean;
};

export type CustomerApplicationInvite = {
  reference: string;
  path: string;
  expiresAt: string;
  emailType?: 'initial' | 'replacement' | 'reminder';
};

export type CustomerApplicationDetails = {
  applicantType: ApplicantType;
  fullName: string;
  email: string;
  phone: string;
  whatsappNumber: string;
  addressLine1: string;
  addressLine2: string;
  suburb: string;
  city: string;
  province: string;
  postalCode: string;
  country: 'South Africa';
  idDocumentType: 'id' | 'passport';
  idNumber: string;
  companyName: string;
  companyRegistrationNumber: string;
  termsAccepted: boolean;
  termsAcceptedAt: string;
  termsUrl: string;
};

const provinceNames = new Set([
  'Eastern Cape',
  'Free State',
  'Gauteng',
  'KwaZulu-Natal',
  'Limpopo',
  'Mpumalanga',
  'Northern Cape',
  'North West',
  'Western Cape',
]);

const referenceForSubmission = (submissionId: number | string, date = new Date()) =>
  `IPT-${date.getUTCFullYear()}-${String(submissionId).padStart(6, '0')}`;

const hashAccessToken = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

const applicationEncryptionKey = () => {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error('Application encryption is not configured.');
  return crypto.createHash('sha256').update(`iptone-customer-application-v1:${secret}`).digest();
};

const encryptDetails = (details: CustomerApplicationDetails) => {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', applicationEncryptionKey(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(details), 'utf8'),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString('base64');
};

const decryptDetails = (payload: string): CustomerApplicationDetails => {
  const value = Buffer.from(payload, 'base64');
  if (value.length < 29) throw new Error('Stored application data is invalid.');
  const iv = value.subarray(0, 12);
  const authTag = value.subarray(12, 28);
  const ciphertext = value.subarray(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', applicationEncryptionKey(), iv);
  decipher.setAuthTag(authTag);
  return JSON.parse(Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]).toString('utf8')) as CustomerApplicationDetails;
};

const encryptDocument = (contents: Buffer) => {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', applicationEncryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(contents), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]);
};

const decryptDocument = (payload: Buffer) => {
  if (payload.length < 29) throw new Error('Stored application document is invalid.');
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    applicationEncryptionKey(),
    payload.subarray(0, 12),
  );
  decipher.setAuthTag(payload.subarray(12, 28));
  return Buffer.concat([
    decipher.update(payload.subarray(28)),
    decipher.final(),
  ]);
};

const makeApplicationPath = (token: string) =>
  `/customer-application#token=${encodeURIComponent(token)}`;

type ReplacementDeliverySource = 'customer' | 'admin';

const createReplacementDeliveryAttempt = async (
  pool: Pool,
  applicationId: number | string,
  source: ReplacementDeliverySource,
) => {
  const result = await pool.query<{ id: string }>(
    `INSERT INTO customer_application_link_deliveries (application_id, source)
     VALUES ($1, $2)
     RETURNING id::text AS id`,
    [applicationId, source],
  );
  const attemptId = result.rows[0]?.id;
  if (!attemptId) throw new Error('Unable to record customer application link delivery.');
  return attemptId;
};

const markReplacementDeliverySent = async (pool: Pool, attemptId: string) => {
  await pool.query(
    `UPDATE customer_application_link_deliveries
     SET delivery_status = 'sent'
     WHERE id = $1`,
    [attemptId],
  );
};

export async function createCustomerApplicationInvite(
  pool: Pool,
  orderSubmissionId: number | string,
  formKey: string,
): Promise<CustomerApplicationInvite> {
  const token = crypto.randomBytes(32).toString('base64url');
  const reference = referenceForSubmission(orderSubmissionId);
  const expiresAt = addApplicationBusinessDays(new Date(), CUSTOMER_APPLICATION_INVITE_BUSINESS_DAYS);
  await pool.query(
    `INSERT INTO customer_applications
       (order_submission_id, order_reference, form_key, token_hash, expires_at)
     VALUES ($1, $2, $3, $4, $5)`,
    [orderSubmissionId, reference, formKey, hashAccessToken(token), expiresAt],
  );
  return { reference, path: makeApplicationPath(token), expiresAt: expiresAt.toISOString() };
}

const normalizeReference = (value: unknown) =>
  typeof value === 'string' ? value.trim().toUpperCase().slice(0, 40) : '';

const normalizeToken = (value: unknown) =>
  typeof value === 'string' && /^[A-Za-z0-9_-]{40,64}$/.test(value) ? value : '';

const textField = (body: Record<string, unknown>, key: string, maxLength: number) =>
  typeof body[key] === 'string' ? body[key].trim().slice(0, maxLength) : '';

const validateApplicationDetails = (body: Record<string, unknown>) => {
  const applicantType = body.applicantType === 'company' ? 'company' : body.applicantType === 'individual' ? 'individual' : '';
  const idDocumentType = body.idDocumentType === 'passport' ? 'passport' : body.idDocumentType === 'id' ? 'id' : '';
  const details: CustomerApplicationDetails = {
    applicantType: applicantType as ApplicantType,
    fullName: textField(body, 'fullName', 160),
    email: textField(body, 'email', 254).toLowerCase(),
    phone: textField(body, 'phone', 40),
    whatsappNumber: textField(body, 'whatsappNumber', 40),
    addressLine1: textField(body, 'addressLine1', 160),
    addressLine2: textField(body, 'addressLine2', 160),
    suburb: textField(body, 'suburb', 120),
    city: textField(body, 'city', 120),
    province: textField(body, 'province', 40),
    postalCode: textField(body, 'postalCode', 10),
    country: 'South Africa',
    idDocumentType: idDocumentType as CustomerApplicationDetails['idDocumentType'],
    idNumber: textField(body, 'idNumber', 40),
    companyName: textField(body, 'companyName', 160),
    companyRegistrationNumber: textField(body, 'companyRegistrationNumber', 80),
    termsAccepted: body.termsAccepted === 'true',
    termsAcceptedAt: new Date().toISOString(),
    termsUrl: CUSTOMER_APPLICATION_TERMS_URL,
  };

  if (
    !applicantType
    || !idDocumentType
    || !details.fullName
    || !emailPattern.test(details.email)
    || !isValidTenDigitTelephone(details.phone)
    || !isValidTenDigitTelephone(details.whatsappNumber)
    || !details.addressLine1
    || !details.addressLine2
    || !details.suburb
    || !details.city
    || !provinceNames.has(details.province)
    || !/^\d{4}$/.test(details.postalCode)
    || !details.idNumber
  ) return null;

  if (
    applicantType === 'company'
    && (!details.companyName || !details.companyRegistrationNumber)
  ) return null;

  if (applicantType === 'individual' && (details.companyName || details.companyRegistrationNumber)) return null;
  return details;
};

const upload = multer({
  storage: multer.diskStorage({
    destination: (_request, _file, callback) => {
      void mkdir(temporaryUploadDirectory, { recursive: true })
        .then(() => callback(null, temporaryUploadDirectory))
        .catch((error: unknown) => callback(error as Error, temporaryUploadDirectory));
    },
    filename: (_request, _file, callback) => callback(null, crypto.randomUUID()),
  }),
  limits: {
    fileSize: CUSTOMER_APPLICATION_MAX_FILE_BYTES,
    files: 3,
    fields: 24,
    parts: 30,
  },
  fileFilter: (_request, file, callback) => {
    const allowedMimeTypes = new Set(['application/pdf', 'image/jpeg', 'image/png']);
    if (!allowedMimeTypes.has(file.mimetype)) {
      callback(new Error('Upload PDF, JPG, or PNG files only.'));
      return;
    }
    callback(null, true);
  },
});

const uploadedFiles = (request: Request) => {
  const files = request.files;
  if (!files || Array.isArray(files)) return {} as Record<DocumentKey, Express.Multer.File[]>;
  return files as Record<DocumentKey, Express.Multer.File[]>;
};

const cleanupLocalFiles = async (request: Request) => {
  const files = uploadedFiles(request);
  await Promise.all(Object.values(files).flat().map((file) => unlink(file.path).catch(() => undefined)));
};

const parseUploads = (request: Request, response: Response, next: NextFunction) => {
  upload.fields([
    { name: 'proofOfAddress', maxCount: 1 },
    { name: 'idDocument', maxCount: 1 },
    { name: 'companyRegistration', maxCount: 1 },
  ])(request, response, (error) => {
    if (!error) {
      next();
      return;
    }
    void cleanupLocalFiles(request).finally(() => {
      response.status(400).json({ error: error.message || 'One or more uploads could not be accepted.' });
    });
  });
};

const detectDocumentType = async (file: Express.Multer.File) => {
  const bytes = await readFile(file.path);
  if (bytes.subarray(0, 5).toString('ascii') === '%PDF-') {
    return file.mimetype === 'application/pdf'
      ? { contentType: 'application/pdf' as const, extension: 'pdf' as const }
      : null;
  }
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    return file.mimetype === 'image/png'
      ? { contentType: 'image/png' as const, extension: 'png' as const }
      : null;
  }
  if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) {
    return file.mimetype === 'image/jpeg'
      ? { contentType: 'image/jpeg' as const, extension: 'jpg' as const }
      : null;
  }
  return null;
};

const hasValidInvite = async (pool: Pool, token: string, reference: string) => {
  const result = await pool.query(
    `SELECT id FROM customer_applications
     WHERE token_hash = $1 AND order_reference = $2
       AND expires_at > NOW() AND submitted_at IS NULL`,
    [hashAccessToken(token), reference],
  );
  return result.rowCount === 1;
};

export function createCustomerApplicationRouter(
  pool: Pool,
  sendInvite: (email: string, invite: CustomerApplicationInvite) => Promise<void> = async () => {
    throw new Error('Customer application email delivery is not configured.');
  },
  sendSubmission: (submission: CustomerApplicationSubmissionEmail) => Promise<CustomerApplicationEmailDelivery> = async () => ({
    adminNotificationsSent: false,
    customerConfirmationSent: false,
  }),
) {
  const router = Router();
  const verifyLimiter = createRateLimiter('customer-application-verify', 10, 10 * 60 * 1000);
  const submitLimiter = createRateLimiter('customer-application-submit', 5, 15 * 60 * 1000);
  const replacementLimiter = createRateLimiter('customer-application-replacement', 5, 15 * 60 * 1000);

  router.post('/replacement', replacementLimiter, async (request, response) => {
    const reference = normalizeReference(request.body?.reference);
    const email = typeof request.body?.email === 'string'
      ? request.body.email.trim().toLowerCase().slice(0, 254)
      : '';
    const acknowledgement = {
      message: 'If the details match a pending application, we’ll email a replacement link. If it does not arrive, contact IPT One.',
    };
    if (!/^IPT-\d{4}-\d{6,}$/.test(reference) || !emailPattern.test(email)) {
      return response.status(202).json(acknowledgement);
    }

    let lockClient: PoolClient | undefined;
    let customerQueueLockAcquired = false;
    let linkEmailLockAcquired = false;
    let applicationId: string | undefined;
    try {
      const application = await pool.query<{ id: string }>(
        `SELECT ca.id::text AS id
         FROM customer_applications ca
         JOIN form_submissions fs ON fs.id = ca.order_submission_id
         WHERE ca.order_reference = $1
           AND LOWER(TRIM(fs.submitted_email)) = $2
           AND ca.expires_at > NOW() AND ca.submitted_at IS NULL
         LIMIT 1`,
        [reference, email],
      );
      applicationId = application.rows[0]?.id;
      if (!applicationId) return response.status(202).json(acknowledgement);

      lockClient = await pool.connect();
      await lockCustomerApplicationLinkEmailCustomerQueue(lockClient, applicationId);
      customerQueueLockAcquired = true;
      linkEmailLockAcquired = await tryLockCustomerApplicationLinkEmail(lockClient, applicationId);
      if (!linkEmailLockAcquired) return response.status(202).json(acknowledgement);

      const token = crypto.randomBytes(32).toString('base64url');
      const expiresAt = addApplicationBusinessDays(new Date(), CUSTOMER_APPLICATION_INVITE_BUSINESS_DAYS);
      const result = await lockClient.query<{
        id: string;
        order_reference: string;
        submitted_email: string;
      }>(
        `UPDATE customer_applications ca
         SET token_hash = $3, expires_at = $4
         FROM form_submissions fs
         WHERE fs.id = ca.order_submission_id
           AND ca.id = $5
           AND ca.order_reference = $1
           AND LOWER(TRIM(fs.submitted_email)) = $2
           AND ca.expires_at > NOW() AND ca.submitted_at IS NULL
         RETURNING ca.id::text AS id, ca.order_reference, LOWER(TRIM(fs.submitted_email)) AS submitted_email`,
        [reference, email, hashAccessToken(token), expiresAt, applicationId],
      );
      const row = result.rows[0];
      if (row?.submitted_email && emailPattern.test(row.submitted_email)) {
        const attemptResult = await lockClient.query<{ id: string }>(
          `INSERT INTO customer_application_link_deliveries (application_id, source)
           VALUES ($1, $2)
           RETURNING id::text AS id`,
          [result.rows[0].id, 'customer'],
        );
        const attemptId = attemptResult.rows[0]?.id;
        if (!attemptId) throw new Error('Unable to record customer application link delivery.');
        try {
          await sendInvite(row.submitted_email, {
            reference: row.order_reference,
            path: makeApplicationPath(token),
            expiresAt: expiresAt.toISOString(),
          });
          await lockClient.query(
            `UPDATE customer_application_link_deliveries
             SET delivery_status = 'sent'
             WHERE id = $1`,
            [attemptId],
          );
        } catch {
          console.warn('Customer application replacement email delivery failed.');
        }
      }
      return response.status(202).json(acknowledgement);
    } catch {
      console.warn('Unable to process a customer application replacement request.');
      return response.status(202).json(acknowledgement);
    } finally {
      if (lockClient) {
        let discardClient = false;
        if (linkEmailLockAcquired && applicationId) {
          try {
            await unlockCustomerApplicationLinkEmail(lockClient, applicationId);
          } catch {
            console.warn('Customer application link email lock could not be released; discarding its database connection.');
            discardClient = true;
          }
        }
        if (customerQueueLockAcquired && applicationId) {
          try {
            await unlockCustomerApplicationLinkEmailCustomerQueue(lockClient, applicationId);
          } catch {
            console.warn('Customer application link email queue lock could not be released; discarding its database connection.');
            discardClient = true;
          }
        }
        lockClient.release(discardClient);
      }
    }
  });

  router.post('/verify', verifyLimiter, async (request, response) => {
    const token = normalizeToken(request.body?.token);
    const reference = normalizeReference(request.body?.reference);
    if (!token || !/^IPT-\d{4}-\d{6,}$/.test(reference)) return response.json({ valid: false });
    try {
      response.json({ valid: await hasValidInvite(pool, token, reference) });
    } catch {
      response.status(500).json({ error: 'Unable to verify this application link.' });
    }
  });

  router.post('/submit', submitLimiter, parseUploads, async (request, response) => {
    let client: PoolClient | undefined;
    let receiptLockAcquired = false;
    let receiptLockApplicationId: string | undefined;
    try {
      const token = normalizeToken(request.body?.token);
      const reference = normalizeReference(request.body?.reference);
      if (!token || !/^IPT-\d{4}-\d{6,}$/.test(reference) || !await hasValidInvite(pool, token, reference)) {
        return response.status(403).json({ error: 'This application link or reference is invalid, expired, or already used.' });
      }

      const details = validateApplicationDetails(request.body || {});
      if (!details) return response.status(400).json({ error: 'Check the required application details and try again.' });
      if (request.body?.termsAccepted !== 'true') {
        return response.status(400).json({ error: 'You must accept the Terms and Conditions before submitting.' });
      }

      const files = uploadedFiles(request);
      const filesToStore: { key: DocumentKey; file: Express.Multer.File; contentType: ApplicationDocument['contentType']; extension: ApplicationDocument['extension'] }[] = [];
      for (const key of Object.keys(documentDefinitions) as DocumentKey[]) {
        const file = files[key]?.[0];
        const required = (documentDefinitions[key].requiredFor as readonly ApplicantType[]).includes(details.applicantType);
        if (!file && required) {
          return response.status(400).json({ error: `${documentDefinitions[key].label} is required.` });
        }
        if (!file) continue;
        const detectedType = await detectDocumentType(file);
        if (!detectedType || file.size > CUSTOMER_APPLICATION_MAX_FILE_BYTES) {
          return response.status(400).json({ error: `${documentDefinitions[key].label} must be a valid PDF, JPG, or PNG no larger than 10 MB.` });
        }
        filesToStore.push({ key, file, ...detectedType });
      }

      client = await pool.connect();
      await client.query('BEGIN');
      const locked = await client.query<{ id: string }>(
        `SELECT id::text AS id FROM customer_applications
         WHERE token_hash = $1 AND order_reference = $2
           AND expires_at > NOW() AND submitted_at IS NULL
         FOR UPDATE`,
        [hashAccessToken(token), reference],
      );
      if (!locked.rowCount) {
        await client.query('ROLLBACK');
        return response.status(409).json({ error: 'This application link has already been used or has expired.' });
      }

      const applicationId = locked.rows[0].id;
      receiptLockApplicationId = applicationId;
      const documents: Partial<Record<DocumentKey, ApplicationDocument>> = {};
      const emailAttachments: CustomerApplicationEmailAttachment[] = [];
      for (const { key, file, contentType, extension } of filesToStore) {
        const contents = await readFile(file.path);
        const encryptedContent = encryptDocument(contents);
        await client.query(
          `INSERT INTO customer_application_documents
             (application_id, document_key, content_type, extension, byte_size, encrypted_content)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [applicationId, key, contentType, extension, file.size, encryptedContent],
        );
        documents[key] = { contentType, extension, size: file.size };
        const filenamePrefix = {
          proofOfAddress: 'proof-of-address',
          idDocument: 'id-document',
          companyRegistration: 'company-registration',
        }[key];
        emailAttachments.push({
          filename: `${filenamePrefix}.${extension}`,
          contentType,
          content: contents,
        });
      }

      const updated = await client.query(
        `UPDATE customer_applications
         SET application_data_encrypted = $1, documents = $2::jsonb, submitted_at = NOW()
         WHERE id = $3 AND token_hash = $4 AND order_reference = $5
           AND expires_at > NOW() AND submitted_at IS NULL
         RETURNING submitted_at`,
        [encryptDetails(details), JSON.stringify(documents), applicationId, hashAccessToken(token), reference],
      );
      if (!updated.rowCount) {
        await client.query('ROLLBACK');
        return response.status(409).json({ error: 'This application link has already been used or has expired.' });
      }
      await lockCustomerApplicationReceipt(client, applicationId);
      receiptLockAcquired = true;
      await client.query('COMMIT');
      let emailDelivery: CustomerApplicationEmailDelivery = {
        adminNotificationsSent: false,
        customerConfirmationSent: false,
      };
      try {
        emailDelivery = await sendSubmission({ reference, details, attachments: emailAttachments });
      } catch {
        console.warn('Customer application email notification failed.');
      }
      const customerReceiptStatus = emailDelivery.customerConfirmationSent ? 'sent' : 'failed';
      let customerReceiptAttemptedAt: string | null = null;
      try {
        const receiptUpdate = await pool.query<{ customer_receipt_attempted_at: string }>(
          `UPDATE customer_applications
           SET customer_receipt_delivery_status = $1,
               customer_receipt_attempted_at = NOW()
           WHERE id = $2 AND submitted_at IS NOT NULL
           RETURNING customer_receipt_attempted_at`,
          [customerReceiptStatus, applicationId],
        );
        customerReceiptAttemptedAt = receiptUpdate.rows[0]?.customer_receipt_attempted_at || null;
      } catch {
        console.warn('Customer application receipt delivery status could not be recorded.');
      }
      await recordCustomerReceiptAttempt(pool, applicationId, 'submission', customerReceiptStatus, customerReceiptAttemptedAt);
      response.status(201).json({
        submitted: true,
        reference,
        submittedAt: updated.rows[0].submitted_at,
        customerReceiptStatus,
        customerReceiptAttemptedAt,
        ...emailDelivery,
      });
    } catch {
      if (client) await client.query('ROLLBACK').catch(() => undefined);
      console.warn('Customer application submission failed.');
      response.status(500).json({ error: 'We could not save your application. Please try again.' });
    } finally {
      if (client) {
        let discardClient = false;
        if (receiptLockAcquired) {
          if (receiptLockApplicationId) {
            try {
              await unlockCustomerApplicationReceipt(client, receiptLockApplicationId);
            } catch {
              console.warn('Customer application receipt lock could not be released; discarding its database connection.');
              discardClient = true;
            }
          }
        }
        client.release(discardClient);
      }
      await cleanupLocalFiles(request);
    }
  });

  return router;
}

export function createAdminCustomerApplicationsRouter(
  pool: Pool,
  sendInvite: (email: string, invite: CustomerApplicationInvite) => Promise<void> = async () => {
    throw new Error('Customer application email delivery is not configured.');
  },
  sendReceipt: (submission: CustomerApplicationSubmissionEmail) => Promise<boolean> = async () => {
    throw new Error('Customer application receipt delivery is not configured.');
  },
) {
  const router = Router();
  const resendLimiter = createRateLimiter('admin-customer-application-resend', 5, 15 * 60 * 1000);
  const receiptResendLimiter = createRateLimiter('admin-customer-application-receipt-resend', 5, 15 * 60 * 1000);
  const copyLinkLimiter = createRateLimiter('admin-customer-application-copy-link', 5, 15 * 60 * 1000);
  router.use(requireAdmin);

  router.get('/', async (_request, response) => {
    try {
      let includeDeliveryHistory = true;
      let includeReceiptTracking = true;
      let result;
      while (true) {
        try {
          result = await pool.query(
            `SELECT ca.id::text AS id, ca.order_reference AS reference, ca.form_key AS "formKey",
                    ca.created_at AS "createdAt", ca.expires_at AS "expiresAt",
                    ca.submitted_at AS "submittedAt", fs.form_name AS "orderName",
                    fs.submitted_email AS "customerEmail",
                    ${includeReceiptTracking
                      ? 'ca.customer_receipt_delivery_status'
                      : 'NULL::text'} AS "customerReceiptStatus",
                    ${includeReceiptTracking
                      ? 'ca.customer_receipt_attempted_at'
                      : 'NULL::timestamptz'} AS "customerReceiptAttemptedAt",
                    (SELECT COUNT(*)::int
                     FROM jsonb_object_keys(COALESCE(ca.documents, '{}'::jsonb))) AS "documentCount",
                    ${includeDeliveryHistory
                      ? 'latest_delivery.delivery_status'
                      : 'NULL::text'} AS "latestDeliveryStatus",
                    ${includeDeliveryHistory
                      ? 'latest_delivery.attempted_at'
                      : 'NULL::timestamptz'} AS "latestDeliveryAt"
             FROM customer_applications ca
             LEFT JOIN form_submissions fs ON fs.id = ca.order_submission_id
             ${includeDeliveryHistory ? `LEFT JOIN LATERAL (
               SELECT delivery_status, attempted_at
               FROM customer_application_link_deliveries
               WHERE application_id = ca.id
               ORDER BY attempted_at DESC, id DESC
               LIMIT 1
             ) latest_delivery ON TRUE` : ''}
             ORDER BY ca.created_at DESC
             LIMIT 500`,
          );
          break;
        } catch (error) {
          if (includeDeliveryHistory && isMissingApplicationDeliveryHistory(error)) {
            includeDeliveryHistory = false;
            continue;
          }
          if (includeReceiptTracking && isMissingCustomerReceiptTracking(error)) {
            includeReceiptTracking = false;
            continue;
          }
          throw error;
        }
      }
      response.json({ applications: result.rows });
    } catch {
      response.status(500).json({ error: 'Unable to load customer applications.' });
    }
  });

  router.get('/:id', async (request, response) => {
    if (!/^\d+$/.test(request.params.id)) return response.status(400).json({ error: 'Invalid application record.' });
    try {
      const loadApplication = async (
        includeDeliveryHistory: boolean,
        includeReceiptTracking: boolean,
        includeReceiptHistory: boolean,
      ) => pool.query<{
        id: string;
        order_reference: string;
        form_key: string;
        created_at: string;
        expires_at: string;
        submitted_at: string | null;
        customer_receipt_status: 'sent' | 'failed' | null;
        customer_receipt_attempted_at: string | null;
        application_data_encrypted: string | null;
        documents: Partial<Record<DocumentKey, ApplicationDocument>>;
        order_fields: Record<string, unknown> | null;
        delivery_attempts: {
          id: string;
          source: ReplacementDeliverySource;
          delivery_status: 'sent' | 'failed';
          attempted_at: string;
        }[];
        receipt_attempts: {
          id: string;
          source: 'submission' | 'admin_resend';
          delivery_status: 'sent' | 'failed';
          attempted_at: string;
        }[];
        form_name: string | null;
        submitted_email: string | null;
      }>(
        `SELECT ca.id::text, ca.order_reference, ca.form_key, ca.created_at, ca.expires_at,
                ca.submitted_at,
                ${includeReceiptTracking
                  ? 'ca.customer_receipt_delivery_status'
                  : 'NULL::text'} AS customer_receipt_status,
                ${includeReceiptTracking
                  ? 'ca.customer_receipt_attempted_at'
                  : 'NULL::timestamptz'} AS customer_receipt_attempted_at,
                ca.application_data_encrypted, ca.documents,
                fs.form_name, fs.submitted_email, fs.fields AS order_fields,
                ${includeDeliveryHistory
                  ? `COALESCE(
                       (
                         SELECT json_agg(
                           json_build_object(
                             'id', delivery.id::text,
                             'source', delivery.source,
                             'delivery_status', delivery.delivery_status,
                             'attempted_at', delivery.attempted_at
                           )
                           ORDER BY delivery.attempted_at DESC, delivery.id DESC
                         )
                         FROM customer_application_link_deliveries delivery
                         WHERE delivery.application_id = ca.id
                       ),
                       '[]'::json
                     )`
                  : `'[]'::json`} AS delivery_attempts,
                ${includeReceiptHistory
                  ? `COALESCE(
                       (
                         SELECT json_agg(
                           json_build_object(
                             'id', receipt.id::text,
                             'source', receipt.source,
                             'delivery_status', receipt.delivery_status,
                             'attempted_at', receipt.attempted_at
                           )
                           ORDER BY receipt.attempted_at DESC, receipt.id DESC
                         )
                         FROM customer_application_receipt_deliveries receipt
                         WHERE receipt.application_id = ca.id
                       ),
                       '[]'::json
                     )`
                  : `'[]'::json`} AS receipt_attempts
         FROM customer_applications ca
         LEFT JOIN form_submissions fs ON fs.id = ca.order_submission_id
         WHERE ca.id = $1`,
        [request.params.id],
      );
      let includeDeliveryHistory = true;
      let includeReceiptTracking = true;
      let includeReceiptHistory = true;
      let result: Awaited<ReturnType<typeof loadApplication>>;
      while (true) {
        try {
          result = await loadApplication(includeDeliveryHistory, includeReceiptTracking, includeReceiptHistory);
          break;
        } catch (error) {
          if (includeDeliveryHistory && isMissingApplicationDeliveryHistory(error)) {
            includeDeliveryHistory = false;
            continue;
          }
          if (includeReceiptTracking && isMissingCustomerReceiptTracking(error)) {
            includeReceiptTracking = false;
            continue;
          }
          if (includeReceiptHistory && isMissingCustomerReceiptHistory(error)) {
            includeReceiptHistory = false;
            continue;
          }
          throw error;
        }
      }
      const row = result.rows[0];
      if (!row) return response.status(404).json({ error: 'Customer application not found.' });
      let details: CustomerApplicationDetails | null = null;
      if (row.application_data_encrypted) details = decryptDetails(row.application_data_encrypted);
      const documents = Object.fromEntries(
        Object.entries(row.documents || {}).map(([key, document]) => {
          const documentKey = key as DocumentKey;
          return [key, {
            label: documentDefinitions[documentKey]?.label || 'Application document',
            size: document?.size || 0,
          }];
        }),
      );
      response.json({
        application: {
          id: row.id,
          reference: row.order_reference,
          formKey: row.form_key,
          orderName: row.form_name,
          customerEmail: row.submitted_email,
          createdAt: row.created_at,
          expiresAt: row.expires_at,
          submittedAt: row.submitted_at,
          customerReceiptStatus: row.customer_receipt_status,
          customerReceiptAttemptedAt: row.customer_receipt_attempted_at,
          deliveryAttempts: row.delivery_attempts,
          receiptAttempts: row.receipt_attempts || [],
          paymentTotals: paymentTotalsFromOrderFields(row.order_fields),
          details,
          documents,
        },
      });
    } catch {
      response.status(500).json({ error: 'Unable to load customer application details.' });
    }
  });

  router.post('/:id/receipt/resend', receiptResendLimiter, async (request, response) => {
    const applicationId = Array.isArray(request.params.id) ? request.params.id[0] : request.params.id;
    if (!/^\d+$/.test(applicationId)) return response.status(400).json({ error: 'Invalid application record.' });

    let lockClient: PoolClient | undefined;
    let receiptLockAcquired = false;
    try {
      lockClient = await pool.connect();
      receiptLockAcquired = await tryLockCustomerApplicationReceipt(lockClient, applicationId);
      if (!receiptLockAcquired) {
        return response.status(409).json({
          error: 'A customer receipt is already being sent for this application. Wait a moment and check the latest status before trying again.',
        });
      }

      const result = await pool.query<{
        order_reference: string;
        application_data_encrypted: string | null;
      }>(
        `SELECT order_reference, application_data_encrypted
         FROM customer_applications
         WHERE id = $1 AND submitted_at IS NOT NULL`,
        [applicationId],
      );
      const row = result.rows[0];
      if (!row) {
        return response.status(409).json({ error: 'Only submitted applications can receive a completed-application receipt.' });
      }
      if (!row.application_data_encrypted) {
        return response.status(409).json({ error: 'The submitted application details are unavailable for receipt delivery.' });
      }
      const details = decryptDetails(row.application_data_encrypted);
      if (!emailPattern.test(details.email)) {
        return response.status(409).json({ error: 'The submitted application does not have a valid customer email address.' });
      }

      const documentsResult = await pool.query<{
        document_key: string;
        content_type: string;
        extension: string;
        encrypted_content: Buffer;
      }>(
        `SELECT document_key, content_type, extension, encrypted_content
         FROM customer_application_documents
         WHERE application_id = $1
         ORDER BY document_key`,
        [applicationId],
      );
      const filenamePrefixes: Record<DocumentKey, string> = {
        proofOfAddress: 'proof-of-address',
        idDocument: 'id-document',
        companyRegistration: 'company-registration',
      };
      const attachments = documentsResult.rows.map((document) => {
        if (!Object.prototype.hasOwnProperty.call(documentDefinitions, document.document_key)) {
          throw new Error('Stored customer application document has an invalid key.');
        }
        const documentKey = document.document_key as DocumentKey;
        if (!['application/pdf', 'image/jpeg', 'image/png'].includes(document.content_type)
          || !['pdf', 'jpg', 'png'].includes(document.extension)) {
          throw new Error('Stored customer application document has invalid metadata.');
        }
        return {
          filename: `${filenamePrefixes[documentKey]}.${document.extension}`,
          contentType: document.content_type as ApplicationDocument['contentType'],
          content: decryptDocument(document.encrypted_content),
        };
      });

      let sent = false;
      try {
        sent = await sendReceipt({ reference: row.order_reference, details, attachments });
      } catch {
        console.warn('Customer application receipt resend failed.');
      }

      const receiptStatus = sent ? 'sent' : 'failed';
      const receiptUpdate = await pool.query<{ customer_receipt_attempted_at: string }>(
        `UPDATE customer_applications
         SET customer_receipt_delivery_status = $1,
             customer_receipt_attempted_at = NOW()
         WHERE id = $2 AND submitted_at IS NOT NULL
         RETURNING customer_receipt_attempted_at`,
        [receiptStatus, applicationId],
      );
      const attemptedAt = receiptUpdate.rows[0]?.customer_receipt_attempted_at;
      if (!attemptedAt) {
        return response.status(409).json({ error: 'The submitted application is no longer available to record this receipt attempt.' });
      }
      await recordCustomerReceiptAttempt(pool, applicationId, 'admin_resend', receiptStatus, attemptedAt);
      if (!sent) {
        return response.status(502).json({
          error: 'The completed-application receipt could not be sent. The latest delivery result was recorded as failed.',
          customerReceiptStatus: receiptStatus,
          customerReceiptAttemptedAt: attemptedAt,
        });
      }
      return response.json({
        sent: true,
        customerReceiptStatus: receiptStatus,
        customerReceiptAttemptedAt: attemptedAt,
      });
    } catch {
      console.warn('Unable to resend a completed customer application receipt.');
      return response.status(500).json({ error: 'Unable to resend the completed-application receipt.' });
    } finally {
      if (lockClient) {
        let discardClient = false;
        if (receiptLockAcquired) {
          try {
            await unlockCustomerApplicationReceipt(lockClient, applicationId);
          } catch {
            console.warn('Customer application receipt lock could not be released; discarding its database connection.');
            discardClient = true;
          }
        }
        lockClient.release(discardClient);
      }
    }
  });

  router.post('/:id/link', copyLinkLimiter, async (request, response) => {
    const applicationId = Array.isArray(request.params.id) ? request.params.id[0] : request.params.id;
    if (!/^\d+$/.test(applicationId)) return response.status(400).json({ error: 'Invalid application record.' });

    const token = crypto.randomBytes(32).toString('base64url');
    const expiresAt = addApplicationBusinessDays(new Date(), CUSTOMER_APPLICATION_INVITE_BUSINESS_DAYS);
    try {
      const result = await pool.query<{
        order_reference: string;
      }>(
        `UPDATE customer_applications ca
         SET token_hash = $2, expires_at = $3
         WHERE ca.id = $1 AND ca.expires_at > NOW() AND ca.submitted_at IS NULL
         RETURNING ca.order_reference`,
        [applicationId, hashAccessToken(token), expiresAt],
      );
      const row = result.rows[0];
      if (!row) {
        return response.status(409).json({
          error: 'Only pending, unexpired applications can receive an activation link.',
        });
      }

      const url = `${publicSiteOrigin}${makeApplicationPath(token)}`;
      return response
        .setHeader('Cache-Control', 'no-store')
        .json({ reference: row.order_reference, url, expiresAt: expiresAt.toISOString() });
    } catch {
      console.warn('Unable to create a customer application link for administrator copying.');
      return response.status(500).json({ error: 'Unable to create the customer activation link.' });
    }
  });

  const sendAdminApplicationEmail = async (
    request: Request,
    response: Response,
    emailType: 'replacement' | 'reminder',
  ) => {
    const applicationId = Array.isArray(request.params.id) ? request.params.id[0] : request.params.id;
    if (!/^\d+$/.test(applicationId)) return response.status(400).json({ error: 'Invalid application record.' });

    let lockClient: PoolClient | undefined;
    let linkEmailLockAcquired = false;
    const token = crypto.randomBytes(32).toString('base64url');
    const expiresAt = addApplicationBusinessDays(new Date(), CUSTOMER_APPLICATION_INVITE_BUSINESS_DAYS);
    try {
      lockClient = await pool.connect();
      linkEmailLockAcquired = await tryLockCustomerApplicationLinkEmail(lockClient, applicationId);
      if (!linkEmailLockAcquired) {
        return response.status(409).json({
          error: 'Another customer application link email is already being sent. Wait for it to finish before requesting another.',
        });
      }

      const previousLinkResult = await pool.query<{
        token_hash: string;
        expires_at: Date;
      }>(
        `SELECT ca.token_hash, ca.expires_at
         FROM customer_applications ca
         WHERE ca.id = $1 AND ca.expires_at > NOW() AND ca.submitted_at IS NULL`,
        [applicationId],
      );
      const previousLink = previousLinkResult.rows[0];
      if (!previousLink) {
        return response.status(409).json({
          error: emailType === 'reminder'
            ? 'Only pending, unexpired applications can receive a reminder email.'
            : 'Only pending, unexpired applications can receive a replacement link.',
        });
      }

      const result = await pool.query<{
        order_reference: string;
        submitted_email: string | null;
      }>(
        `UPDATE customer_applications ca
         SET token_hash = $2, expires_at = $3
         FROM form_submissions fs
         WHERE ca.id = $1 AND fs.id = ca.order_submission_id
           AND ca.expires_at > NOW() AND ca.submitted_at IS NULL
         RETURNING ca.order_reference, fs.submitted_email`,
        [applicationId, hashAccessToken(token), expiresAt],
      );
      const row = result.rows[0];
      if (!row) {
        return response.status(409).json({
          error: emailType === 'reminder'
            ? 'Only pending, unexpired applications can receive a reminder email.'
            : 'Only pending, unexpired applications can receive a replacement link.',
        });
      }
      const restorePreviousLink = async () => {
        const restored = await pool.query(
          `UPDATE customer_applications
           SET token_hash = $2, expires_at = $3
           WHERE id = $1 AND token_hash = $4 AND submitted_at IS NULL`,
          [applicationId, previousLink.token_hash, previousLink.expires_at, hashAccessToken(token)],
        );
        return restored.rowCount === 1;
      };
      const attemptId = await createReplacementDeliveryAttempt(pool, applicationId, 'admin');
      if (!row.submitted_email || !emailPattern.test(row.submitted_email)) {
        console.warn('Customer application replacement link has no valid customer email.');
        let previousLinkRestored = false;
        try {
          previousLinkRestored = await restorePreviousLink();
        } catch {
          console.warn('Unable to restore the customer application link after finding no valid email address.');
        }
        return response.status(502).json({
          error: previousLinkRestored
            ? emailType === 'reminder'
              ? 'The reminder email could not be delivered because the customer email address is unavailable. The previous link remains valid.'
              : 'The replacement email could not be delivered because the customer email address is unavailable. The previous link remains valid.'
            : emailType === 'reminder'
              ? 'The reminder email could not be delivered because the customer email address is unavailable, and the previous link could not be confirmed as active. Contact the customer before sending another link.'
              : 'The replacement email could not be delivered because the customer email address is unavailable, and the previous link could not be confirmed as active. Contact the customer before sending another link.',
        });
      }

      const invite = {
        reference: row.order_reference,
        path: makeApplicationPath(token),
        expiresAt: expiresAt.toISOString(),
        emailType,
      };
      try {
        await sendInvite(row.submitted_email, invite);
      } catch {
        console.warn('Customer application replacement email delivery failed.');
        let previousLinkRestored = false;
        try {
          previousLinkRestored = await restorePreviousLink();
        } catch {
          console.warn('Unable to restore the customer application link after email delivery failed.');
        }
        return response.status(502).json({
          error: emailType === 'reminder'
            ? previousLinkRestored
              ? 'The reminder email could not be delivered. The previous link remains valid. Try sending the reminder again.'
              : 'The reminder email could not be delivered, and the previous link could not be confirmed as active. Contact the customer before sending another link.'
            : previousLinkRestored
              ? 'The replacement email could not be delivered. The previous link remains valid. Try resending again.'
              : 'The replacement email could not be delivered, and the previous link could not be confirmed as active. Contact the customer before sending another link.',
        });
      }
      await markReplacementDeliverySent(pool, attemptId);
      return response.json({ sent: true, reference: row.order_reference, expiresAt: expiresAt.toISOString() });
    } catch {
      console.warn('Unable to create a customer application replacement link.');
      return response.status(500).json({
        error: emailType === 'reminder'
          ? 'Unable to send the customer application reminder.'
          : 'Unable to resend the customer application link.',
      });
    } finally {
      if (lockClient) {
        let discardClient = false;
        if (linkEmailLockAcquired) {
          try {
            await unlockCustomerApplicationLinkEmail(lockClient, applicationId);
          } catch {
            console.warn('Customer application link email lock could not be released; discarding its database connection.');
            discardClient = true;
          }
        }
        lockClient.release(discardClient);
      }
    }
  };

  router.post('/:id/resend', resendLimiter, (request, response) =>
    sendAdminApplicationEmail(request, response, 'replacement'));
  router.post('/:id/remind', resendLimiter, (request, response) =>
    sendAdminApplicationEmail(request, response, 'reminder'));

  router.get('/:id/documents/:documentKey', async (request, response) => {
    if (!/^\d+$/.test(request.params.id) || !Object.prototype.hasOwnProperty.call(documentDefinitions, request.params.documentKey)) {
      return response.status(400).json({ error: 'Invalid application document.' });
    }
    try {
      const result = await pool.query<{
        content_type: ApplicationDocument['contentType'];
        extension: ApplicationDocument['extension'];
        byte_size: number;
        encrypted_content: Buffer;
      }>(
        `SELECT content_type, extension, byte_size, encrypted_content
         FROM customer_application_documents
         WHERE application_id = $1 AND document_key = $2`,
        [request.params.id, request.params.documentKey],
      );
      const document = result.rows[0];
      if (!document) return response.status(404).json({ error: 'Application document not found.' });
      const bytes = decryptDocument(document.encrypted_content);
      const label = documentDefinitions[request.params.documentKey as DocumentKey].label
        .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      response
        .setHeader('Cache-Control', 'no-store')
        .setHeader('X-Content-Type-Options', 'nosniff')
        .setHeader('Content-Type', document.content_type)
        .setHeader('Content-Length', String(bytes.length))
        .setHeader('Content-Disposition', `attachment; filename="${label}.${document.extension}"`)
        .send(bytes);
    } catch {
      response.status(500).json({ error: 'Unable to download the stored application document.' });
    }
  });

  router.delete('/:id', async (request, response) => {
    if (!/^\d+$/.test(request.params.id)) return response.status(400).json({ error: 'Invalid application record.' });
    try {
      const result = await pool.query(
        'DELETE FROM customer_applications WHERE id = $1 RETURNING id',
        [request.params.id],
      );
      if (!result.rowCount) return response.status(404).json({ error: 'Customer application not found.' });
      response.json({ deleted: true });
    } catch {
      response.status(500).json({ error: 'Unable to delete the application and its stored documents.' });
    }
  });

  return router;
}

export const customerApplicationEmailLink = (invite: CustomerApplicationInvite) =>
  new URL(invite.path, publicSiteOrigin).toString();
