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

export const ORDER_WHATSAPP_VERIFICATION_EVENT = 'iptone:order-whatsapp-verification';

export type WhatsAppOrderVerificationResult = {
  whatsappNumber: string;
  verificationToken: string;
};

type WhatsAppOrderVerificationRequest = {
  suggestedNumber: string;
  accepted: boolean;
  resolve: (result: WhatsAppOrderVerificationResult | null) => void;
};

const suggestedWhatsAppNumber = (fields: FormFields) => {
  const entry = Object.entries(fields).find(([key, value]) =>
    typeof value === 'string'
    && /(?:phone|telephone|mobile|cell|contactnumber)(?:number|no)?$/i.test(key.replace(/[_\s-]/g, ''))
    && value.replace(/[\s().-]/g, '').length === 10,
  );
  return typeof entry?.[1] === 'string' ? entry[1] : '';
};

const requestOrderWhatsAppVerification = (fields: FormFields) => {
  if (typeof window === 'undefined') return Promise.resolve(null);

  return new Promise<WhatsAppOrderVerificationResult | null>((resolve) => {
    const detail: WhatsAppOrderVerificationRequest = {
      suggestedNumber: suggestedWhatsAppNumber(fields),
      accepted: false,
      resolve,
    };
    window.dispatchEvent(new CustomEvent(ORDER_WHATSAPP_VERIFICATION_EVENT, { detail }));
    if (!detail.accepted) resolve(null);
  });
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
  const verification = await requestOrderWhatsAppVerification(fields);
  if (!verification) {
    return new Response(JSON.stringify({
      error: 'A WhatsApp number is required before submitting this order.',
      code: 'whatsapp_number_required',
    }), { status: 400, headers: { 'Content-Type': 'application/json' } });
  }
  const attributedFields = {
    ...fields,
    whatsappNumber: verification.whatsappNumber,
    whatsapp_number: verification.whatsappNumber,
    ...getAffiliateTrackingFields(),
  };
  const response = await fetch('/api/order-emails/submit', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    },
    body: JSON.stringify({
      formKey,
      fields: attributedFields,
      ...(verification.verificationToken
        ? { whatsappVerificationToken: verification.verificationToken }
        : {}),
    }),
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
