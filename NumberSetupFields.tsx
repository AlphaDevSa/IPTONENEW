import React, { forwardRef, useEffect, useImperativeHandle, useState } from 'react';
import { Button } from './components/Button';
import { Label } from './components/Label';
import { TelephoneInput } from './components/TelephoneInput';
import { MOBICONTACT_AREA_CODES } from './mobiContactPricing';
import {
  calculateNumberPortingFee,
  formatNumberPortingFee,
  getNumberPortingRate,
} from './numberPortingPricing';
import { isValidTenDigitTelephone } from './telephoneValidation';

export type NumberSetupChoice = 'new' | 'port';

export interface NumberSetupSelection {
  choice: NumberSetupChoice;
  areaCode: string;
  portedNumbers: string[];
}

export interface NumberSetupHandle {
  validate: () => NumberSetupSelection | null;
  getValue: () => NumberSetupSelection;
}

interface NumberSetupFieldsProps {
  idPrefix: string;
  initialChoice?: NumberSetupChoice;
  onNumberCountChange?: (count: number) => void;
  onPortingFeeChange?: (fee: number) => void;
  onSelectionChange?: (selection: NumberSetupSelection) => void;
  hideAreaCode?: boolean;
}

interface PortNumberEntry {
  id: number;
  value: string;
}

export const getNumberSetupOrderFields = (selection: NumberSetupSelection) => ({
  number_setup_type: selection.choice,
  number_setup: selection.choice === 'new' ? 'New number' : 'Port existing number(s)',
  phone_choice: selection.choice === 'new'
    ? selection.areaCode ? `New South African number, area code ${selection.areaCode}` : 'New number'
    : 'Port existing number(s)',
  area_code: selection.choice === 'new' ? selection.areaCode : '',
  ported_numbers: selection.portedNumbers.join('\n'),
  number_count: String(selection.choice === 'new' ? 1 : selection.portedNumbers.length),
  porting_fee: formatNumberPortingFee(
    selection.choice === 'port' ? calculateNumberPortingFee(selection.portedNumbers.length) : 0,
  ),
});

export const getNumberSetupSummary = (selection: NumberSetupSelection) =>
  selection.choice === 'new'
    ? `New number (area code ${selection.areaCode})`
    : `Port existing numbers: ${selection.portedNumbers.join(', ')}`;

const NumberSetupFields = forwardRef<NumberSetupHandle, NumberSetupFieldsProps>(
      ({ idPrefix, initialChoice = 'new', onNumberCountChange, onPortingFeeChange, onSelectionChange, hideAreaCode = false }, ref) => {
    const [choice, setChoice] = useState<NumberSetupChoice>(initialChoice);
    const [areaCode, setAreaCode] = useState(MOBICONTACT_AREA_CODES[0] || '');
    const [numbers, setNumbers] = useState<PortNumberEntry[]>([{ id: 1, value: '' }]);
    const [error, setError] = useState('');

    const getValue = (): NumberSetupSelection => ({
      choice,
      areaCode: choice === 'new' && !hideAreaCode ? areaCode : '',
      portedNumbers: choice === 'port' ? numbers.map(({ value }) => value.trim()) : [],
    });

    useEffect(() => {
      const current: NumberSetupSelection = {
        choice,
        areaCode: choice === 'new' && !hideAreaCode ? areaCode : '',
        portedNumbers: choice === 'port' ? numbers.map(({ value }) => value.trim()) : [],
      };
      onNumberCountChange?.(choice === 'port' ? numbers.length : 1);
      onPortingFeeChange?.(choice === 'port' ? calculateNumberPortingFee(numbers.length) : 0);
      onSelectionChange?.(current);
    }, [choice, areaCode, numbers, hideAreaCode, onNumberCountChange, onPortingFeeChange, onSelectionChange]);

    const validate = (): NumberSetupSelection | null => {
      let message = '';
      if (choice === 'new' && !hideAreaCode && !areaCode) {
        message = 'Choose an area code for your new number.';
      } else if (choice === 'port') {
        const values = numbers.map(({ value }) => value.trim());
        const normalized = values.map((value) => value.replace(/[\s().-]/g, ''));
        if (!values.length || values.some((value) => !value)) {
          message = 'Enter every number you want to port.';
        } else if (values.some((value) => !isValidTenDigitTelephone(value))) {
          message = 'Each number to port must contain exactly 10 digits.';
        } else if (new Set(normalized).size !== normalized.length) {
          message = 'Each number to port must be unique.';
        }
      }
      setError(message);
      return message ? null : getValue();
    };

    useImperativeHandle(ref, () => ({ validate, getValue }), [choice, areaCode, numbers, hideAreaCode]);

    return (
      <section aria-labelledby={`${idPrefix}-heading`} className="space-y-4">
        <div>
          <h3 id={`${idPrefix}-heading`} className="mb-3 text-sm font-semibold text-gray-800">Number setup</h3>
          <fieldset>
            <legend className="sr-only">Choose how to get your number</legend>
            <div className="grid grid-cols-2 gap-2">
              {(['new', 'port'] as const).map((option) => (
                <label
                  key={option}
                  className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-3 text-sm ${choice === option ? 'border-brand-blue bg-blue-50' : 'border-gray-200'}`}
                >
                  <input
                    type="radio"
                    name="number_setup_type"
                    value={option}
                    checked={choice === option}
                    required
                    onChange={() => {
                      setChoice(option);
                      setError('');
                    }}
                  />
                  <span>{option === 'new' ? 'New number' : 'Port existing number(s)'}</span>
                </label>
              ))}
            </div>
          </fieldset>
        </div>

        {choice === 'new' ? (hideAreaCode ? null : (
          <div className="max-w-sm">
            <Label htmlFor={`${idPrefix}-area-code`}>South African area code</Label>
            <select
              id={`${idPrefix}-area-code`}
              name="area_code"
              required
              value={areaCode}
              onChange={(event) => {
                setAreaCode(event.target.value);
                setError('');
              }}
              className="mt-2 h-10 w-full rounded-md border border-gray-300 bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue"
            >
              {MOBICONTACT_AREA_CODES.map((code) => <option key={code} value={code}>{code}</option>)}
            </select>
            <p className="mt-1 text-xs text-gray-500">Number availability is confirmed when we process your request.</p>
          </div>
        )) : (
          <div>
            <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <Label>Numbers to port</Label>
                <p className="mt-1 text-xs text-gray-500">Enter each existing number using 10 local digits.</p>
              </div>
              <Button
                type="button"
                variant="outline"
                disabled={numbers.length >= 25}
                onClick={() => setNumbers((current) => [...current, { id: Math.max(...current.map((entry) => entry.id)) + 1, value: '' }])}
              >
                Add a number
              </Button>
            </div>
            <div className="space-y-3">
              {numbers.map((entry, index) => (
                <div key={entry.id} className="flex items-end gap-3">
                  <div className="min-w-0 flex-1">
                    <Label htmlFor={`${idPrefix}-ported-${entry.id}`}>Number to port {index + 1}</Label>
                    <TelephoneInput
                      id={`${idPrefix}-ported-${entry.id}`}
                      name="ported_numbers"
                      value={entry.value}
                      onChange={(event) => {
                        setNumbers((current) => current.map((item) => item.id === entry.id ? { ...item, value: event.target.value } : item));
                        setError('');
                      }}
                      aria-invalid={!!error}
                    />
                  </div>
                  {numbers.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        setNumbers((current) => current.filter((item) => item.id !== entry.id));
                        setError('');
                      }}
                      className="mb-1 rounded-md border border-gray-200 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"
                      aria-label={`Remove number ${index + 1}`}
                    >
                      Remove
                    </button>
                  )}
                </div>
              ))}
            </div>
            <p className="mt-2 text-xs text-gray-500">Add up to 25 numbers.</p>
            <p className="mt-2 text-sm font-semibold text-gray-800" aria-live="polite">
              Porting fee ({numbers.length} × R{getNumberPortingRate(numbers.length)}): {formatNumberPortingFee(calculateNumberPortingFee(numbers.length))} once-off
            </p>
          </div>
        )}
        <input type="hidden" name="number_setup" value={choice === 'new' ? 'New number' : 'Port existing number(s)'} />
        <input type="hidden" name="phone_choice" value={choice === 'new' ? (hideAreaCode ? 'New mobile number range' : `New South African number, area code ${areaCode}`) : 'Port existing number(s)'} />
        <input type="hidden" name="number_count" value={choice === 'port' ? numbers.length : 1} />
        <input
          type="hidden"
          name="porting_fee"
          value={formatNumberPortingFee(choice === 'port' ? calculateNumberPortingFee(numbers.length) : 0)}
        />
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      </section>
    );
  },
);

NumberSetupFields.displayName = 'NumberSetupFields';

export default NumberSetupFields;
