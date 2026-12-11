import {
  calculateNumberPortingFee,
  NUMBER_PORTING_STANDARD_RATE,
} from './numberPortingPricing';

export const MOBICONTACT_SEAT_MONTHLY_PRICE = 275;
export const MOBICONTACT_PORTING_PRICE_PER_NUMBER = NUMBER_PORTING_STANDARD_RATE;
export const MOBICONTACT_MONTHLY_RENTAL_PER_NUMBER = 49;
export const MOBICONTACT_YEARLY_RENTAL_PER_NUMBER = 199;

export const MOBICONTACT_AREA_CODES = [
  '010', '012', '013', '014', '015', '016', '017', '018',
  '021', '022', '023', '027', '028', '031', '032', '033', '034',
  '035', '036', '039', '041', '042', '043', '044', '045', '046',
  '047', '048', '049', '051', '053', '054', '056', '057', '058',
  '086', '087',
] as const;

export const MOBICONTACT_MINUTE_BUNDLES = [
  { minutes: 100, price: 49 },
  { minutes: 250, price: 99 },
  { minutes: 500, price: 199 },
  { minutes: 750, price: 289 },
  { minutes: 1000, price: 395 },
  { minutes: 2000, price: 790 },
  { minutes: 2500, price: 980 },
  { minutes: 5000, price: 1750 },
  { minutes: 10000, price: 2950 },
] as const;

export const calculateMobiContactEstimate = ({
  seats,
  numberCount,
  rentalFrequency,
  numberSetup,
  minuteBundle,
}: {
  seats: number;
  numberCount: number;
  rentalFrequency: 'monthly' | 'yearly';
  numberSetup: 'new' | 'port';
  minuteBundle: number;
}) => {
  const selectedBundle = MOBICONTACT_MINUTE_BUNDLES.find(({ minutes }) => minutes === minuteBundle);
  const seatTotal = seats * MOBICONTACT_SEAT_MONTHLY_PRICE;
  const rentalRate = rentalFrequency === 'yearly'
    ? MOBICONTACT_YEARLY_RENTAL_PER_NUMBER
    : MOBICONTACT_MONTHLY_RENTAL_PER_NUMBER;
  const rentalTotal = numberCount * rentalRate;
  const portingTotal = numberSetup === 'port' ? calculateNumberPortingFee(numberCount) : 0;
  const bundleTotal = selectedBundle?.price ?? 0;
  const monthlyRecurring = seatTotal + (rentalFrequency === 'monthly' ? rentalTotal : 0) + bundleTotal;
  const upfrontTotal = portingTotal + (rentalFrequency === 'yearly' ? rentalTotal : 0);

  return {
    seatTotal,
    rentalTotal,
    portingTotal,
    bundleTotal,
    monthlyRecurring,
    upfrontTotal,
    dueNow: monthlyRecurring + upfrontTotal,
  };
};
