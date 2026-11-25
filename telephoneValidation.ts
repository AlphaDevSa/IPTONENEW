export const TELEPHONE_INPUT_PATTERN = String.raw`[\s\(\)\.\-]*[0-9](?:[\s\(\)\.\-]*[0-9]){9}[\s\(\)\.\-]*`;

export const getTelephoneValidationError = (value: string, label = 'Phone number'): string | undefined => {
  if (!value.trim()) return `${label} is required.`;
  if (!new RegExp(`^${TELEPHONE_INPUT_PATTERN}$`).test(value.trim())) {
    return `${label} must contain exactly 10 digits.`;
  }
  return undefined;
};

export const isValidTenDigitTelephone = (value: string): boolean =>
  new RegExp(`^${TELEPHONE_INPUT_PATTERN}$`).test(value.trim());
