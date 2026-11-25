import React from 'react';
import { Input, type InputProps } from './Input';
import { TELEPHONE_INPUT_PATTERN } from '../telephoneValidation';

const TelephoneInput = React.forwardRef<HTMLInputElement, Omit<InputProps, 'type' | 'required' | 'pattern'>>(
  (props, ref) => (
    <Input
      {...props}
      ref={ref}
      type="tel"
      inputMode="numeric"
      autoComplete="tel"
      required
      pattern={TELEPHONE_INPUT_PATTERN}
      title="Enter exactly 10 digits. Spaces, parentheses, dots, or hyphens are allowed."
      maxLength={24}
    />
  ),
);

TelephoneInput.displayName = 'TelephoneInput';

export { TelephoneInput };
