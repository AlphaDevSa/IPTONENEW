
import React, { useRef, useState } from 'react';
import { Button } from './components/Button';
import { Input } from './components/Input';
import { Label } from './components/Label';
import DropdownSelect from './components/DropdownSelect';
import { FORMSPREE_ENDPOINT, PBX_SIGNUP_CONFIRMATION_PATH, PBX_SIGNUP_CONFIRMATION_URL } from './config';
import { WhatsAppSolid } from './components/icons';
import { TelephoneInput } from './components/TelephoneInput';
import { getTelephoneValidationError } from './telephoneValidation';
import { submitOrderEmail } from './orderEmailSubmission';
import NumberSetupFields, { getNumberSetupOrderFields, getNumberSetupSummary, type NumberSetupHandle } from './NumberSetupFields';

interface IPTHostedExtensionsSignUpFormProps {
    plan: {
        name: string;
        price: string;
        extensions: number;
    };
}

interface FormData {
    name: string;
    company: string;
    email: string;
    phone: string;
    streetAddress: string;
    city: string;
    areaCode: string;
    numberRental: string;
    minuteBundle: string;
}

interface FormErrors {
    name?: string;
    company?: string;
    email?: string;
    phone?: string;
    streetAddress?: string;
    city?: string;
    areaCode?: string;
    numberRental?: string;
    minuteBundle?: string;
    terms?: string;
}

const minuteBundleOptions = [
    "100 minutes - R49 pm",
    "250 minutes - R99 pm", "500 minutes - R199 pm", "750 minutes - R289 pm", "1000 minutes - R395 pm",
    "2000 minutes - R790 pm", "2500 minutes - R980 pm", "5000 minutes - R1750 pm", "10 000 minutes - R2950 pm"
];

const rentalOptions = [
    "Monthly Line Rental - R49 Per Month",
    "Yearly Line Rental - R199 Per Year"
];

const parseRandAmount = (value: string): number => {
    const normalized = value.replace(/[^\d,.-]/g, '');
    const commaIndex = normalized.lastIndexOf(',');
    const dotIndex = normalized.lastIndexOf('.');

    let decimalValue = normalized;
    if (commaIndex > dotIndex) {
        decimalValue = normalized.replace(/\./g, '').replace(',', '.');
    } else if (dotIndex > commaIndex) {
        decimalValue = normalized.replace(/,/g, '');
    }

    const amount = Number(decimalValue);
    return Number.isFinite(amount) ? amount : 0;
};

const getPriceFromOption = (option: string | undefined): number => {
    if (!option) return 0;
    const match = option.match(/R\s*([\d\s.,]+)/i);
    return match ? parseRandAmount(match[1]) : 0;
};

const parsePlanPrice = (priceStr: string): number => parseRandAmount(priceStr);

const formatRand = (amount: number): string =>
    `R${new Intl.NumberFormat('en-ZA', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    }).format(amount)}`;

const IPTHostedExtensionsSignUpForm: React.FC<IPTHostedExtensionsSignUpFormProps> = ({ plan }) => {
    const [formData, setFormData] = useState<FormData>({ 
        name: "", company: "", email: "", phone: "", streetAddress: "", city: "", areaCode: "", numberRental: "", minuteBundle: ""
    });
    const [acceptedTerms, setAcceptedTerms] = useState(false);
    const [errors, setErrors] = useState<FormErrors>({});
    const [status, setStatus] = useState<'idle' | 'submitting' | 'error'>('idle');
    const submissionInProgress = useRef(false);
    const numberSetupRef = useRef<NumberSetupHandle>(null);
    const [numberCount, setNumberCount] = useState(1);
    const [portingFee, setPortingFee] = useState(0);

    const validate = (): FormErrors => {
        const newErrors: FormErrors = {};
        if (!formData.name.trim()) newErrors.name = "Name is required.";
        if (!formData.company.trim()) newErrors.company = "Company is required.";
        if (!formData.email.trim()) {
            newErrors.email = "Email is required.";
        } else if (!/\S+@\S+\.\S+/.test(formData.email)) {
            newErrors.email = "Email address is invalid.";
        }
        const phoneError = getTelephoneValidationError(formData.phone);
        if (phoneError) newErrors.phone = phoneError;
        if (!formData.city.trim()) newErrors.city = "City is required.";
        if (!formData.numberRental) newErrors.numberRental = "Please select a rental option.";
        if (!formData.minuteBundle) newErrors.minuteBundle = "Please select a minute bundle.";
        if (!acceptedTerms) newErrors.terms = "You must accept the terms and conditions.";
        return newErrors;
    };

    const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        if (submissionInProgress.current) return;
        const numberSetup = numberSetupRef.current?.validate();
        if (!numberSetup) return;
        const validationErrors = validate();
        if (Object.keys(validationErrors).length > 0) {
            setErrors(validationErrors);
            return;
        }
        setErrors({});
        submissionInProgress.current = true;
        setStatus('submitting');
        
        try {
            const response = await submitOrderEmail('hosted-extensions', {
                    ...formData,
                    plan_selection: `${plan.name} (${plan.extensions} Extensions) - ${plan.price}/month`,
                    number_rental: `${formData.numberRental} × ${numberCount} number${numberCount === 1 ? '' : 's'} = ${formatRand(rentalTotal)}`,
                    minute_bundle: formData.minuteBundle,
                    ...getNumberSetupOrderFields(numberSetup),
                    total_due_now: formatRand(totalDueNow),
                    monthly_recurring: formatRand(monthlyRecurring),
                    _subject: `New IPT Hosted Extension Order: ${plan.name}`
                }, FORMSPREE_ENDPOINT);

            if (response.ok) {
                window.location.assign(PBX_SIGNUP_CONFIRMATION_PATH);
                return;
            } else {
                throw new Error('Form submission failed');
            }
        } catch (error) {
            submissionInProgress.current = false;
            setStatus('error');
        }
    };

    const handleWhatsAppSubmit = () => {
        const numberSetup = numberSetupRef.current?.validate();
        if (!numberSetup) return;
        const validationErrors = validate();
        if (Object.keys(validationErrors).length > 0) {
            setErrors(validationErrors);
            return;
        }
        setErrors({});

        const text = `*New IPT Hosted Extension Order*\n\n` +
            `*Plan:* ${plan.name} (${plan.price}/month)\n` +
            `*Name:* ${formData.name}\n` +
            `*Company:* ${formData.company}\n` +
            `*Email:* ${formData.email}\n` +
            `*Phone:* ${formData.phone}\n` +
            `*City:* ${formData.city}\n` +
            `*Number Setup:* ${getNumberSetupSummary(numberSetup)}\n` +
            `*Rental:* ${formData.numberRental} × ${numberCount} = ${formatRand(rentalTotal)}\n` +
            `*Minute Bundle:* ${formData.minuteBundle}\n` +
            `*Total Due Now:* ${formatRand(totalDueNow)}\n` +
            `*Monthly Recurring:* ${formatRand(monthlyRecurring)}`;

        window.open(`https://wa.me/27836000152?text=${encodeURIComponent(text)}`, '_blank');
    };
  
    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        const { id, value } = e.target;
        setFormData(prev => ({ ...prev, [id]: value }));
        if(errors[id as keyof FormErrors]) {
            setErrors(prev => ({...prev, [id]: undefined}));
        }
    };

    const handleDropdownChange = (id: 'areaCode' | 'numberRental' | 'minuteBundle', value: string) => {
        setFormData(prev => ({ ...prev, [id]: value }));
        if (errors[id]) {
            setErrors(prev => ({ ...prev, [id]: undefined }));
        }
    };

    // Calculation Logic
    const planPrice = parsePlanPrice(plan.price);
    const rentalPrice = getPriceFromOption(formData.numberRental);
    const rentalTotal = rentalPrice * numberCount;
    const bundlePrice = getPriceFromOption(formData.minuteBundle);
    const isRentalYearly = formData.numberRental.toLowerCase().includes('year');
    const totalDueNow = planPrice + rentalTotal + bundlePrice + portingFee;
    const monthlyRecurring = planPrice + bundlePrice + (isRentalYearly ? 0 : rentalTotal);

    return (
        <div className="grid md:grid-cols-2 gap-8 items-start">
            <div>
                <form action="/api/order-emails/no-script" method="POST" onSubmit={handleSubmit} className="space-y-6">
                    <input type="hidden" name="plan_selection" value={`${plan.name} (${plan.extensions} Extensions) - ${plan.price}/month`} />
                    <input type="hidden" name="_subject" value={`New IPT Hosted Extension Order: ${plan.name}`} />
                    <input type="hidden" name="_next" value={PBX_SIGNUP_CONFIRMATION_URL} />
                    {status === 'error' && <p role="alert" className="text-red-600 text-center bg-red-50 p-3 rounded-md">Something went wrong. Please try again.</p>}
                    
                    <div className="text-center mb-6 bg-gray-50 p-4 rounded-lg md:hidden">
                        <p className="font-semibold text-gray-800">Selected: <span className="text-brand-blue">{plan.name}</span></p>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-6">
                        <div>
                            <Label htmlFor="name">Full Name</Label>
                            <Input id="name" name="name" required value={formData.name} onChange={handleChange} className={errors.name ? 'border-red-500' : ''} />
                            {errors.name && <p className="text-red-600 text-sm mt-1">{errors.name}</p>}
                        </div>
                        <div>
                            <Label htmlFor="company">Company</Label>
                            <Input id="company" name="company" required value={formData.company} onChange={handleChange} className={errors.company ? 'border-red-500' : ''} />
                            {errors.company && <p className="text-red-600 text-sm mt-1">{errors.company}</p>}
                        </div>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-6">
                        <div>
                            <Label htmlFor="email">Email Address</Label>
                            <Input id="email" name="email" type="email" required value={formData.email} onChange={handleChange} className={errors.email ? 'border-red-500' : ''} />
                            {errors.email && <p className="text-red-600 text-sm mt-1">{errors.email}</p>}
                        </div>
                        <div>
                            <Label htmlFor="phone">Phone Number</Label>
                            <TelephoneInput id="phone" name="phone" value={formData.phone} onChange={handleChange} className={errors.phone ? 'border-red-500' : ''} />
                            {errors.phone && <p className="text-red-600 text-sm mt-1">{errors.phone}</p>}
                        </div>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-6">
                        <div>
                            <Label htmlFor="streetAddress">Address (Optional)</Label>
                            <Input id="streetAddress" name="streetAddress" value={formData.streetAddress} onChange={handleChange} />
                        </div>
                        <div>
                            <Label htmlFor="city">City</Label>
                            <Input id="city" name="city" required value={formData.city} onChange={handleChange} className={errors.city ? 'border-red-500' : ''} />
                            {errors.city && <p className="text-red-600 text-sm mt-1">{errors.city}</p>}
                        </div>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-6">
                        <div className="sm:col-span-2"><NumberSetupFields ref={numberSetupRef} idPrefix="hosted-extensions" onNumberCountChange={setNumberCount} onPortingFeeChange={setPortingFee} /></div>
                        <div>
                            <Label htmlFor="numberRental">Landline Number Rental</Label>
                            <DropdownSelect
                                id="numberRental"
                                value={formData.numberRental}
                                options={rentalOptions}
                                placeholder="Please select..."
                                onChange={(value) => handleDropdownChange('numberRental', value)}
                                invalid={!!errors.numberRental}
                                describedBy={errors.numberRental ? 'numberRental-error' : undefined}
                            />
                            {errors.numberRental && <p id="numberRental-error" className="text-red-600 text-sm mt-1">{errors.numberRental}</p>}
                        </div>
                    </div>

                    <div>
                        <Label htmlFor="minuteBundle">Minute Bundle</Label>
                        <DropdownSelect
                            id="minuteBundle"
                            value={formData.minuteBundle}
                            options={minuteBundleOptions}
                            placeholder="Please select a bundle..."
                            onChange={(value) => handleDropdownChange('minuteBundle', value)}
                            invalid={!!errors.minuteBundle}
                            describedBy={errors.minuteBundle ? 'minuteBundle-error' : undefined}
                        />
                        {errors.minuteBundle && <p id="minuteBundle-error" className="text-red-600 text-sm mt-1">{errors.minuteBundle}</p>}
                    </div>

                    <div className="flex items-start space-x-2">
                        <input
                            type="checkbox"
                            id="terms"
                            name="accepted_terms"
                            value="yes"
                            required
                            checked={acceptedTerms}
                            onChange={(e) => setAcceptedTerms(e.target.checked)}
                            className="mt-1 h-4 w-4 rounded border-gray-300 text-brand-blue focus:ring-brand-blue"
                        />
                        <label htmlFor="terms" className="text-sm text-gray-600">
                            I accept the <a href="https://www.iptone.co.za/terms-and-conditions" target="_blank" rel="noopener noreferrer" className="text-brand-blue hover:underline">Terms and Conditions</a>
                        </label>
                    </div>
                    {errors.terms && <p className="text-red-600 text-sm mt-1">{errors.terms}</p>}

                    <div className="flex flex-col sm:flex-row gap-4">
                        <Button type="submit" size="lg" className="w-full font-semibold flex-1" disabled={status === 'submitting'}>
                            {status === 'submitting' ? 'Submitting...' : 'Place Order'}
                        </Button>
                        <Button 
                            type="button" 
                            onClick={handleWhatsAppSubmit} 
                            size="lg" 
                            className="w-full font-semibold flex-1 bg-[#25D366] hover:bg-[#128C7E] text-white border-transparent"
                        >
                            <WhatsAppSolid className="w-5 h-5 mr-2" />
                            WhatsApp
                        </Button>
                    </div>
                </form>
            </div>

            {/* Summary Block */}
            <div className="bg-brand-blue text-white p-8 rounded-xl flex flex-col h-full shadow-xl">
                <h3 className="text-2xl font-bold text-brand-green">Order Summary</h3>
                <p className="text-blue-200 mb-6">{plan.name}</p>
                
                <div className="space-y-4 flex-grow">
                    <div className="flex justify-between items-center pb-2 border-b border-blue-600">
                        <span>Extensions Included</span>
                        <span className="font-bold text-xl">{plan.extensions}</span>
                    </div>
                    <div className="flex justify-between items-center pb-2 border-b border-blue-600">
                        <span>Monthly Subscription</span>
                        <span className="font-bold text-xl">{plan.price}</span>
                    </div>
                    <div className="flex justify-between items-baseline pb-2 border-b border-blue-600">
                        <span>Number Rental ({numberCount} number{numberCount === 1 ? '' : 's'})</span>
                        <span className="font-bold text-xl">
                            {rentalTotal > 0 ? `${formatRand(rentalTotal)} / ${isRentalYearly ? 'year' : 'month'}` : '-'}
                        </span>
                    </div>
                    {portingFee > 0 && <div className="flex justify-between items-baseline pb-2 border-b border-blue-600">
                        <span>Number porting</span><span className="font-bold text-xl">{formatRand(portingFee)}</span>
                    </div>}
                    <div className="flex justify-between items-baseline pb-2 border-b border-blue-600">
                        <span>Minute Bundle</span>
                        <span className="font-bold text-xl">{bundlePrice > 0 ? `${formatRand(bundlePrice)} / month` : '-'}</span>
                    </div>
                    
                    <div className="pt-4">
                        <div className="flex justify-between items-baseline pt-4">
                            <span className="text-lg font-semibold">Total Due Now</span>
                            <span className="font-bold text-2xl text-brand-green">
                                {formatRand(totalDueNow)}
                            </span>
                        </div>
                    </div>
                </div>
                
                <div className="mt-6 text-center">
                    <p className="font-semibold">
                        Monthly Recurring: {formatRand(monthlyRecurring)}
                    </p>
                    <p className="mt-4 text-sm text-blue-200">Includes the first month plus any yearly rental selected. Call charges excluded.</p>
                </div>
            </div>
        </div>
    );
};

export default IPTHostedExtensionsSignUpForm;
export { IPTHostedExtensionsSignUpForm };
