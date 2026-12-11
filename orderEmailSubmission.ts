import type { OrderEmailFormKey } from './orderEmailCatalog';
import { getAffiliateTrackingFields } from './affiliateTracking';

type FormFields = Record<string, unknown>;
export const CUSTOMER_APPLICATION_LINK_EVENT = 'iptone:customer-application-link';

type ApplicationInviteResponse = {
  applicationReference?: string;
  applicationPath?: string;
  code?: string;
  captureToken?: string;
};

const responsePayload = async (response: Response): Promise<ApplicationInviteResponse | null> => {
  try {
    return await response.clone().json() as ApplicationInviteResponse;
  } catch {
    return null;
  }
};

const notifyCustomerApplicationInvite = (payload: ApplicationInviteResponse | null) => {
  if (
    typeof window === 'undefined'
    || !payload?.applicationReference
    || !payload.applicationPath?.startsWith('/customer-application#token=')
  ) return;
  window.dispatchEvent(new CustomEvent(CUSTOMER_APPLICATION_LINK_EVENT, {
    detail: {
      reference: payload.applicationReference,
      path: payload.applicationPath,
    },
  }));
};

export async function submitOrderEmail(
  formKey: OrderEmailFormKey,
  fields: FormFields,
  fallbackEndpoint: string,
): Promise<Response> {
  const attributedFields = { ...fields, ...getAffiliateTrackingFields() };
  const response = await fetch('/api/order-emails/submit', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    },
    body: JSON.stringify({ formKey, fields: attributedFields }),
  });

  const result = await responsePayload(response);
  if (response.status !== 503) {
    if (response.ok) notifyCustomerApplicationInvite(result);
    return response;
  }

  // Keep existing Formspree delivery as a fallback until SMTP is configured.
  if (result?.code !== 'smtp_not_configured') return response;
  const fallbackBody = JSON.stringify({
    ...attributedFields,
    ...(result.captureToken ? { _captureToken: result.captureToken } : {}),
  });
  let fallbackResponse: Response;
  try {
    fallbackResponse = await fetch('/api/form-submissions/forward', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: fallbackBody,
    });
    if (fallbackResponse.status === 404) {
      fallbackResponse = await fetch(fallbackEndpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: fallbackBody,
      });
    }
  } catch {
    fallbackResponse = await fetch(fallbackEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: fallbackBody,
    });
  }
  if (fallbackResponse.ok) notifyCustomerApplicationInvite(result);
  return fallbackResponse;
}
