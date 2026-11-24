import type { OrderEmailFormKey } from './orderEmailCatalog';

type FormFields = Record<string, unknown>;

export async function submitOrderEmail(
  formKey: OrderEmailFormKey,
  fields: FormFields,
  fallbackEndpoint: string,
): Promise<Response> {
  const response = await fetch('/api/order-emails/submit', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    },
    body: JSON.stringify({ formKey, fields }),
  });

  if (response.status !== 503) return response;

  let result: { code?: string; captureToken?: string } | null = null;
  try {
    result = await response.clone().json() as { code?: string; captureToken?: string };
  } catch {
    return response;
  }

  // Keep existing Formspree delivery as a fallback until SMTP is configured.
  if (result?.code !== 'smtp_not_configured') return response;
  return fetch(fallbackEndpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    },
    body: JSON.stringify({ ...fields, ...(result.captureToken ? { _captureToken: result.captureToken } : {}) }),
  });
}
