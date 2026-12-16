import React, { useCallback, useEffect, useRef, useState } from 'react';
import Modal from './Modal';
import { ORDER_WHATSAPP_VERIFICATION_EVENT, type WhatsAppOrderVerificationResult } from './orderEmailSubmission';
import { isValidTenDigitTelephone } from './telephoneValidation';

type VerificationRequestDetail = {
  suggestedNumber: string;
  accepted: boolean;
  resolve: (result: WhatsAppOrderVerificationResult | null) => void;
};

type VerificationRequestEvent = CustomEvent<VerificationRequestDetail>;

const localDigits = (value: string) => value.replace(/[\s().-]/g, '');

const parseJson = async (response: Response) => {
  try {
    return await response.json() as Record<string, unknown>;
  } catch {
    return {};
  }
};

const WhatsAppOrderVerification: React.FC = () => {
  const [request, setRequest] = useState<VerificationRequestDetail | null>(null);
  const [phoneNumber, setPhoneNumber] = useState('');
  const [challengeId, setChallengeId] = useState('');
  const [code, setCode] = useState('');
  const [otpRequired, setOtpRequired] = useState(false);
  const [checkingOtpSetup, setCheckingOtpSetup] = useState(false);
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const resolverRef = useRef<VerificationRequestDetail['resolve'] | null>(null);
  const triggerRef = useRef<HTMLElement | null>(null);

  const finish = useCallback((result: WhatsAppOrderVerificationResult | null) => {
    const trigger = triggerRef.current;
    resolverRef.current?.(result);
    resolverRef.current = null;
    triggerRef.current = null;
    setRequest(null);
    setPhoneNumber('');
    setChallengeId('');
    setCode('');
    setOtpRequired(false);
    setCheckingOtpSetup(false);
    setStep('phone');
    setBusy(false);
    setError('');
    if (trigger) {
      window.requestAnimationFrame(() => {
        if (trigger.isConnected) trigger.focus();
      });
    }
  }, []);

  useEffect(() => {
    const handleRequest = (event: Event) => {
      const customEvent = event as VerificationRequestEvent;
      const detail = customEvent.detail;
      if (!detail || detail.accepted || resolverRef.current) return;
      detail.accepted = true;
      triggerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      resolverRef.current = detail.resolve;
      setRequest(detail);
      setPhoneNumber(detail.suggestedNumber);
      setChallengeId('');
      setCode('');
      setStep('phone');
      setError('');
      setOtpRequired(false);
      setCheckingOtpSetup(true);
      void (async () => {
        try {
          const response = await fetch('/api/whatsapp-otp/status', {
            headers: { Accept: 'application/json' },
          });
          const payload = await parseJson(response);
          if (resolverRef.current === detail.resolve) {
            setOtpRequired(response.ok && payload.otpRequired === true);
          }
        } catch {
          if (resolverRef.current === detail.resolve) setOtpRequired(false);
        } finally {
          if (resolverRef.current === detail.resolve) setCheckingOtpSetup(false);
        }
      })();
    };
    window.addEventListener(ORDER_WHATSAPP_VERIFICATION_EVENT, handleRequest);
    return () => {
      window.removeEventListener(ORDER_WHATSAPP_VERIFICATION_EVENT, handleRequest);
      resolverRef.current?.(null);
      resolverRef.current = null;
    };
  }, []);

  const sendCode = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalizedNumber = localDigits(phoneNumber);
    if (!isValidTenDigitTelephone(phoneNumber) || !normalizedNumber.startsWith('0')) {
      setError('Enter a South African WhatsApp number using 10 local digits, starting with 0.');
      return;
    }
    if (!otpRequired) {
      finish({ whatsappNumber: normalizedNumber, verificationToken: '' });
      return;
    }

    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/whatsapp-otp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ phoneNumber: normalizedNumber }),
      });
      const payload = await parseJson(response);
      if (!response.ok || typeof payload.challengeId !== 'string') {
        setError(typeof payload.error === 'string' ? payload.error : 'We could not send a WhatsApp code. Try again.');
        return;
      }
      setPhoneNumber(normalizedNumber);
      setChallengeId(payload.challengeId);
      setStep('code');
    } catch {
      setError('We could not reach WhatsApp verification. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const verifyCode = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!/^\d{6}$/.test(code)) {
      setError('Enter the six-digit code sent to your WhatsApp.');
      return;
    }

    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/whatsapp-otp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ phoneNumber: localDigits(phoneNumber), challengeId, code }),
      });
      const payload = await parseJson(response);
      if (
        !response.ok
        || payload.verified !== true
        || typeof payload.verificationToken !== 'string'
        || typeof payload.phoneNumber !== 'string'
      ) {
        setError(typeof payload.error === 'string' ? payload.error : 'We could not verify that code. Try again.');
        return;
      }
      finish({
        whatsappNumber: payload.phoneNumber,
        verificationToken: payload.verificationToken,
      });
    } catch {
      setError('We could not reach WhatsApp verification. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  if (!request) return null;

  return (
    <Modal
      title={otpRequired || checkingOtpSetup ? 'Verify your WhatsApp number' : 'Enter your WhatsApp number'}
      onClose={() => finish(null)}
      isOpen
      maxWidth="max-w-lg"
      overlayZIndex={70}
    >
      <div className="space-y-5">
        <p className="text-sm leading-6 text-gray-600">
          {otpRequired
            ? 'Verify a WhatsApp number before we submit your order. We will include this number with your order details.'
            : 'Enter the WhatsApp number you want included with your order.'}
        </p>
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
        {step === 'phone' ? (
          <form onSubmit={sendCode} className="space-y-4">
            <label htmlFor="order-whatsapp-number" className="block text-sm font-semibold text-gray-800">
              WhatsApp number <span aria-hidden="true" className="text-red-600">*</span>
              <input
                id="order-whatsapp-number"
                type="tel"
                inputMode="tel"
                autoComplete="tel-national"
                required
                maxLength={16}
                value={phoneNumber}
                onChange={(event) => setPhoneNumber(event.target.value)}
                aria-describedby="order-whatsapp-help"
                className="mt-1.5 min-h-11 w-full rounded-lg border border-gray-300 px-3.5 py-2.5 text-base text-gray-900 focus:border-blue-700 focus:outline-none focus:ring-4 focus:ring-blue-700/10"
                placeholder="083 600 0152"
              />
            </label>
            <p id="order-whatsapp-help" className="text-xs leading-5 text-gray-500">
              Use 10 South African local digits. Do not include +27.
            </p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" onClick={() => finish(null)} className="min-h-11 rounded-lg border border-gray-300 px-5 text-sm font-semibold text-gray-700 hover:bg-gray-50">
                Cancel order
              </button>
              <button type="submit" disabled={busy || checkingOtpSetup} className="min-h-11 rounded-lg bg-[#00539B] px-5 text-sm font-bold text-white hover:bg-[#003f76] disabled:cursor-wait disabled:opacity-60">
                {checkingOtpSetup
                  ? 'Checking WhatsApp setup…'
                  : busy
                    ? 'Sending code…'
                    : otpRequired
                      ? 'Send WhatsApp code'
                      : 'Continue with WhatsApp number'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={verifyCode} className="space-y-4">
            <p className="text-sm text-gray-700">
              Enter the six-digit code sent to <strong>{phoneNumber}</strong>.
            </p>
            <label htmlFor="order-whatsapp-code" className="block text-sm font-semibold text-gray-800">
              Verification code
              <input
                id="order-whatsapp-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                required
                maxLength={6}
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                className="mt-1.5 min-h-11 w-full rounded-lg border border-gray-300 px-3.5 py-2.5 text-center text-lg tracking-[0.35em] text-gray-900 focus:border-blue-700 focus:outline-none focus:ring-4 focus:ring-blue-700/10"
                placeholder="123456"
              />
            </label>
            <p className="text-xs leading-5 text-gray-500">The code expires after five minutes. If it expires, change the number to request another code.</p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
              <button type="button" disabled={busy} onClick={() => { setStep('phone'); setCode(''); setError(''); }} className="min-h-11 rounded-lg border border-gray-300 px-5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-60">
                Change number
              </button>
              <div className="flex flex-col-reverse gap-2 sm:flex-row">
                <button type="button" disabled={busy} onClick={() => finish(null)} className="min-h-11 rounded-lg border border-gray-300 px-5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-60">
                  Cancel order
                </button>
                <button type="submit" disabled={busy || code.length !== 6} className="min-h-11 rounded-lg bg-[#00539B] px-5 text-sm font-bold text-white hover:bg-[#003f76] disabled:cursor-wait disabled:opacity-60">
                  {busy ? 'Verifying…' : 'Verify and submit order'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
};

export default WhatsAppOrderVerification;
