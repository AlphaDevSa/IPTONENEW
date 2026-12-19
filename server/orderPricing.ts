import {
  calculateMobiContactEstimate,
  MOBICONTACT_AREA_CODES,
  MOBICONTACT_MINUTE_BUNDLES,
} from '../mobiContactPricing';
import { calculateNumberPortingFee } from '../numberPortingPricing';
import type { OrderEmailFormKey } from '../orderEmailCatalog';

export type AuthoritativeOrderPrice = {
  dueNowCents: number;
  monthlyRecurringCents: number;
  paymentFrequency: 'monthly' | 'mixed' | 'none';
};

const minuteBundlePrices = new Map<number, number>(
  MOBICONTACT_MINUTE_BUNDLES.map(({ minutes, price }) => [minutes, price]),
);

const planPrices: Partial<Record<OrderEmailFormKey, Record<string, number>>> = {
  'openserve-fibre': {
    'Premium Fibre 20Mbps': 649,
    'Premium Fibre 25Mbps': 689,
    'Premium Fibre 50Mbps': 979,
  },
  'hosted-extensions': {
    'Hosted PBX 1': 79,
    'Hosted PBX 2': 158,
    'Hosted PBX 3': 474,
    'Hosted PBX 5': 395,
    'Hosted PBX 10': 750,
    'Hosted PBX 20': 1500,
    'Hosted PBX 30': 2250,
    'Hosted PBX 40': 3000,
    'Hosted PBX 50': 3450,
    'Hosted PBX 100': 6500,
    'Hosted PBX 125': 8125,
    'Hosted PBX 150': 9750,
    'Hosted PBX 175': 11375,
    'Hosted PBX 200': 12000,
    'Hosted PBX 300': 18000,
    'Hosted PBX 400': 24000,
  },
  'bicom-pbx': { 'Hosted Extension': 89 },
  'vodia-pbx': { 'Hosted Extension': 89 },
  'ucx-pbx': { 'Per User / Per Seat': 79 },
  'uxc-pbx': { 'UXC Enterprise': 89, 'UXC Ultimate': 129 },
  'yeastar-pbx': { 'Yeastar Enterprise': 89, 'Yeastar Ultimate': 129 },
  vpbx: {
    Starter: 199,
    Basic: 449,
    Regular: 759,
    Classic: 1099,
    Deluxe: 1289,
    Premium: 65,
  },
  'sip-trunks': { 'Monthly Plan': 99, 'Yearly Plan': 990 },
  'telkom-one': {
    'Telkom One Starter': 349,
    'Telkom One Pro': 459,
    'Telkom One Prime': 579,
    'Telkom One Business': 919,
    'Telkom One': 1729,
  },
  'mtn-data-sim': {
    'MTN 10GB': 149,
    'MTN 20GB': 199,
    'MTN 30GB': 229,
    'MTN 40GB': 249,
    'MTN 50GB': 295,
    'MTN 100GB': 390,
  },
};

const field = (fields: Record<string, string>, ...names: string[]) => {
  const normalized = new Map(
    Object.entries(fields).map(([key, value]) => [
      key.toLowerCase().replace(/[_\s-]/g, ''),
      value.trim(),
    ]),
  );
  for (const name of names) {
    const value = normalized.get(name.toLowerCase().replace(/[_\s-]/g, ''));
    if (value) return value;
  }
  return '';
};

const parseCount = (value: string, minimum = 1, maximum = 1000) => {
  if (!/^\d+$/.test(value.trim())) return null;
  const count = Number(value);
  return Number.isSafeInteger(count) && count >= minimum && count <= maximum ? count : null;
};

const knownPlan = (formKey: OrderEmailFormKey, value: string) => {
  const options = planPrices[formKey];
  if (!options) return null;
  const normalized = value.trim();
  const name = Object.keys(options)
    .sort((a, b) => b.length - a.length)
    .find((candidate) => normalized === candidate || (
      normalized.startsWith(candidate)
      && /^[\s([/-]/.test(normalized.slice(candidate.length, candidate.length + 1))
    ));
  return name ? { name, monthlyPrice: options[name] } : null;
};

const getBundlePrice = (value: string) => {
  const match = value.match(/^\s*([\d,\s]+)\s*minutes?\b/i);
  if (!match) return null;
  const minutes = Number(match[1].replace(/[,\s]/g, ''));
  const price = minuteBundlePrices.get(minutes);
  return price === undefined ? null : { minutes, price };
};

const getRentalFrequency = (fields: Record<string, string>) => {
  const explicit = field(fields, 'line_rental_frequency', 'rental_frequency').toLowerCase();
  if (explicit === 'monthly' || explicit === 'yearly') return explicit;
  const selected = field(fields, 'numberRental', 'number_rental', 'rental_option').toLowerCase();
  if (/\b(year|annual)\b/.test(selected)) return 'yearly';
  if (/\b(month|monthly|pm)\b/.test(selected)) return 'monthly';
  return null;
};

const getNumberCount = (fields: Record<string, string>, formKey: OrderEmailFormKey) => {
  const setup = field(fields, 'number_setup_type').toLowerCase();
  const ported = field(fields, 'ported_numbers')
    .split(/\r?\n/)
    .map((value) => value.trim())
    .filter(Boolean);
  if (setup === 'port') return ported.length || null;
  if (setup === 'new') return 1;
  if (formKey === 'number-porting') return ported.length || null;
  return 1;
};

const money = (amount: number) => `R${amount.toLocaleString('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})}`;

const writeCanonicalTotals = (
  fields: Record<string, string>,
  dueNow: number,
  monthlyRecurring: number,
) => {
  const dueNowText = money(dueNow);
  const monthlyText = money(monthlyRecurring);
  fields.total_due_now = dueNowText;
  fields.total_signup_cost = dueNowText;
  fields.upfront_payment_due = dueNowText;
  fields.monthly_recurring = monthlyText;
  fields.monthly_cost = monthlyText;
};

const portingPriceFor = (fields: Record<string, string>, numberCount: number) =>
  field(fields, 'number_setup_type').toLowerCase() === 'port'
    ? calculateNumberPortingFee(numberCount)
    : 0;

const rentalCostFor = (
  fields: Record<string, string>,
  numberCount: number,
  required: boolean,
) => {
  const frequency = getRentalFrequency(fields);
  if (!frequency) return required ? null : { frequency: 'monthly' as const, total: 0, monthly: 0 };
  const rate = frequency === 'monthly' ? 49 : 199;
  const total = rate * numberCount;
  return {
    frequency,
    total,
    monthly: frequency === 'monthly' ? total : 0,
  };
};

const bundleCostFor = (fields: Record<string, string>, required: boolean) => {
  const selected = getBundlePrice(field(fields, 'minute_bundle', 'minuteBundle'));
  if (!selected) return required ? null : { ...{ minutes: 0 }, price: 0 };
  return selected;
};

const calculatePbxPrice = (
  fields: Record<string, string>,
  formKey: 'bicom-pbx' | 'vodia-pbx' | 'ucx-pbx' | 'uxc-pbx' | 'yeastar-pbx' | 'vpbx',
) => {
  const plan = knownPlan(formKey, field(fields, 'plan_selection'));
  const userCount = formKey === 'vpbx' && plan?.name !== 'Premium'
    ? 1
    : parseCount(field(fields,
      formKey === 'bicom-pbx' || formKey === 'vodia-pbx'
        ? 'extensions'
        : formKey === 'vpbx'
          ? 'extension_qty'
          : 'user_qty',
      'total_extensions',
      'extensions',
      'userQty',
      'seats',
    ));
  if (!plan || !userCount) return null;

  const isPerUser = formKey === 'bicom-pbx'
    || formKey === 'vodia-pbx'
    || formKey === 'ucx-pbx'
    || formKey === 'uxc-pbx'
    || formKey === 'yeastar-pbx'
    || plan.name === 'Premium';
  if (formKey === 'yeastar-pbx' && userCount < 5) return null;
  if (formKey === 'vpbx' && plan.name === 'Premium' && userCount < 21) return null;
  if (formKey === 'vpbx' && plan.name !== 'Premium' && userCount > 1) {
    // Fixed vPBX packages are billed as one package. The displayed extension
    // quantity is not an extra charge for these plans.
  }

  const planTotal = isPerUser ? plan.monthlyPrice * userCount : plan.monthlyPrice;
  const bundle = bundleCostFor(fields, formKey !== 'uxc-pbx');
  if (!bundle) return null;
  const numberCount = getNumberCount(fields, formKey);
  const rental = rentalCostFor(fields, numberCount || 1, true);
  if (!numberCount || !rental) return null;
  const porting = portingPriceFor(fields, numberCount);
  const dueNow = planTotal + bundle.price + rental.total + porting;
  const monthly = planTotal + bundle.price + rental.monthly;
  fields.plan_selection = isPerUser
    ? `${plan.name} (${userCount} users @ ${money(plan.monthlyPrice)}/month)`
    : `${plan.name} package`;
  fields.plan_cost = money(planTotal);
  fields.extensions_cost = money(planTotal);
  fields.total_extensions = String(userCount);
  fields.number_count = String(numberCount);
  fields.minute_bundle = bundle.minutes
    ? `${bundle.minutes.toLocaleString('en-ZA')} minutes - ${money(bundle.price)} per month`
    : '';
  fields.number_rental = `${rental.frequency === 'monthly' ? 'Monthly' : 'Yearly'} line rental: ${money(rental.frequency === 'monthly' ? 49 : 199)} × ${numberCount} number${numberCount === 1 ? '' : 's'} = ${money(rental.total)} per ${rental.frequency === 'monthly' ? 'month' : 'year'}`;
  fields.line_rental_total = money(rental.total);
  fields.porting_fee = money(porting);
  fields.once_off_fee = money(porting);
  writeCanonicalTotals(fields, dueNow, monthly);
  return {
    dueNowCents: dueNow * 100,
    monthlyRecurringCents: monthly * 100,
    paymentFrequency: rental.frequency === 'yearly' ? 'mixed' : 'monthly',
  } satisfies AuthoritativeOrderPrice;
};

export const calculateAuthoritativeOrderPrice = (
  formKey: OrderEmailFormKey,
  fields: Record<string, string>,
): AuthoritativeOrderPrice | null => {
  if (formKey === 'mobicontact') {
    const seats = parseCount(field(fields, 'seats'));
    const setup = field(fields, 'number_setup_type');
    const frequency = field(fields, 'line_rental_frequency');
    const bundle = getBundlePrice(field(fields, 'minute_bundle', 'minuteBundle'));
    const numberCount = getNumberCount(fields, formKey);
    if (
      !seats
      || !numberCount
      || (setup !== 'new' && setup !== 'port')
      || (frequency !== 'monthly' && frequency !== 'yearly')
      || !bundle
      || (setup === 'new' && !MOBICONTACT_AREA_CODES.includes(field(fields, 'area_code') as (typeof MOBICONTACT_AREA_CODES)[number]))
    ) return null;
    const estimate = calculateMobiContactEstimate({
      seats,
      numberCount,
      rentalFrequency: frequency,
      numberSetup: setup,
      minuteBundle: bundle.minutes,
    });
    fields.number_count = String(numberCount);
    fields.minute_bundle = `${bundle.minutes.toLocaleString('en-ZA')} minutes - ${money(bundle.price)} per month`;
    fields.total_due_now = money(estimate.dueNow);
    fields.total_signup_cost = money(estimate.dueNow);
    fields.upfront_payment_due = money(estimate.dueNow);
    fields.monthly_recurring = money(estimate.monthlyRecurring);
    fields.monthly_cost = money(estimate.monthlyRecurring);
    return {
      dueNowCents: estimate.dueNow * 100,
      monthlyRecurringCents: estimate.monthlyRecurring * 100,
      paymentFrequency: frequency === 'yearly' ? 'mixed' : 'monthly',
    };
  }

  if (formKey === 'number-porting' || formKey === 'landline-numbers') {
    const numberCount = getNumberCount(fields, formKey);
    const rental = rentalCostFor(fields, numberCount || 1, true);
    const bundle = bundleCostFor(fields, true);
    if (!numberCount || !rental || !bundle) return null;
    const porting = portingPriceFor(fields, numberCount);
    const dueNow = rental.total + bundle.price + porting;
    const monthly = rental.monthly + bundle.price;
    fields.number_count = String(numberCount);
    fields.number_rental = `${rental.frequency === 'monthly' ? 'Monthly' : 'Yearly'} line rental: ${money(rental.frequency === 'monthly' ? 49 : 199)} × ${numberCount} number${numberCount === 1 ? '' : 's'} = ${money(rental.total)} per ${rental.frequency === 'monthly' ? 'month' : 'year'}`;
    fields.line_rental_total = money(rental.total);
    fields.minute_bundle = `${bundle.minutes.toLocaleString('en-ZA')} minutes - ${money(bundle.price)} per month`;
    fields.porting_fee = money(porting);
    fields.once_off_fee = money(porting);
    writeCanonicalTotals(fields, dueNow, monthly);
    return {
      dueNowCents: dueNow * 100,
      monthlyRecurringCents: monthly * 100,
      paymentFrequency: rental.frequency === 'yearly' ? 'mixed' : 'monthly',
    };
  }

  if (formKey === 'bicom-pbx' || formKey === 'vodia-pbx' || formKey === 'ucx-pbx'
    || formKey === 'uxc-pbx' || formKey === 'yeastar-pbx' || formKey === 'vpbx') {
    return calculatePbxPrice(fields, formKey);
  }

  if (formKey === 'mobile-cli') {
    const setup = field(fields, 'number_setup_type');
    const range = field(fields, 'cli_range', 'cliRange');
    const numberCount = getNumberCount(fields, formKey);
    const quantity = setup === 'port' ? numberCount : parseCount(field(fields, 'cli_qty', 'cliQty'));
    const bundle = bundleCostFor(fields, true);
    if (
      !numberCount
      || !quantity
      || !bundle
      || (setup !== 'new' && setup !== 'port')
      || (setup === 'new' && !['Network Neutral - 077', 'MTN - 083', 'Vodacom - 082 / 076'].includes(range))
    ) return null;
    const cliCost = quantity * 89;
    const porting = portingPriceFor(fields, numberCount);
    const dueNow = cliCost + bundle.price + porting;
    const monthly = cliCost + bundle.price;
    fields.number_count = String(numberCount);
    fields.cli_qty = String(quantity);
    fields.cli_cost = money(cliCost);
    fields.minute_bundle = `${bundle.minutes.toLocaleString('en-ZA')} minutes - ${money(bundle.price)} per month`;
    fields.porting_fee = money(porting);
    fields.once_off_fee = money(porting);
    writeCanonicalTotals(fields, dueNow, monthly);
    return {
      dueNowCents: dueNow * 100,
      monthlyRecurringCents: monthly * 100,
      paymentFrequency: 'monthly',
    };
  }

  if (formKey === 'ipt-pbx') {
    const extensions = parseCount(field(fields, 'extensions', 'total_extensions'));
    const numberCount = getNumberCount(fields, formKey);
    const rental = rentalCostFor(fields, numberCount || 1, true);
    if (!extensions || !numberCount || !rental) return null;
    const extensionCost = extensions * 199;
    const porting = portingPriceFor(fields, numberCount);
    const dueNow = extensionCost + rental.total + porting;
    const monthly = extensionCost + rental.monthly;
    fields.extensions_cost = money(extensionCost);
    fields.number_count = String(numberCount);
    fields.line_rental_total = money(rental.total);
    fields.porting_fee = money(porting);
    writeCanonicalTotals(fields, dueNow, monthly);
    return {
      dueNowCents: dueNow * 100,
      monthlyRecurringCents: monthly * 100,
      paymentFrequency: rental.frequency === 'yearly' ? 'mixed' : 'monthly',
    };
  }

  if (formKey === 'hosted-extensions') {
    const plan = knownPlan(formKey, field(fields, 'plan_selection'));
    const numberCount = getNumberCount(fields, formKey);
    const rental = rentalCostFor(fields, numberCount || 1, true);
    const bundle = bundleCostFor(fields, true);
    if (!plan || !numberCount || !rental || !bundle) return null;
    const porting = portingPriceFor(fields, numberCount);
    const dueNow = plan.monthlyPrice + rental.total + bundle.price + porting;
    const monthly = plan.monthlyPrice + rental.monthly + bundle.price;
    fields.plan_selection = `${plan.name} (${money(plan.monthlyPrice)}/month)`;
    fields.plan_cost = money(plan.monthlyPrice);
    fields.number_count = String(numberCount);
    fields.number_rental = `${rental.frequency === 'monthly' ? 'Monthly' : 'Yearly'} line rental: ${money(rental.frequency === 'monthly' ? 49 : 199)} × ${numberCount} number${numberCount === 1 ? '' : 's'} = ${money(rental.total)} per ${rental.frequency === 'monthly' ? 'month' : 'year'}`;
    fields.line_rental_total = money(rental.total);
    fields.minute_bundle = `${bundle.minutes.toLocaleString('en-ZA')} minutes - ${money(bundle.price)} per month`;
    fields.porting_fee = money(porting);
    fields.once_off_fee = money(porting);
    writeCanonicalTotals(fields, dueNow, monthly);
    return {
      dueNowCents: dueNow * 100,
      monthlyRecurringCents: monthly * 100,
      paymentFrequency: rental.frequency === 'yearly' ? 'mixed' : 'monthly',
    };
  }

  if (formKey === 'openserve-fibre') {
    const plan = knownPlan(formKey, field(fields, 'plan_selection'));
    if (!plan) return null;
    const dueNow = 299;
    writeCanonicalTotals(fields, dueNow, plan.monthlyPrice);
    fields.activation_fee = money(dueNow);
    fields.plan_selection = `${plan.name} (${money(plan.monthlyPrice)}/month)`;
    return {
      dueNowCents: dueNow * 100,
      monthlyRecurringCents: plan.monthlyPrice * 100,
      paymentFrequency: 'monthly',
    };
  }

  if (formKey === 'telkom-one') {
    const plan = knownPlan(formKey, field(fields, 'plan_selection'));
    const numberCount = getNumberCount(fields, formKey);
    if (!plan || !numberCount) return null;
    const activation = 99;
    const porting = portingPriceFor(fields, numberCount);
    const dueNow = activation + plan.monthlyPrice + porting;
    fields.activation_fee = money(activation);
    fields.porting_fee = money(porting);
    fields.once_off_fee = money(porting);
    fields.plan_selection = `${plan.name} (${money(plan.monthlyPrice)}/month)`;
    writeCanonicalTotals(fields, dueNow, plan.monthlyPrice);
    return {
      dueNowCents: dueNow * 100,
      monthlyRecurringCents: plan.monthlyPrice * 100,
      paymentFrequency: 'monthly',
    };
  }

  if (formKey === 'mtn-data-sim') {
    const plan = knownPlan(formKey, field(fields, 'plan_selection'));
    if (!plan) return null;
    const orderType = field(fields, 'order_type').toLowerCase();
    const activation = orderType.includes('existing') || orderType.includes('topup') ? 0 : 99;
    const dueNow = activation + plan.monthlyPrice;
    fields.activation_fee = money(activation);
    fields.plan_selection = `${plan.name} (${money(plan.monthlyPrice)}/month)`;
    writeCanonicalTotals(fields, dueNow, plan.monthlyPrice);
    return {
      dueNowCents: dueNow * 100,
      monthlyRecurringCents: plan.monthlyPrice * 100,
      paymentFrequency: 'monthly',
    };
  }

  if (formKey === 'sip-trunks') {
    const plan = knownPlan(formKey, field(fields, 'plan_selection'));
    const bundle = bundleCostFor(fields, true);
    const numberCount = getNumberCount(fields, formKey);
    if (!plan || !bundle || !numberCount) return null;
    const porting = portingPriceFor(fields, numberCount);
    const annual = plan.name === 'Yearly Plan';
    const dueNow = plan.monthlyPrice + bundle.price + porting;
    const monthly = (annual ? 0 : plan.monthlyPrice) + bundle.price;
    fields.plan_selection = `${plan.name} (${money(plan.monthlyPrice)}/${annual ? 'year' : 'month'})`;
    fields.minute_bundle = `${bundle.minutes.toLocaleString('en-ZA')} minutes - ${money(bundle.price)} per month`;
    fields.porting_fee = money(porting);
    fields.once_off_fee = money(porting);
    writeCanonicalTotals(fields, dueNow, monthly);
    return {
      dueNowCents: dueNow * 100,
      monthlyRecurringCents: monthly * 100,
      paymentFrequency: annual ? 'mixed' : 'monthly',
    };
  }

  // These legacy order keys do not currently expose a verifiable local plan
  // catalog. They must not create a payment link until their server-side
  // product prices are explicitly maintained here.
  return null;
};
