export const orderEmailCatalog = [
  { key: 'openserve-fibre', label: 'Openserve fibre order' },
  { key: 'ipt-pbx', label: 'IPT One PBX order' },
  { key: 'hosted-extensions', label: 'IPT Hosted Extensions order' },
  { key: 'bicom-pbx', label: 'Bicom PBX order' },
  { key: 'mobile-cli', label: 'Mobile CLI order' },
  { key: 'vodia-pbx', label: 'Vodia PBX order' },
  { key: 'vitalpbx', label: 'VitalPBX order' },
  { key: 'ucx-pbx', label: 'UCX PBX order' },
  { key: 'uxc-pbx', label: 'UXC PBX order' },
  { key: 'yeastar-pbx', label: 'Yeastar PBX order' },
  { key: 'vpbx', label: 'vPBX order' },
  { key: 'landline-numbers', label: 'Landline numbers order' },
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

const emailShell = (content: string) => `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
  <body style="margin:0;background:#f1f5f9;font-family:Arial,sans-serif;color:#172033">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:30px 12px">
      <tr><td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background:#fff;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden">
          <tr><td style="padding:22px 28px;border-bottom:1px solid #e2e8f0"><img src="https://iptone.co.za/images/Logo2.png" width="145" alt="IPT One"></td></tr>
          <tr><td style="padding:28px">${content}</td></tr>
          <tr><td style="padding:16px 28px;background:#f8fafc;color:#64748b;font-size:12px">IPT One Telecoms · <a href="https://iptone.co.za" style="color:#2052d5">iptone.co.za</a></td></tr>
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
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse">{{fields_html}}</table>
      <p style="margin:22px 0 0;color:#475569;line-height:1.6">If you have questions, reply to this email or contact our team through <a href="https://iptone.co.za/contact" style="color:#2052d5">iptone.co.za/contact</a>.</p>
    `),
  };
};

export const orderEmailPlaceholders = [
  '{{_subject}}',
  '{{customer_name}}',
  '{{customer_email}}',
  '{{form_label}}',
  '{{fields_html}}',
] as const;

export const orderEmailSampleFields: Record<OrderEmailFormKey, Record<string, string>> = {
  'openserve-fibre': { name: 'Alex Example', email: 'alex@example.com', phone: '012 555 0100', address: 'Pretoria', plan_selection: 'Home Fibre 100 Mbps', monthly_cost: 'R799.00' },
  'ipt-pbx': { name: 'Alex Example', email: 'alex@example.com', contactNumber: '012 555 0100', company: 'Example Company', extensions: '10', total_due_now: 'R1,990.00' },
  'hosted-extensions': { name: 'Alex Example', email: 'alex@example.com', phone: '012 555 0100', company: 'Example Company', plan_selection: 'Hosted PBX 10 (10 Extensions)', number_rental: 'Monthly', minute_bundle: '500 minutes', monthly_recurring: 'R1,250.00' },
  'bicom-pbx': { name: 'Alex Example', email: 'alex@example.com', phone: '012 555 0100', company: 'Example Company', plan_selection: 'Bicom PBX (10 users)', total_extensions: '10' },
  'mobile-cli': { name: 'Alex Example', email: 'alex@example.com', contactNumber: '012 555 0100', company: 'Example Company', cli_range: '012 range', cli_quantity: '5', monthly_recurring: 'R495.00' },
  'vodia-pbx': { name: 'Alex Example', email: 'alex@example.com', phone: '012 555 0100', company: 'Example Company', plan_selection: 'Vodia PBX (10 users)', total_extensions: '10' },
  vitalpbx: { name: 'Alex Example', email: 'alex@example.com', phone: '012 555 0100', company: 'Example Company', plan_selection: 'VitalPBX (10 users)', total_extensions: '10' },
  'ucx-pbx': { name: 'Alex Example', email: 'alex@example.com', phone: '012 555 0100', company: 'Example Company', plan_selection: 'UCX PBX (10 seats)', monthly_recurring: 'R1,250.00' },
  'uxc-pbx': { name: 'Alex Example', email: 'alex@example.com', phone: '012 555 0100', company: 'Example Company', plan_selection: 'UXC PBX (10 seats)', monthly_recurring: 'R1,250.00' },
  'yeastar-pbx': { name: 'Alex Example', email: 'alex@example.com', phone: '012 555 0100', company: 'Example Company', plan_selection: 'Yeastar PBX (10 seats)', monthly_recurring: 'R1,250.00' },
  vpbx: { name: 'Alex Example', email: 'alex@example.com', phone: '012 555 0100', company: 'Example Company', plan_selection: 'vPBX Business Plan', monthly_recurring: 'R1,250.00' },
  'landline-numbers': { name: 'Alex Example', email: 'alex@example.com', contactNumber: '012 555 0100', company: 'Example Company', areaCode: '012', minuteBundle: '500 minutes', numberRental: 'Monthly' },
  'sip-trunks': { name: 'Alex Example', email: 'alex@example.com', phone: '012 555 0100', company: 'Example Company', plan_selection: '10 SIP channels', monthly_recurring: 'R950.00' },
  'telkom-one': { name: 'Alex Example', email: 'alex@example.com', contactNumber: '012 555 0100', company: 'Example Company', plan_selection: 'Telkom One 100 GB', total_signup_cost: 'R199.00' },
  'telkom-data-sim': { name: 'Alex Example', email: 'alex@example.com', contactNumber: '012 555 0100', company: 'Example Company', plan_selection: 'Telkom Data 100 GB', total_signup_cost: 'R199.00' },
  'mtn-data-sim': { name: 'Alex Example', email: 'alex@example.com', contactNumber: '012 555 0100', company: 'Example Company', order_type: 'New SIM Card', plan_selection: 'MTN Data 100 GB', total_signup_cost: 'R199.00' },
  'mtn-fixed-lte': { name: 'Alex Example', email: 'alex@example.com', contactNumber: '012 555 0100', company: 'Example Company', plan_selection: 'MTN Fixed LTE 100 GB', total_signup_cost: 'R199.00' },
  'mtn-mobile-lte': { name: 'Alex Example', email: 'alex@example.com', contactNumber: '012 555 0100', company: 'Example Company', plan_selection: 'MTN Mobile LTE 100 GB', total_signup_cost: 'R199.00' },
};
