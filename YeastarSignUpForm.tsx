
import React, { useRef, useState } from 'react';
import { Button } from './components/Button';
import { Input } from './components/Input';
import { Label } from './components/Label';
import { FORMSPREE_ENDPOINT, PBX_SIGNUP_CONFIRMATION_PATH, PBX_SIGNUP_CONFIRMATION_URL } from './config';
import { submitOrderEmail } from './orderEmailSubmission';
import { WhatsAppSolid } from './components/icons';
import { TelephoneInput } from './components/TelephoneInput';
import { getTelephoneValidationError } from './telephoneValidation';
import NumberSetupFields, { getNumberSetupOrderFields, getNumberSetupSummary, type NumberSetupHandle } from './NumberSetupFields';

interface YeastarSignUpFormProps {
    plan: {
        name: string;
        price: string;
    };
}

interface FormData {
    name: string;
    company: string;
    email: string;
    phone: string;
    areaCode: string;
    numberRental: string;
    userQty: string;
    minuteBundle: string;
}

interface FormErrors {
    name?: string;
    company?: string;
    email?: string;
    phone?: string;
    areaCode?: string;
    numberRental?: string;
    terms?: string;
    userQty?: string;
    minuteBundle?: string;
}

const rentalOptions = [
    "Monthly Line Rental - R49 Per Month",
    "Yearly Line Rental - R199 Per Year"
];

const getPriceFromOption = (option: string | undefined): number => {
    if (!option) return 0;
    const match = option.match(/R\s?(\d+)/);
    return match ? parseInt(match[1], 10) : 0;
};

const minuteBundleOptions = [
    "100 minutes - R49 per month",
    "250 minutes - R99 per month",
    "500 minutes - R199 per month",
    "750 minutes - R289 per month",
    "1000 minutes - R395 per month",
    "2000 minutes - R790 per month",
    "2500 minutes - R980 per month",
    "5000 minutes - R1750 per month",
    "10 000 minutes - R2950 per month",
];

const YeastarSignUpForm: React.FC<YeastarSignUpFormProps> = ({ plan }) => {
    // Both Enterprise and Ultimate now require a minimum of 5 extensions
    const requiresMin5 = plan.name === 'Yeastar Enterprise' || plan.name === 'Yeastar Ultimate';
    
    const [formData, setFormData] = useState<FormData>({ 
        name: "", company: "", email: "", phone: "", 
        areaCode: "", numberRental: "", minuteBundle: "",
        userQty: requiresMin5 ? "5" : "1"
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
        if (!formData.email.trim()) {
            newErrors.email = "Email is required.";
        } else if (!/\S+@\S+\.\S+/.test(formData.email)) {
            newErrors.email = "Email address is invalid.";
        }
        const phoneError = getTelephoneValidationError(formData.phone);
        if (phoneError) newErrors.phone = phoneError;
        if (!formData.numberRental) newErrors.numberRental = "Please select a rental option.";
        if (!formData.minuteBundle) newErrors.minuteBundle = "Please select a minute bundle.";
        
        const qty = parseInt(formData.userQty);
        if (isNaN(qty) || qty < 1) {
            newErrors.userQty = "At least 1 user is required.";
        } else if (requiresMin5 && qty < 5) {
            newErrors.userQty = `A minimum of 5 extensions is required for the ${plan.name} plan.`;
        }

        if (!acceptedTerms) newErrors.terms = "You must accept the terms and conditions.";
        return newErrors;
    };

    // Calculation Logic
    const basePrice = parseInt(plan.price);
    const qty = parseInt(formData.userQty) || (requiresMin5 ? 5 : 1);
    const planPrice = qty * basePrice;

    const rentalPrice = getPriceFromOption(formData.numberRental);
    const rentalTotal = rentalPrice * numberCount;
    const isRentalYearly = formData.numberRental.toLowerCase().includes('year');
    const bundlePrice = getPriceFromOption(formData.minuteBundle);
    const totalDueNow = planPrice + rentalTotal + bundlePrice + portingFee;
    const monthlyRecurring = planPrice + (isRentalYearly ? 0 : rentalTotal) + bundlePrice;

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
            const response = await submitOrderEmail('yeastar-pbx', {
                    ...formData,
                    plan_selection: `${plan.name} (${qty} Seats @ R${basePrice}/ea)`,
                    plan_cost: `R${planPrice}`,
                    rental_option: `${formData.numberRental} × ${numberCount} number${numberCount === 1 ? '' : 's'} = R${rentalTotal}`,
                    line_rental_total: `R${rentalTotal}`,
                    ...getNumberSetupOrderFields(numberSetup),
                    minute_bundle: formData.minuteBundle,
                    bundle_cost: `R${bundlePrice}`,
                    total_due_now: `R${totalDueNow}`,
                    monthly_recurring: `R${monthlyRecurring}`,
                    _subject: `New Yeastar PBX Sign-Up: ${plan.name}`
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

        let text = `*New Yeastar PBX Sign-Up*\n\n` +
            `*Plan:* ${plan.name} (${qty} Seats @ R${basePrice}/ea)\n` +
            `*Name:* ${formData.name}\n` +
            `*Company:* ${formData.company}\n` +
            `*Email:* ${formData.email}\n` +
            `*Phone:* ${formData.phone}\n` +
            `*Number Setup:* ${getNumberSetupSummary(numberSetup)}\n` +
            `*Rental:* ${formData.numberRental} × ${numberCount} = R${rentalTotal}\n` +
            `*Minute Bundle:* ${formData.minuteBundle}\n` +
            `*Users/Seats:* ${formData.userQty}`;

        window.open(`https://wa.me/27836000152?text=${encodeURIComponent(text)}`, '_blank');
    };
  
    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        const { id, value } = e.target;
        setFormData(prev => ({ ...prev, [id]: value }));
        if(errors[id as keyof FormErrors]) {
            setErrors(prev => ({...prev, [id]: undefined}));
        }
    };

    return (
        <div className="grid md:grid-cols-2 gap-8 lg:gap-12 items-start">
            <div>
                <form action="/api/order-emails/no-script" method="POST" onSubmit={handleSubmit} className="space-y-6">
                    <input type="hidden" name="plan_selection" value={`${plan.name} (${plan.price} per user)`} />
                    <input type="hidden" name="_subject" value={`New Yeastar PBX Sign-Up: ${plan.name}`} />
                    <input type="hidden" name="_next" value={PBX_SIGNUP_CONFIRMATION_URL} />
                    {status === 'error' && <p role="alert" className="text-red-600 text-center bg-red-50 p-3 rounded-md">Something went wrong. Please try again or contact us directly.</p>}
                    <div className="text-center mb-6 bg-gray-50 p-4 rounded-lg md:hidden">
                        <p className="font-semibold text-gray-800">You've selected the <span className="text-brand-blue">{plan.name}</span> plan.</p>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-6">
                        <div>
                            <Label htmlFor="name">Full Name</Label>
                            <Input id="name" name="name" required value={formData.name} onChange={handleChange} className={errors.name ? 'border-red-500' : ''} aria-invalid={!!errors.name} />
                            {errors.name && <p className="text-red-600 text-sm mt-1">{errors.name}</p>}
                        </div>
                        <div>
                            <Label htmlFor="company">Company (Optional)</Label>
                            <Input id="company" name="company" value={formData.company} onChange={handleChange} />
                        </div>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-6">
                        <div>
                            <Label htmlFor="email">Email Address</Label>
                            <Input id="email" name="email" type="email" required value={formData.email} onChange={handleChange} className={errors.email ? 'border-red-500' : ''} aria-invalid={!!errors.email} />
                            {errors.email && <p className="text-red-600 text-sm mt-1">{errors.email}</p>}
                        </div>
                        <div>
                            <Label htmlFor="phone">Phone Number</Label>
                            <TelephoneInput id="phone" name="phone" value={formData.phone} onChange={handleChange} className={errors.phone ? 'border-red-500' : ''} aria-invalid={!!errors.phone} />
                            {errors.phone && <p className="text-red-600 text-sm mt-1">{errors.phone}</p>}
                        </div>
                    </div>

                    <hr className="my-6 border-gray-200" />
                    
                    <div className="mb-6">
                        <Label htmlFor="userQty">Number of Users/Seats {requiresMin5 && <span className="text-xs text-brand-blue font-bold ml-1">(Min. 5)</span>}</Label>
                        <Input 
                            id="userQty" 
                            name="userQty"
                            type="number" 
                            min={requiresMin5 ? "5" : "1"} 
                            required
                            value={formData.userQty} 
                            onChange={handleChange} 
                            className={errors.userQty ? 'border-red-500' : ''}
                            aria-invalid={!!errors.userQty}
                        />
                        {errors.userQty && <p className="text-red-600 text-sm mt-1">{errors.userQty}</p>}
                        <p className="text-xs text-gray-500 mt-1">R{basePrice} per user per month. Includes 500 minutes each.</p>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-6">
                        <div className="sm:col-span-2"><NumberSetupFields ref={numberSetupRef} idPrefix="yeastar-pbx" onNumberCountChange={setNumberCount} onPortingFeeChange={setPortingFee} /></div>

                        <div>
                            <Label htmlFor="numberRental">Landline Number Rental</Label>
                            <select id="numberRental" name="numberRental" required value={formData.numberRental} onChange={handleChange} className={`flex h-10 w-full rounded-md border bg-transparent px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue focus:ring-offset-2 ${errors.numberRental ? 'border-red-500' : 'border-gray-300'}`} aria-invalid={!!errors.numberRental}>
                                <option value="">Please select...</option>
                                {rentalOptions.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                            </select>
                            {errors.numberRental && <p className="text-red-600 text-sm mt-1">{errors.numberRental}</p>}
                        </div>
                    </div>

                    <div className="mt-6">
                        <Label htmlFor="minuteBundle">Monthly Minute Bundle</Label>
                        <select
                            id="minuteBundle"
                            name="minuteBundle"
                            required
                            value={formData.minuteBundle}
                            onChange={handleChange}
                            className={`flex h-10 w-full rounded-md border bg-transparent px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue focus:ring-offset-2 ${errors.minuteBundle ? 'border-red-500' : 'border-gray-300'}`}
                            aria-invalid={!!errors.minuteBundle}
                        >
                            <option value="" disabled>Please select...</option>
                            {minuteBundleOptions.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                        </select>
                        {errors.minuteBundle && <p className="text-red-600 text-sm mt-1">{errors.minuteBundle}</p>}
                        <p className="text-xs text-gray-500 mt-1">Bundles are billed monthly in addition to selected plan.</p>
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
                            {status === 'submitting' ? 'Submitting...' : 'Complete Sign Up'}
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
                <p className="text-blue-200 mb-6">{plan.name} Plan Selection</p>
                <div className="space-y-4 flex-grow">
                    <div className="flex justify-between items-baseline pb-2 border-b border-blue-600">
                        <span>
                            {plan.name} ({qty} Seats)
                        </span>
                        <span className="font-bold text-xl">R{planPrice}.00</span>
                    </div>
                    <div className="flex justify-between items-baseline pb-2 border-b border-blue-600">
                        <span>Number Rental ({numberCount} number{numberCount === 1 ? '' : 's'})</span>
                        <span className="font-bold text-xl">{rentalTotal > 0 ? `R${rentalTotal}.00` : '-'}</span>
                    </div>
                    {portingFee > 0 && <div className="flex justify-between items-baseline pb-2 border-b border-blue-600">
                        <span>Number porting</span><span className="font-bold text-xl">R{portingFee}.00</span>
                    </div>}
                    <div className="flex justify-between items-baseline pb-2 border-b border-blue-600">
                        <span>Monthly Minute Bundle</span>
                        <span className="font-bold text-xl">{bundlePrice > 0 ? `R${bundlePrice}.00` : '-'}</span>
                    </div>
                    
                    <div className="flex justify-between items-baseline pt-4">
                        <span className="text-lg font-semibold">Total Due Now</span>
                        <span className="font-bold text-2xl text-brand-green">
                            R{totalDueNow}.00
                        </span>
                    </div>
                </div>
                <div className="mt-6 text-center">
                    <p className="font-semibold">
                        Monthly Recurring: R{monthlyRecurring}.00
                    </p>
                    <p className="mt-4 text-sm text-blue-200">Submit the form to secure your plan. Our team will contact you to finalize setup.</p>
                </div>
            </div>
        </div>
    );
};

export default YeastarSignUpForm;
