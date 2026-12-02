export const NUMBER_PORTING_STANDARD_RATE = 200;
export const NUMBER_PORTING_VOLUME_RATE = 150;
export const NUMBER_PORTING_VOLUME_THRESHOLD = 3;

export const getNumberPortingRate = (numberCount: number) =>
  numberCount >= NUMBER_PORTING_VOLUME_THRESHOLD
    ? NUMBER_PORTING_VOLUME_RATE
    : NUMBER_PORTING_STANDARD_RATE;

export const calculateNumberPortingFee = (numberCount: number) => {
  if (!Number.isSafeInteger(numberCount) || numberCount < 1) return 0;
  return numberCount * getNumberPortingRate(numberCount);
};

export const formatNumberPortingFee = (amount: number) => `R${amount.toLocaleString('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})}`;
