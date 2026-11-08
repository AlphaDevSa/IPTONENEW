
import type { FC } from 'react';
import Hero from './components/Hero';
import { CheckCircle, Users, TrendingUp, Shield, Zap, Building, ArrowRight, MessageSquare, Check, Briefcase, DollarSign } from './components/icons';
import { Button } from './components/Button';
import CtaSection from './components/CtaSection';
import { Card, CardContent } from './components/Card';
import { useNavigation } from './NavigationContext';

const AgentsPage: FC = () => {
    const navigate = useNavigation();

    const steps = [
        {
            title: "1. You Refer",
            desc: "Spot an opportunity? Introduce us to a business that needs VoIP, Fibre, or Cloud solutions.",
            icon: <Users className="w-8 h-8 text-white" />,
            bg: "bg-blue-500"
        },
        {
            title: "2. We Close",
            desc: "Our expert sales team handles the consultation, quoting, closing, and onboarding process.",
            icon: <CheckCircle className="w-8 h-8 text-white" />,
            bg: "bg-brand-green"
        },
        {
            title: "3. You Earn",
            desc: "Once the client pays, you get paid. Earn a recurring percentage every single month.",
            icon: <TrendingUp className="w-8 h-8 text-white" />,
            bg: "bg-gray-900"
        }
    ];

    return (
        <>
            <Hero
                title={
                    <>
                        Turn Your Network Into <span className="text-brand-green">Net Worth</span>
                    </>
                }
                subtitle="Join the IPT One Agent Program. Earn recurring monthly commissions by referring clients to South Africa's most reliable telecoms provider."
                badge={
                    <>
                        <Briefcase className="w-4 h-4" />
                        <span>Partner Program</span>
                    </>
                }
                visual={
                    <div className="relative w-full max-w-md">
                        {/* Glow */}
                        <div className="absolute inset-0 bg-brand-green/20 rounded-full blur-[80px] -z-10"></div>

                        {/* Main Dashboard Card */}
                        <div className="relative z-20 bg-gray-800/80 backdrop-blur-xl border border-gray-700 rounded-2xl p-6 shadow-2xl transform hover:scale-[1.02] transition-transform duration-500">
                            <div className="flex justify-between items-center mb-6 border-b border-gray-700 pb-4">
                                <div>
                                    <p className="text-xs text-gray-400 uppercase tracking-wider font-semibold">Estimated Payout</p>
                                    <h3 className="text-3xl font-bold text-white mt-1">R 12,450.00</h3>
                                </div>
                                <div className="bg-green-500/20 p-3 rounded-xl border border-green-500/30">
                                    <TrendingUp className="w-6 h-6 text-green-500" />
                                </div>
                            </div>

                            {/* Recent Referrals List */}
                            <div className="space-y-3">
                                <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Recent Activity</p>
                                
                                <div className="flex items-center justify-between bg-gray-700/50 p-3 rounded-xl border border-gray-600 hover:bg-gray-700 transition-colors">
                                    <div className="flex items-center space-x-3">
                                        <div className="bg-brand-blue/20 p-2 rounded-lg">
                                            <Users className="w-4 h-4 text-brand-blue" />
                                        </div>
                                        <div>
                                            <p className="text-sm font-bold text-gray-200">Legal Firm A</p>
                                            <p className="text-xs text-gray-400">Hosted PBX (10 Ext)</p>
                                        </div>
                                    </div>
                                    <span className="text-xs font-bold text-brand-green bg-brand-green/10 px-2 py-1 rounded">+ R850 pm</span>
                                </div>

                                <div className="flex items-center justify-between bg-gray-700/50 p-3 rounded-xl border border-gray-600 hover:bg-gray-700 transition-colors">
                                    <div className="flex items-center space-x-3">
                                        <div className="bg-purple-500/20 p-2 rounded-lg">
                                            <Zap className="w-4 h-4 text-purple-400" />
                                        </div>
                                        <div>
                                            <p className="text-sm font-bold text-gray-200">Design Studio</p>
                                            <p className="text-xs text-gray-400">100Mbps Fibre</p>
                                        </div>
                                    </div>
                                    <span className="text-xs font-bold text-brand-green bg-brand-green/10 px-2 py-1 rounded">+ R450 pm</span>
                                </div>
                            </div>

                            <div className="mt-6 pt-4 border-t border-gray-700 flex justify-between items-center">
                                <span className="text-xs text-gray-400">Next Payout</span>
                                <span className="text-xs font-mono text-white bg-gray-900 border border-gray-600 px-2 py-1 rounded">25th of Month</span>
                            </div>
                        </div>

                        {/* Floating Element 1 */}
                        <div className="absolute -top-6 -right-6 z-30 bg-brand-green text-gray-900 p-4 rounded-xl shadow-xl flex items-center space-x-3 animate-bounce-slow border border-white/20">
                            <DollarSign className="w-6 h-6" />
                            <div>
                                <p className="text-xs font-bold uppercase opacity-80">Commission</p>
                                <p className="text-sm font-bold">Recurring</p>
                            </div>
                        </div>
                    </div>
                }
            >
                <div className="flex flex-col sm:flex-row gap-4">
                    <Button size="lg" onClick={() => navigate('/sign-up')} className="font-bold shadow-lg shadow-brand-green/20">
                        Join Program
                    </Button>
                    <Button 
                        size="lg" 
                        variant="outline" 
                        className="font-bold text-white border-white hover:bg-white hover:text-gray-900"
                        onClick={() => navigate('/contact')}
                    >
                        Email Partner Manager
                    </Button>
                </div>
            </Hero>

            {/* How it works */}
            <section className="py-20 bg-white">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                    <div className="text-center max-w-3xl mx-auto mb-16">
                        <h2 className="text-3xl font-bold text-gray-900 mb-4">Simple Process, Serious Revenue</h2>
                        <p className="text-lg text-gray-600">
                            We've stripped away the complexity. You don't need to be a telecoms expert to succeed as an IPT One Agent.
                        </p>
                    </div>

                    <div className="grid md:grid-cols-3 gap-8 relative">
                        {/* Connecting Line (Desktop) */}
                        <div className="hidden md:block absolute top-12 left-[16%] right-[16%] h-1 bg-gray-100 -z-10"></div>

                        {steps.map((step, idx) => (
                            <div key={idx} className="flex flex-col items-center text-center group">
                                <div className={`w-24 h-24 rounded-3xl flex items-center justify-center mb-6 shadow-xl ${step.bg} transform transition-transform group-hover:scale-110 duration-300`}>
                                    {step.icon}
                                </div>
                                <h3 className="text-xl font-bold text-gray-900 mb-3">{step.title}</h3>
                                <p className="text-gray-600 leading-relaxed max-w-xs">{step.desc}</p>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            {/* Why Join */}
            <section className="py-20 bg-gray-50">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                    <div className="grid md:grid-cols-2 gap-16 items-center">
                        <div>
                            <div className="inline-flex items-center rounded-full px-3 py-1 text-sm font-medium text-brand-blue bg-blue-50 mb-6 border border-blue-100">
                                <Shield className="w-4 h-4 mr-2" />
                                Risk-Free Partnership
                            </div>
                            <h2 className="text-3xl font-bold text-gray-900 mb-6">Why Partner with IPT One?</h2>
                            <p className="text-lg text-gray-600 mb-6">
                                We treat our agents as an extension of our team. We provide the tools, reliability, and support you need to confidently recommend us to your most valued clients.
                            </p>
                            
                            <ul className="space-y-4">
                                <li className="flex items-start">
                                    <div className="bg-green-100 p-1 rounded-full mr-3 mt-1">
                                        <Check className="w-4 h-4 text-green-700" />
                                    </div>
                                    <div>
                                        <h4 className="font-bold text-gray-900">Passive Income Stream</h4>
                                        <p className="text-sm text-gray-600">Build a compounding revenue stream that pays you month after month.</p>
                                    </div>
                                </li>
                                <li className="flex items-start">
                                    <div className="bg-green-100 p-1 rounded-full mr-3 mt-1">
                                        <Check className="w-4 h-4 text-green-700" />
                                    </div>
                                    <div>
                                        <h4 className="font-bold text-gray-900">No Administrative Burden</h4>
                                        <p className="text-sm text-gray-600">We handle billing, technical support, and installations. You just refer.</p>
                                    </div>
                                </li>
                                <li className="flex items-start">
                                    <div className="bg-green-100 p-1 rounded-full mr-3 mt-1">
                                        <Check className="w-4 h-4 text-green-700" />
                                    </div>
                                    <div>
                                        <h4 className="font-bold text-gray-900">Broad Product Portfolio</h4>
                                        <p className="text-sm text-gray-600">From Hosted PBX to Fiber and 5G, we have solutions for every client.</p>
                                    </div>
                                </li>
                            </ul>
                        </div>
                        
                        <div className="bg-white p-8 rounded-3xl shadow-xl border border-gray-100">
                            <h3 className="font-bold text-gray-900 mb-6 text-xl">Perfect for:</h3>
                            <div className="grid grid-cols-2 gap-4">
                                <div className="p-4 bg-gray-50 rounded-xl text-center hover:bg-blue-50 transition-colors cursor-default">
                                    <Zap className="w-8 h-8 text-brand-blue mx-auto mb-2" />
                                    <span className="font-medium text-gray-700">IT Consultants</span>
                                </div>
                                <div className="p-4 bg-gray-50 rounded-xl text-center hover:bg-blue-50 transition-colors cursor-default">
                                    <Building className="w-8 h-8 text-brand-blue mx-auto mb-2" />
                                    <span className="font-medium text-gray-700">Property Managers</span>
                                </div>
                                <div className="p-4 bg-gray-50 rounded-xl text-center hover:bg-blue-50 transition-colors cursor-default">
                                    <Users className="w-8 h-8 text-brand-blue mx-auto mb-2" />
                                    <span className="font-medium text-gray-700">Cabling Installers</span>
                                </div>
                                <div className="p-4 bg-gray-50 rounded-xl text-center hover:bg-blue-50 transition-colors cursor-default">
                                    <Briefcase className="w-8 h-8 text-brand-blue mx-auto mb-2" />
                                    <span className="font-medium text-gray-700">Business Coaches</span>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            {/* Program Information */}
            <section className="py-20 bg-brand-blue text-white">
                <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
                    <div className="text-center">
                        <h2 className="text-3xl font-bold mb-6">Join the Program</h2>
                        <p className="text-blue-100 text-lg mb-8 leading-relaxed max-w-3xl mx-auto">
                            Ready to start earning? Create an affiliate account to get started. There are no joining fees and no minimum commitments.
                        </p>
                        <div className="flex justify-center mb-8">
                            <Button
                                size="lg"
                                onClick={() => navigate('/sign-up')}
                                className="font-bold shadow-lg shadow-brand-green/20"
                            >
                                Join Program
                            </Button>
                        </div>
                        <div className="bg-blue-800/50 p-6 rounded-2xl border border-blue-700 max-w-xl mx-auto text-left">
                            <div className="flex items-center mb-4">
                                <MessageSquare className="w-6 h-6 text-brand-green mr-3" />
                                <span className="font-bold text-lg">Have questions first?</span>
                            </div>
                            <p className="text-blue-200 mb-4">
                                Our partner manager is available to discuss commission structures and SLAs.
                            </p>
                            <Button
                                variant="outline"
                                className="border-white text-white hover:bg-white hover:text-brand-blue"
                                onClick={() => navigate('/contact')}
                            >
                                Email Partner Team
                            </Button>
                        </div>
                    </div>
                </div>
            </section>

            <CtaSection />
        </>
    );
};

export default AgentsPage;
