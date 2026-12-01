import { customerOrderEmailFooter } from './orderEmailCatalog';

export const websiteEmailTemplateCatalog = [
  { key: 'coverage-check', label: 'Coverage check' },
  { key: 'contact', label: 'Contact enquiry' },
  { key: 'service-inquiry', label: 'Service enquiry' },
  { key: 'wholesale-inquiry', label: 'Wholesale enquiry' },
  { key: 'other', label: 'Other website submission' },
] as const;

export type WebsiteEmailFormKey = (typeof websiteEmailTemplateCatalog)[number]['key'];
export type WebsiteEmailRecipient = 'sales' | 'customer';

export interface WebsiteEmailTemplate {
  formKey: WebsiteEmailFormKey;
  formLabel: string;
  recipient: WebsiteEmailRecipient;
  subject: string;
  htmlBody: string;
  updatedAt?: string | null;
}

export type WebsiteEmailTemplateInput = Pick<WebsiteEmailTemplate, 'subject' | 'htmlBody'>;

const defaultSalesBody = `<!doctype html><html lang="en"><body style="margin:0;padding:24px;background:#f1f5f9;font-family:Arial,sans-serif;color:#172033">
  <main style="max-width:640px;margin:auto;padding:24px;background:#fff;border:1px solid #e2e8f0;border-radius:12px">
    <h1 style="font-size:20px;margin:0 0 8px">New IPT One website enquiry</h1>
    <p style="margin:0 0 18px;color:#64748b;font-size:13px">Form: {{form_label}} · Page: {{source_path}}</p>
    <p style="margin:0 0 18px;color:#172033;font-size:14px">Submitted by {{customer_name}} ({{customer_email}})</p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse">{{fields_html}}</table>
  </main>
</body></html>`;

const websiteCustomerEmailFooterRow = customerOrderEmailFooter
  .replaceAll('admin@iptone.co.za', 'info@iptone.co.za')
  .replace(/<p[^>]*>\s*We still require some additional information from you:\s*<\/p>\s*<p[^>]*>Physical Address:<\/p>\s*<p[^>]*>ID Number\/Passport Number:<\/p>\s*<p[^>]*>Email Address:<\/p>\s*<p[^>]*>Phone Number:<\/p>\s*<p[^>]*>Please reply to this email with the above information\.<\/p>/i, '');
const websiteCustomerEmailFooterContent = websiteCustomerEmailFooterRow
  .replace(/^<tr><td[^>]*>/i, '')
  .replace(/<\/td><\/tr>$/i, '');

export const websiteCustomerEmailFooterBlock = `<div data-iptone-customer-footer="true" style="margin:24px auto;max-width:600px;padding:20px 28px;background:#f8fafc;color:#475569;font-family:Arial,sans-serif;font-size:13px;line-height:1.7">${websiteCustomerEmailFooterContent}</div>`;

const websiteCustomerEmailLogo = `<div data-iptone-customer-logo="true" style="padding:22px 28px;border-bottom:1px solid #e2e8f0"><img src="https://iptone.co.za/images/Logo2.png" width="145" alt="IPT One Telecoms" style="display:block;max-width:145px;height:auto"></div>`;

const defaultCustomerBody = `<!doctype html><html lang="en"><body style="margin:0;padding:24px;background:#f1f5f9;font-family:Arial,sans-serif;color:#172033">
  <main style="max-width:640px;margin:auto;padding:24px;background:#fff;border:1px solid #e2e8f0;border-radius:12px">
    ${websiteCustomerEmailLogo}
    <h1 style="font-size:20px;margin:0 0 12px">We received your request</h1>
    <p style="margin:0 0 18px;color:#475569">This is a copy of your {{request_type}} submitted to IPT One. Our team will review it and contact you.</p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse">{{fields_html}}</table>
  </main>
  ${websiteCustomerEmailFooterBlock}
</body></html>`;

const formKeySet = new Set<string>(websiteEmailTemplateCatalog.map(({ key }) => key));

export const isWebsiteEmailFormKey = (value: string): value is WebsiteEmailFormKey => formKeySet.has(value);

export const websiteEmailFormLabel = (formKey: WebsiteEmailFormKey) =>
  websiteEmailTemplateCatalog.find((item) => item.key === formKey)?.label || 'Other website submission';

export const getWebsiteEmailFormKey = (
  fields: Record<string, unknown>,
  sourcePath = '/',
): WebsiteEmailFormKey => {
  const subject = typeof fields._subject === 'string' ? fields._subject.trim().toLowerCase() : '';
  const normalizedPath = sourcePath.split(/[?#]/, 1)[0].replace(/\/+$/, '') || '/';

  if (
    subject.includes('coverage check')
    || normalizedPath === '/coverage-check'
    || normalizedPath.startsWith('/coverage-check/')
  ) return 'coverage-check';

  if (
    subject.startsWith('new wholesale partner application')
    || subject.includes('wholesale rate sheet request')
    || subject.includes('voip billing platform demo')
    || normalizedPath.startsWith('/partners/wholesale')
  ) return 'wholesale-inquiry';

  if (subject.startsWith('new service inquiry')) return 'service-inquiry';

  if (
    subject.startsWith('new website inquiry')
    || subject.startsWith('new referral from')
    || normalizedPath === '/contact'
    || normalizedPath.startsWith('/contact/')
  ) return 'contact';

  return 'other';
};

export const defaultWebsiteEmailTemplate = (
  formKey: WebsiteEmailFormKey,
  recipient: WebsiteEmailRecipient,
): WebsiteEmailTemplate => {
  const formLabel = websiteEmailFormLabel(formKey);
  return {
    formKey,
    formLabel,
    recipient,
    subject: recipient === 'sales'
      ? 'New IPT One submission: {{submission_subject}}'
      : 'IPT One received your {{request_type}}',
    htmlBody: recipient === 'sales' ? defaultSalesBody : defaultCustomerBody,
    updatedAt: null,
  };
};

export const ensureWebsiteCustomerEmailBranding = (html: string) => {
  let result = html.replaceAll('admin@iptone.co.za', 'info@iptone.co.za');

  const markedFooterRow = /<tr><td[^>]*data-iptone-customer-footer=["']true["'][\s\S]*?<\/td><\/tr>/i;
  const markedFooterBlock = /<div[^>]*data-iptone-customer-footer=["']true["'][\s\S]*?<\/div>/i;
  if (markedFooterRow.test(result)) {
    result = result.replace(markedFooterRow, websiteCustomerEmailFooterRow);
  } else if (markedFooterBlock.test(result)) {
    result = result.replace(markedFooterBlock, websiteCustomerEmailFooterBlock);
  } else if (/<\/main>/i.test(result)) {
    result = result.replace(/<\/main>/i, `${websiteCustomerEmailFooterBlock}</main>`);
  } else if (/<\/body>/i.test(result)) {
    result = result.replace(/<\/body>/i, `${websiteCustomerEmailFooterBlock}</body>`);
  } else {
    result = `${result}${websiteCustomerEmailFooterBlock}`;
  }

  const hasLogo = /data-iptone-customer-logo=["']true["']|(?:Logo2\.png|ipt-one-logo\.webp)/i.test(result);
  if (!hasLogo) {
    if (/<main\b[^>]*>/i.test(result)) {
      result = result.replace(/<main\b[^>]*>/i, (openingTag) => `${openingTag}${websiteCustomerEmailLogo}`);
    } else if (/<body\b[^>]*>/i.test(result)) {
      result = result.replace(/<body\b[^>]*>/i, (openingTag) => `${openingTag}${websiteCustomerEmailLogo}`);
    } else {
      result = `${websiteCustomerEmailLogo}${result}`;
    }
  }
  return result;
};

const escapeHtml = (value: string) => value
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const decodeHtmlEntities = (value: string) => value
  .replace(/&quot;/g, '"')
  .replace(/&#39;|&apos;/g, "'")
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>')
  .replace(/&amp;/g, '&');

const fieldLabel = (key: string) => key
  .replace(/^_/, '')
  .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
  .replace(/[_-]+/g, ' ')
  .replace(/\b\w/g, (letter) => letter.toUpperCase());

const fieldVariableKey = (key: string) => key
  .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
  .replace(/[^a-z0-9]+/gi, '_')
  .replace(/^_+|_+$/g, '')
  .toLowerCase();

const sensitiveSubmissionField = (key: string) =>
  /(password|passcode|token|secret|authorization|bank|accountnumber|cardnumber|cvv|securitycode)/i
    .test(key.replace(/[^a-z0-9]/gi, ''));

const submissionRows = (fields: Record<string, unknown>, includePrivacy: boolean) => Object.entries(fields)
  .filter(([key, value]) => (
    !key.startsWith('_')
    && (includePrivacy || key !== 'privacy')
    && !sensitiveSubmissionField(key)
    && value !== null
    && value !== undefined
  ))
  .map(([key, value]) => {
    const text = String(value).slice(0, 4000);
    return {
      key: fieldVariableKey(key),
      value: text,
      html: `<tr><th align="left" style="padding:9px;border-bottom:1px solid #e2e8f0;color:#475569;font-size:13px">${escapeHtml(fieldLabel(key))}</th><td style="padding:9px;border-bottom:1px solid #e2e8f0;color:#172033;font-size:13px;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word">${escapeHtml(text)}</td></tr>`,
    };
  });

const streetAddressField = (fields: Record<string, unknown>) => Object.entries(fields).find(([key, value]) => {
  const normalizedKey = key.toLowerCase().replace(/[^a-z0-9]/g, '');
  return ['streetaddress', 'streetaddressline1', 'addressline1'].includes(normalizedKey)
    && typeof value === 'string'
    && value.trim().length > 0;
});

const insertStreetAddress = (html: string, address: string) => {
  const addressHtml = `<p data-iptone-street-address="true" style="margin:18px 0;padding:12px;border:1px solid #e2e8f0;border-radius:6px;color:#172033;font-size:14px;line-height:1.6;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word"><strong>Street address:</strong><br>${escapeHtml(address)}</p>`;
  const customerFooter = /<div[^>]*data-iptone-customer-footer=["']true["']/i;
  if (customerFooter.test(html)) return html.replace(customerFooter, `${addressHtml}$&`);
  if (/<\/main>/i.test(html)) return html.replace(/<\/main>/i, `${addressHtml}</main>`);
  if (/<\/body>/i.test(html)) return html.replace(/<\/body>/i, `${addressHtml}</body>`);
  return `${html}${addressHtml}`;
};

export const websiteEmailSampleFields: Record<WebsiteEmailFormKey, Record<string, string>> = {
  'coverage-check': {
    name: 'Alex Example',
    email: 'alex@example.test',
    streetAddress: '12 Example Road',
    city: 'Pretoria',
    province: 'Gauteng',
    _subject: 'New General Coverage Check: 12 Example Road, Pretoria',
  },
  contact: {
    yourName: 'Alex Example',
    email: 'alex@example.test',
    interest: 'Business connectivity',
    message: 'I would like help choosing a package.',
    _subject: 'New Website Inquiry: Business connectivity',
  },
  'service-inquiry': {
    name: 'Alex Example',
    email: 'alex@example.test',
    service: 'Hosted PBX',
    message: 'Please contact me about this service.',
    _subject: 'New Service Inquiry: Hosted PBX',
  },
  'wholesale-inquiry': {
    contactName: 'Alex Example',
    email: 'alex@example.test',
    companyName: 'Example Business',
    phone: '0125550100',
    _subject: 'New Wholesale Partner Application: Example Business',
  },
  other: {
    name: 'Alex Example',
    email: 'alex@example.test',
    message: 'Sample website request.',
    _subject: 'New IPT One website request',
  },
};

export const renderWebsiteEmailTemplate = (
  template: WebsiteEmailTemplateInput,
  fields: Record<string, unknown>,
  sourcePath: string,
  formKey: WebsiteEmailFormKey,
  recipient: WebsiteEmailRecipient,
  submissionSubject?: string,
) => {
  const subjectValue = typeof fields._subject === 'string' ? fields._subject.trim() : '';
  const requestType = subjectValue.startsWith('New Wholesale Partner Application')
    ? 'wholesale partner application'
    : subjectValue === 'New Service Inquiry: VoIP Billing Platform Demo'
      ? 'VoIP billing platform demo request'
      : subjectValue === 'New Service Inquiry: Wholesale Rate Sheet Request'
        ? 'wholesale rate sheet request'
        : subjectValue.startsWith('New Service Inquiry: ')
          ? `service enquiry about ${subjectValue.slice('New Service Inquiry: '.length).replace(/[\r\n]+/g, ' ').trim().slice(0, 120) || 'a service'}`
          : websiteEmailFormLabel(formKey).toLowerCase();
  const name = [
    fields.contactName,
    fields.yourName,
    fields.fullName,
    fields.name,
  ].find((value) => typeof value === 'string' && value.trim()) as string | undefined;
  const email = Object.entries(fields).find(([key, value]) => (
    ['email', 'emailaddress', 'customeremail', '_replyto'].includes(key.toLowerCase().replace(/[_\s-]/g, ''))
    && typeof value === 'string'
    && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
  ))?.[1] as string | undefined;
  const rows = submissionRows(fields, recipient === 'sales');
  const addressEntry = streetAddressField(fields);
  const templateBody = recipient === 'customer'
    ? ensureWebsiteCustomerEmailBranding(template.htmlBody)
    : template.htmlBody;
  const includesAddressInTemplate = /\{\{\s*(?:fields_html|street_address|streetaddress|street_address_line_1|address_line_1)\s*\}\}/i.test(templateBody);
  const bodyWithAddress = addressEntry && !includesAddressInTemplate
    ? insertStreetAddress(templateBody, String(addressEntry[1]).slice(0, 4000))
    : templateBody;
  const variables: Record<string, string> = {
    form_label: websiteEmailFormLabel(formKey),
    submission_subject: (submissionSubject || subjectValue || fields.service || fields.interest || 'Website form').toString().replace(/[\r\n]+/g, ' ').slice(0, 180),
    source_path: sourcePath.slice(0, 300) || '/',
    customer_name: name?.trim().slice(0, 180) || 'Website visitor',
    customer_email: email || 'Not provided',
    request_type: requestType,
    fields_html: rows.map((row) => row.html).join(''),
  };
  for (const row of rows) variables[row.key] = row.value;

  const replace = (value: string, html: boolean) => value.replace(
    /\{\{\s*([a-z0-9_]+)\s*\}\}/gi,
    (_match, rawKey: string) => {
      const key = rawKey.toLowerCase();
      const result = variables[key] || '';
      return html && key === 'fields_html' ? result : html ? escapeHtml(result) : result.replace(/[\r\n]+/g, ' ');
    },
  );
  return {
    subject: replace(template.subject, false).replace(/[\r\n]+/g, ' ').slice(0, 200),
    html: replace(bodyWithAddress, true),
    text: decodeHtmlEntities(replace(bodyWithAddress, false).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()),
  };
};
