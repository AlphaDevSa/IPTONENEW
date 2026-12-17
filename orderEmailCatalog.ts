export const orderEmailCatalog = [
  { key: 'openserve-fibre', label: 'Openserve fibre order' },
  { key: 'ipt-pbx', label: 'IPT One PBX order' },
  { key: 'hosted-extensions', label: 'IPT Hosted Extensions order' },
  { key: 'bicom-pbx', label: 'Bicom PBX order' },
  { key: 'mobile-cli', label: 'Mobile CLI order' },
  { key: 'vodia-pbx', label: 'Vodia PBX order' },
  { key: 'ucx-pbx', label: 'UCX PBX order' },
  { key: 'uxc-pbx', label: 'UXC PBX order' },
  { key: 'yeastar-pbx', label: 'Yeastar PBX order' },
  { key: 'vpbx', label: 'vPBX order' },
  { key: 'landline-numbers', label: 'Landline numbers order' },
  { key: 'number-porting', label: 'Number Porting order' },
  { key: 'mobicontact', label: 'MobiContact order' },
  { key: 'sip-trunks', label: 'SIP trunks order' },
  { key: 'telkom-one', label: 'Telkom One order' },
  { key: 'telkom-data-sim', label: 'Telkom Data SIM order' },
  { key: 'mtn-data-sim', label: 'MTN Data SIM order' },
  { key: 'mtn-fixed-lte', label: 'MTN Fixed LTE order' },
  { key: 'mtn-mobile-lte', label: 'MTN Mobile LTE order' },
] as const;

export type OrderEmailFormKey = (typeof orderEmailCatalog)[number]['key'];
export type OrderEmailRecipient = 'sales' | 'customer';

export interface OrderEmailTemplate {
  formKey: OrderEmailFormKey;
  formLabel: string;
  recipient: OrderEmailRecipient;
  subject: string;
  htmlBody: string;
  updatedAt?: string | null;
}

const defaultEmailFooter = `<tr><td style="padding:16px 28px;background:#f8fafc;color:#64748b;font-size:12px">IPT One Telecoms · <a href="https://iptone.co.za" style="color:#2052d5">iptone.co.za</a></td></tr>`;

export const customerOrderEmailFooter = `<tr><td align="center" data-iptone-customer-footer="true" style="padding:22px 28px;background:#f8fafc;color:#475569;font-size:13px;line-height:1.7;text-align:center">
  <p style="margin:0 0 8px">If you have questions, reply to this email or contact our team at
    <a href="mailto:admin@iptone.co.za" style="color:#2052d5;font-weight:bold">admin@iptone.co.za</a>.
  </p>
  <p style="margin:0 0 6px">Or WhatsApp us on:</p>
  <p style="margin:0">
    <a href="https://wa.me/27735491101" style="display:inline-block;margin:4px;padding:10px 14px;background:#25D366;border-radius:6px;color:#ffffff;font-weight:bold;text-decoration:none">WhatsApp 0735491101</a>
    <a href="https://wa.me/27836000152" style="display:inline-block;margin:4px;padding:10px 14px;background:#25D366;border-radius:6px;color:#ffffff;font-weight:bold;text-decoration:none">WhatsApp 0836000152</a>
  </p>
</td></tr>`;

const footerText = customerOrderEmailFooter.replace(/^<tr><td[^>]*>|<\/td><\/tr>$/g, '');
const standaloneCustomerOrderEmailFooter = `<div data-iptone-customer-footer="true" style="margin:24px auto;max-width:600px;padding:20px 28px;background:#f8fafc;color:#475569;font-family:Arial,sans-serif;font-size:13px;line-height:1.7">${footerText}</div>`;

export const ensureCustomerOrderEmailFooter = (html: string) => {
  const withoutLegacyInformationRequest = html.replace(
    /<p\b[^>]*>\s*We still require some additional information from you:\s*<\/p>\s*<p\b[^>]*>\s*Physical Address:\s*<\/p>\s*<p\b[^>]*>\s*ID Number\/Passport Number:\s*<\/p>\s*<p\b[^>]*>\s*Email Address:\s*<\/p>\s*<p\b[^>]*>\s*Phone Number:\s*<\/p>\s*<p\b[^>]*>\s*Please reply to this email with the above information\.\s*<\/p>/gi,
    '',
  );
  const markedFooter = /<tr><td[^>]*data-iptone-customer-footer=["']true["'][\s\S]*?<\/td><\/tr>/i;
  if (markedFooter.test(withoutLegacyInformationRequest)) return withoutLegacyInformationRequest.replace(markedFooter, customerOrderEmailFooter);
  const markedStandaloneFooter = /<div[^>]*data-iptone-customer-footer=["']true["'][\s\S]*?<\/div>/i;
  if (markedStandaloneFooter.test(withoutLegacyInformationRequest)) return withoutLegacyInformationRequest.replace(markedStandaloneFooter, standaloneCustomerOrderEmailFooter);

  const oldDefaultFooter = /<tr><td[^>]*>IPT One Telecoms\s*·\s*<a\b[^>]*href=["']https:\/\/iptone\.co\.za["'][^>]*>iptone\.co\.za<\/a><\/td><\/tr>/i;
  if (oldDefaultFooter.test(withoutLegacyInformationRequest)) return withoutLegacyInformationRequest.replace(oldDefaultFooter, customerOrderEmailFooter);

  const nestedTableEnd = /<\/table>(\s*<\/td>\s*<\/tr>\s*<\/table>)/i;
  if (nestedTableEnd.test(withoutLegacyInformationRequest)) return withoutLegacyInformationRequest.replace(nestedTableEnd, `${customerOrderEmailFooter}</table>$1`);

  if (/<\/body>/i.test(withoutLegacyInformationRequest)) return withoutLegacyInformationRequest.replace(/<\/body>/i, `${standaloneCustomerOrderEmailFooter}</body>`);
  return `${withoutLegacyInformationRequest}${standaloneCustomerOrderEmailFooter}`;
};

const escapeEmailHtml = (value: string) => value
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

export const customerApplicationEmailBlock = (
  reference: string,
  applicationUrl: string,
  expiryBusinessDays = 3,
) => `<div data-iptone-customer-application="true" style="margin:20px auto;max-width:600px;padding:20px 24px;border:1px solid #bfdbfe;border-radius:12px;background:#eff6ff;font-family:Arial,sans-serif;color:#172033">
  <h2 style="margin:0 0 8px;font-size:18px">Complete your service application</h2>
  <p style="margin:0 0 8px;line-height:1.6">Use order reference <strong>${escapeEmailHtml(reference)}</strong> to complete your final application.</p>
  <p style="margin:0"><a href="${escapeEmailHtml(applicationUrl)}" style="display:inline-block;padding:12px 18px;border-radius:8px;background:#07539b;color:#ffffff;font-weight:bold;text-decoration:none">Open one-time application</a></p>
  <p style="margin:12px 0 0;color:#475569;font-size:13px;line-height:1.5">This private link expires after ${expiryBusinessDays} business days. You can reopen it before submitting; after a successful submission, the application is locked.</p>
</div>`;

export const ensureCustomerApplicationEmailBlock = (
  html: string,
  reference: string,
  applicationUrl: string,
  expiryBusinessDays = 3,
) => {
  const block = customerApplicationEmailBlock(reference, applicationUrl, expiryBusinessDays);
  const marker = /<div[^>]*data-iptone-customer-application=["']true["'][\s\S]*?<\/div>/i;
  if (marker.test(html)) return html.replace(marker, block);

  const footerRow = /<tr><td[^>]*data-iptone-customer-footer=["']true["']/i;
  if (footerRow.test(html)) {
    return html.replace(footerRow, `<tr><td style="padding:0 28px">${block}</td></tr>$&`);
  }

  const footerDiv = /<div[^>]*data-iptone-customer-footer=["']true["']/i;
  if (footerDiv.test(html)) return html.replace(footerDiv, `${block}$&`);
  return /<\/body>/i.test(html) ? html.replace(/<\/body>/i, `${block}</body>`) : `${html}${block}`;
};

const getOrderField = (fields: Record<string, string>, ...keys: string[]) => {
  const normalized = new Map(Object.entries(fields).map(([key, value]) => [key.toLowerCase().replace(/[_\s-]/g, ''), value]));
  for (const key of keys) {
    const value = normalized.get(key.toLowerCase().replace(/[_\s-]/g, ''))?.trim();
    if (value) return value;
  }
  return 'To be confirmed';
};

export const buildCustomerOrderEmailSummary = (
  fields: Record<string, string>,
  options: { includePricing?: boolean } = {},
) => {
  const includePricing = options.includePricing !== false;
  const onceOffFees = getOrderField(fields, 'once_off_fee', 'activation_fee', 'upfront_payment_due');
  const amountDueNow = getOrderField(fields, 'total_due_now', 'total_signup_cost', 'upfront_payment_due');
  const monthlyFees = getOrderField(fields, 'monthly_recurring', 'monthly_cost');
  const minuteBundle = getOrderField(fields, 'minute_bundle', 'minuteBundle');
  const bundleAmountMatch = minuteBundle.match(/R\s*([\d][\d\s,]*(?:\.\d{1,2})?)/i);
  const bundleAmount = bundleAmountMatch
    ? Number(bundleAmountMatch[1].replace(/[\s,]/g, ''))
    : (() => {
      const minutesMatch = minuteBundle.match(/([\d\s,]+)\s*minutes?/i);
      const minutes = minutesMatch ? Number(minutesMatch[1].replace(/[^\d]/g, '')) : 0;
      const monthlyRates: Record<number, number> = {
        250: 99,
        500: 199,
        750: 289,
        1000: 395,
        2000: 790,
        2500: 980,
        5000: 1750,
        10000: 2950,
      };
      return monthlyRates[minutes] || null;
    })();
  const formattedBundleAmount = bundleAmount !== null && Number.isFinite(bundleAmount)
    ? `R${new Intl.NumberFormat('en-ZA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(bundleAmount)} / month`
    : 'To be confirmed';
  const selectedRows = [
    ['Plan / package', getOrderField(fields, 'plan_selection', 'selected_plan', 'plan', 'package', 'product', 'service')],
    ['Seats / users', getOrderField(fields, 'seats', 'users', 'seat_quantity')],
    ['Number setup', getOrderField(fields, 'number_setup')],
    ['Numbers to port', getOrderField(fields, 'ported_numbers', 'numbers_to_port')],
    ...(fields.number_setup_type === 'port' ? [['Porting fee', getOrderField(fields, 'porting_fee')]] : []),
    ['Line rental', getOrderField(fields, 'number_rental', 'numberRental')],
    ['Area code', getOrderField(fields, 'area_code', 'areaCode')],
    ['Minute bundle', minuteBundle],
    ...(minuteBundle !== 'To be confirmed' ? [['Monthly minute bundle price', formattedBundleAmount]] : []),
    ['CLI range', getOrderField(fields, 'cli_range', 'cliRange')],
  ].filter(([, value]) => value !== 'To be confirmed');
  const selections = selectedRows.map(([label, value]) =>
    `<tr><th align="left" style="width:38%;padding:8px;border-bottom:1px solid #e2e8f0;color:#475569;font-size:13px;font-weight:600">${label}</th><td style="padding:8px;border-bottom:1px solid #e2e8f0;color:#172033;font-size:13px;white-space:pre-wrap">${escapeEmailHtml(value)}</td></tr>`,
  ).join('');

  return `<div data-iptone-order-summary="true" style="margin:0 0 24px;padding:16px 18px;border:1px solid #dbeafe;border-radius:10px;background:#f8fbff">
    <h2 style="margin:0 0 10px;font-size:16px;color:#172033">${includePricing ? 'Order cost summary' : 'Selected order items'}</h2>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse">
      ${includePricing ? `<tr><th align="left" style="width:38%;padding:8px;border-bottom:1px solid #dbeafe;color:#475569;font-size:13px;font-weight:600">Once-off fees</th><td style="padding:8px;border-bottom:1px solid #dbeafe;color:#172033;font-size:13px;font-weight:bold">${escapeEmailHtml(onceOffFees === 'To be confirmed' ? 'No separate once-off fee' : onceOffFees)}</td></tr>
      <tr><th align="left" style="width:38%;padding:8px;border-bottom:1px solid #dbeafe;color:#475569;font-size:13px;font-weight:600">Amount due now</th><td style="padding:8px;border-bottom:1px solid #dbeafe;color:#172033;font-size:13px;font-weight:bold">${escapeEmailHtml(amountDueNow)}</td></tr>
      <tr><th align="left" style="width:38%;padding:8px;border-bottom:1px solid #dbeafe;color:#475569;font-size:13px;font-weight:600">Monthly recurring amount</th><td style="padding:8px;border-bottom:1px solid #dbeafe;color:#172033;font-size:13px;font-weight:bold">${escapeEmailHtml(monthlyFees)}</td></tr>` : ''}
      ${selections}
    </table>
  </div>`;
};

export const ensureCustomerOrderEmailSummary = (html: string, summaryHtml: string) => {
  const markedSummary = /<div[^>]*data-iptone-order-summary=["']true["'][\s\S]*?<\/div>/i;
  const withoutSummary = html.replace(markedSummary, '').replace('{{order_summary_html}}', '');
  const detailsTable = /<table\b[^>]*data-iptone-submitted-details=["']true["'][\s\S]*?<\/table>/i.exec(withoutSummary);
  if (detailsTable?.index !== undefined) {
    const insertAt = detailsTable.index + detailsTable[0].length;
    return `${withoutSummary.slice(0, insertAt)}${summaryHtml}${withoutSummary.slice(insertAt)}`;
  }
  const detailsHeading = /<h[1-6]\b[^>]*>\s*Your submitted details\s*<\/h[1-6]>/i.exec(withoutSummary);
  if (detailsHeading?.index !== undefined) {
    const tableEnd = withoutSummary.indexOf('</table>', detailsHeading.index + detailsHeading[0].length);
    if (tableEnd >= 0) {
      const insertAt = tableEnd + '</table>'.length;
      return `${withoutSummary.slice(0, insertAt)}${summaryHtml}${withoutSummary.slice(insertAt)}`;
    }
  }
  if (markedSummary.test(html)) return html.replace(markedSummary, summaryHtml);
  if (html.includes('{{order_summary_html}}')) return html.replace('{{order_summary_html}}', summaryHtml);

  const markedFooterRow = /<tr><td[^>]*data-iptone-customer-footer=["']true["']/i;
  if (markedFooterRow.test(html)) {
    return html.replace(markedFooterRow, `<tr><td style="padding:20px 28px">${summaryHtml}</td></tr>$&`);
  }
  const markedFooterDiv = /<div[^>]*data-iptone-customer-footer=["']true["']/i;
  if (markedFooterDiv.test(html)) return html.replace(markedFooterDiv, `${summaryHtml}$&`);
  if (/<\/body>/i.test(html)) return html.replace(/<\/body>/i, `${summaryHtml}</body>`);
  return `${html}${summaryHtml}`;
};

export const ensureSalesOrderEmailFields = (html: string, fieldsHtml: string) => {
  if (html.includes(fieldsHtml)) return html;

  const details = `<div data-iptone-submitted-order-details="true" style="margin:24px 0;padding:16px 18px;border:1px solid #e2e8f0;border-radius:10px;background:#f8fafc">
    <h2 style="margin:0 0 10px;font-size:16px;color:#172033">Submitted order details</h2>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse">${fieldsHtml}</table>
  </div>`;
  if (/<\/body>/i.test(html)) return html.replace(/<\/body>/i, `${details}</body>`);
  return `${html}${details}`;
};

const emailShell = (content: string, footer = defaultEmailFooter) => `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
  <body style="margin:0;background:#f1f5f9;font-family:Arial,sans-serif;color:#172033">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:30px 12px">
      <tr><td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background:#fff;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden">
          <tr><td style="padding:22px 28px;border-bottom:1px solid #e2e8f0"><img src="https://iptone.co.za/images/Logo2.png" width="145" alt="IPT One"></td></tr>
          <tr><td style="padding:28px">${content}</td></tr>
          ${footer}
        </table>
      </td></tr>
    </table>
  </body>
</html>`;

export const defaultOrderEmailTemplate = (
  formKey: OrderEmailFormKey,
  recipient: OrderEmailRecipient,
): Pick<OrderEmailTemplate, 'subject' | 'htmlBody'> => {
  const formLabel = orderEmailCatalog.find((entry) => entry.key === formKey)?.label || 'Website order';
  if (recipient === 'sales') {
    return {
      subject: '{{_subject}}',
      htmlBody: emailShell(`
        <p style="margin:0 0 8px;color:#2052d5;font-size:12px;font-weight:bold;letter-spacing:.12em;text-transform:uppercase">${formLabel}</p>
        <h1 style="margin:0 0 12px;font-size:24px;line-height:1.3">{{_subject}}</h1>
        <p style="margin:0 0 22px;color:#475569;line-height:1.6">A new order was submitted through the IPT One website.</p>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse">{{fields_html}}</table>
      `),
    };
  }

  return {
    subject: 'We received your IPT One order',
    htmlBody: emailShell(`
      <p style="margin:0 0 8px;color:#2052d5;font-size:12px;font-weight:bold;letter-spacing:.12em;text-transform:uppercase">Order confirmation</p>
      <h1 style="margin:0 0 12px;font-size:24px;line-height:1.3">Thank you, {{customer_name}}</h1>
      <p style="margin:0 0 22px;color:#475569;line-height:1.6">We have received your ${formLabel.toLowerCase()}. Our team will review the details and contact you.</p>
      <h2 style="margin:0 0 12px;font-size:16px">Your submitted details</h2>
      <table data-iptone-submitted-details="true" role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse">{{fields_html}}</table>
      {{order_summary_html}}
    `, customerOrderEmailFooter),
  };
};

export const orderEmailPlaceholders = [
  '{{_subject}}',
  '{{customer_name}}',
  '{{customer_email}}',
  '{{form_label}}',
  '{{fields_html}}',
  '{{order_summary_html}}',
] as const;

export const orderEmailSampleFields: Record<OrderEmailFormKey, Record<string, string>> = {
  'openserve-fibre': { name: 'Alex Example', email: 'alex@example.com', phone: '012 555 0100', whatsapp_number: '083 600 0152', address: 'Pretoria', plan_selection: 'Home Fibre 100 Mbps', upfront_payment_due: 'R299.00', monthly_cost: 'R799.00' },
  'ipt-pbx': { name: 'Alex Example', email: 'alex@example.com', contactNumber: '012 555 0100', whatsapp_number: '083 600 0152', company: 'Example Company', extensions: '10', number_setup_type: 'new', number_setup: 'New number', area_code: '021', areaCode: '021', total_due_now: 'R2,039.00', monthly_recurring: 'R2,039.00' },
  'hosted-extensions': { name: 'Alex Example', email: 'alex@example.com', phone: '012 555 0100', whatsapp_number: '083 600 0152', company: 'Example Company', plan_selection: 'Hosted PBX 10 (10 Extensions)', number_setup_type: 'new', number_setup: 'New number', area_code: '021', number_rental: 'Monthly Line Rental', minute_bundle: '500 minutes - R199 pm', total_due_now: 'R1,448.00', monthly_recurring: 'R1,448.00' },
  'bicom-pbx': { name: 'Alex Example', email: 'alex@example.com', phone: '012 555 0100', whatsapp_number: '083 600 0152', company: 'Example Company', plan_selection: 'Bicom PBX (10 users)', number_setup_type: 'new', number_setup: 'New number', area_code: '021', areaCode: '021', minuteBundle: '500 minutes - R199 pm', total_due_now: 'R1,187.00', monthly_recurring: 'R1,187.00' },
  'mobile-cli': { name: 'Alex Example', email: 'alex@example.com', contactNumber: '012 555 0100', whatsapp_number: '083 600 0152', company: 'Example Company', number_setup_type: 'new', number_setup: 'New number', phone_choice: 'New mobile number range: Vodacom - 082 / 076', cli_range: 'Vodacom - 082 / 076', cli_quantity: '5', minuteBundle: '500 minutes', total_due_now: 'R644.00', monthly_recurring: 'R644.00' },
  'vodia-pbx': { name: 'Alex Example', email: 'alex@example.com', phone: '012 555 0100', whatsapp_number: '083 600 0152', company: 'Example Company', plan_selection: 'Vodia PBX (10 users)', number_setup_type: 'new', number_setup: 'New number', area_code: '021', areaCode: '021', minuteBundle: '500 minutes - R199 pm', total_due_now: 'R1,187.00', monthly_recurring: 'R1,187.00' },
  'ucx-pbx': { name: 'Alex Example', email: 'alex@example.com', phone: '012 555 0100', whatsapp_number: '083 600 0152', company: 'Example Company', plan_selection: 'UCX PBX (10 seats)', number_setup_type: 'new', number_setup: 'New number', area_code: '021', areaCode: '021', minuteBundle: '500 minutes - R199 pm', total_due_now: 'R1,498.00', monthly_recurring: 'R1,498.00' },
  'uxc-pbx': { name: 'Alex Example', email: 'alex@example.com', phone: '012 555 0100', whatsapp_number: '083 600 0152', company: 'Example Company', plan_selection: 'UXC PBX (10 seats)', number_setup_type: 'new', number_setup: 'New number', area_code: '021', areaCode: '021', total_due_now: 'R1,299.00', monthly_recurring: 'R1,299.00' },
  'yeastar-pbx': { name: 'Alex Example', email: 'alex@example.com', phone: '012 555 0100', whatsapp_number: '083 600 0152', company: 'Example Company', plan_selection: 'Yeastar PBX (10 seats)', number_setup_type: 'new', number_setup: 'New number', area_code: '021', areaCode: '021', minuteBundle: '500 minutes - R199 pm', total_due_now: 'R1,498.00', monthly_recurring: 'R1,498.00' },
  vpbx: { name: 'Alex Example', email: 'alex@example.com', phone: '012 555 0100', whatsapp_number: '083 600 0152', company: 'Example Company', plan_selection: 'vPBX Business Plan', number_setup_type: 'new', number_setup: 'New number', area_code: '021', areaCode: '021', minuteBundle: '500 minutes - R199 pm', total_due_now: 'R1,498.00', monthly_recurring: 'R1,498.00' },
  'landline-numbers': { name: 'Alex Example', email: 'alex@example.com', contactNumber: '012 555 0100', whatsapp_number: '083 600 0152', company: 'Example Company', number_setup_type: 'new', number_setup: 'New number', area_code: '021', areaCode: '021', minuteBundle: '500 minutes', numberRental: 'Monthly Line Rental - R49 Per Month', total_due_now: 'R248.00', monthly_recurring: 'R248.00' },
  'number-porting': { name: 'Alex Example', email: 'alex@example.com', contactNumber: '012 555 0100', whatsapp_number: '083 600 0152', company: 'Example Company', number_setup_type: 'port', number_setup: 'Port existing number(s)', phone_choice: 'Port existing number(s)', area_code: '', ported_numbers: '010 555 0123\n011 555 0124\n012 555 0125', number_count: '3', porting_fee: 'R450.00', once_off_fee: 'R450.00', number_rental: 'Yearly line rental: R199.00 × 3 numbers = R597.00 per year', minute_bundle: '250 minutes - R99.00 per month (once per order)', total_due_now: 'R1,146.00', monthly_recurring: 'R99.00' },
  mobicontact: { name: 'Alex Example', email: 'alex@example.com', telephone: '012 555 0100', whatsapp_number: '083 600 0152', company: 'Example Business', service: 'MobiContact CCaaS', campaignType: 'Inbound contact centre and outbound progressive campaigns', seats: '10', number_setup: 'New number', number_setup_type: 'new', area_code: '021', number_rental: 'Monthly line rental - R49 per number per month', minute_bundle: '500 minutes - R199 per month', total_due_now: 'R2,998.00', monthly_recurring: 'R2,998.00' },
  'sip-trunks': { name: 'Alex Example', email: 'alex@example.com', phone: '012 555 0100', whatsapp_number: '083 600 0152', company: 'Example Company', number_setup_type: 'new', number_setup: 'New number', area_code: '021', plan_selection: '10 SIP channels', minuteBundle: '500 minutes - R199 pm', total_due_now: 'R1,149.00', monthly_recurring: 'R1,149.00' },
  'telkom-one': { name: 'Alex Example', email: 'alex@example.com', contactNumber: '012 555 0100', whatsapp_number: '083 600 0152', company: 'Example Company', number_setup_type: 'new', number_setup: 'New number', area_code: '021', plan_selection: 'Telkom One 100 GB', activation_fee: 'R99.00', total_signup_cost: 'R1,828.00', monthly_recurring: 'R1,729.00' },
  'telkom-data-sim': { name: 'Alex Example', email: 'alex@example.com', contactNumber: '012 555 0100', whatsapp_number: '083 600 0152', company: 'Example Company', plan_selection: 'Telkom Data 100 GB', activation_fee: 'R99.00', total_signup_cost: 'R1,828.00', monthly_recurring: 'R1,729.00' },
  'mtn-data-sim': { name: 'Alex Example', email: 'alex@example.com', contactNumber: '012 555 0100', whatsapp_number: '083 600 0152', company: 'Example Company', order_type: 'New SIM Card', plan_selection: 'MTN Data 100 GB', activation_fee: 'R99.00', total_signup_cost: 'R1,828.00', monthly_recurring: 'R1,729.00' },
  'mtn-fixed-lte': { name: 'Alex Example', email: 'alex@example.com', contactNumber: '012 555 0100', whatsapp_number: '083 600 0152', company: 'Example Company', plan_selection: 'MTN Fixed LTE 100 GB', activation_fee: 'R99.00', total_signup_cost: 'R1,828.00', monthly_recurring: 'R1,729.00' },
  'mtn-mobile-lte': { name: 'Alex Example', email: 'alex@example.com', contactNumber: '012 555 0100', whatsapp_number: '083 600 0152', company: 'Example Company', plan_selection: 'MTN Mobile LTE 100 GB', activation_fee: 'R99.00', total_signup_cost: 'R1,828.00', monthly_recurring: 'R1,729.00' },
};
