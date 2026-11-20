import React from 'react';
import { useLocation } from 'react-router-dom';
import { useNavigation } from './NavigationContext';
import { ArrowRight, CheckCircle, MapPin, Signal, Tower, Zap } from './components/icons';
import { Button } from './components/Button';
import ServiceInquiryForm from './ServiceInquiryForm';
import ServiceFaqSection from './ServiceFaqSection';

type WirelessProductPath = '/connectivity/tarana-wireless' | '/connectivity/dedicated-5g';

interface WirelessProductContent {
  name: string;
  badge: string;
  title: string;
  description: string;
  overviewTitle?: string;
  overviewParagraphs?: string[];
  serviceName: string;
  includeAddressFields?: boolean;
  icon: React.ReactNode;
  benefits: { title: string; description: string }[];
  serviceCards?: string[];
  packages?: { name: string; description: string; downloadSpeed: string; uploadSpeed: string }[];
  availabilityNote: string;
}

const productContent: Record<WirelessProductPath, WirelessProductContent> = {
  '/connectivity/tarana-wireless': {
    name: 'Tarana Wireless',
    badge: 'Fixed Wireless Connectivity',
    title: 'Tarana Wireless: Next-level connectivity, no wires attached.',
    description: 'Urban, rural, or metro. Explore fast, unlimited wireless internet that works wherever fibre doesn’t exist.',
    overviewTitle: 'What is Tarana Wireless?',
    overviewParagraphs: [
      'Unlike traditional wireless internet, which depends on a true point-to-point connection, Tarana Wireless offers high-speed connectivity without requiring a traditional point-to-point link or a high site.',
      'It is not limited to point-to-point or high-site line-of-sight deployments. Availability and service design are confirmed after a location assessment.',
    ],
    serviceName: 'Tarana Wireless Inquiry',
    includeAddressFields: true,
    icon: <Signal className="w-10 h-10 text-brand-green" />,
    benefits: [
      {
        title: 'Consider more access options',
        description: 'Review fixed wireless alongside fibre and other connectivity choices for your site.',
      },
      {
        title: 'Plan around your location',
        description: 'Coverage and service design depend on the address, so each enquiry starts with a location review.',
      },
      {
        title: 'Fit the connection to your needs',
        description: 'Tell us how your team works and what the connection needs to support.',
      },
    ],
    serviceCards: ['50Mbs', '100Mbs', '200Mbs'],
    availabilityNote: 'Tarana Wireless availability and service design are confirmed after a location assessment.',
  },
  '/connectivity/dedicated-5g': {
    name: 'Dedicated 5G',
    badge: 'Business 5G Connectivity',
    title: 'Dedicated 5G connectivity for business',
    description: 'Discuss a 5G connection planned around your business site, coverage, and service requirements. Our team can help assess whether it fits as a primary connection or part of a backup plan.',
    overviewTitle: 'Reliable 5G for homes and businesses',
    overviewParagraphs: [
      'Unlike traditional 5G and Fixed 5G services, Dedicated 5G offers a stable, reliable connection with guaranteed speeds. It is suitable for both residential and business use, with broad coverage across major cities and towns.',
      'Dedicated 5G may be slightly more expensive than traditional 5G, but its consistent performance and guaranteed asymmetrical speeds help avoid the fluctuations common with traditional 5G connections. Coverage and service performance are confirmed for each address.',
    ],
    serviceName: 'Dedicated 5G',
    includeAddressFields: true,
    icon: <Tower className="w-10 h-10 text-brand-green" />,
    packages: [
      {
        name: 'Dedicated 5G Smart',
        description: 'Asymmetrical 5G — 20 Mbps down / 10 Mbps up.',
        downloadSpeed: '20 Mbps',
        uploadSpeed: '10 Mbps',
      },
      {
        name: 'Dedicated 5G Professional',
        description: 'Asymmetrical 5G — 50 Mbps down / 10 Mbps up.',
        downloadSpeed: '50 Mbps',
        uploadSpeed: '10 Mbps',
      },
    ],
    benefits: [
      {
        title: 'Review your site',
        description: 'Check location-specific coverage and connectivity options before choosing a service.',
      },
      {
        title: 'Plan for business use',
        description: 'Share the applications, users, and locations that the connection needs to support.',
      },
      {
        title: 'Discuss primary or backup use',
        description: 'Explore how 5G may fit your main connectivity setup or support business continuity.',
      },
    ],
    availabilityNote: 'Availability, performance, and service options depend on your location and network coverage.',
  },
};

const WirelessConnectivityProductPage: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigation();
  const path = location.pathname.replace(/\/$/, '') as WirelessProductPath;
  const product = productContent[path] ?? productContent['/connectivity/tarana-wireless'];

  const requestQuote = () => {
    document.getElementById('wireless-inquiry-form')?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <>
      <section className="relative overflow-hidden bg-gray-950 text-white">
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute -top-24 right-0 h-96 w-96 rounded-full bg-brand-blue/30 blur-[100px]" />
          <div className="absolute bottom-0 left-0 h-80 w-80 rounded-full bg-brand-green/10 blur-[100px]" />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-blue-900/20 via-transparent to-transparent" />
        </div>

        <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-4 py-20 sm:px-6 lg:grid-cols-2 lg:px-8 lg:py-28">
          <div>
            <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-brand-blue/40 bg-brand-blue/20 px-4 py-2 text-sm font-semibold text-blue-100">
              {product.icon}
              <span>{product.badge}</span>
            </div>
            <h1 className="mb-6 max-w-2xl text-4xl font-extrabold leading-tight sm:text-5xl lg:text-6xl">
              {product.title}
            </h1>
            <p className="mb-8 max-w-2xl text-lg leading-relaxed text-gray-300">
              {product.description}
            </p>
            <div className="flex flex-col gap-4 sm:flex-row">
              <Button size="lg" onClick={requestQuote} className="font-bold">
                Request a quote
                <ArrowRight className="ml-2 h-5 w-5" />
              </Button>
              <Button
                size="lg"
                variant="outline"
                onClick={() => navigate('/connectivity')}
                className="border-white/60 bg-transparent font-bold text-white hover:bg-white hover:text-gray-900"
              >
                All connectivity options
              </Button>
            </div>
          </div>

          <div className="relative">
            <div className="rounded-3xl border border-white/10 bg-white/5 p-6 shadow-2xl backdrop-blur sm:p-8">
              <div className="mb-8 flex items-center gap-4">
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-blue/25">
                  {product.icon}
                </div>
                <div>
                  <p className="text-sm font-semibold uppercase tracking-wider text-blue-200">Connectivity planning</p>
                  <h2 className="mt-1 text-2xl font-bold text-white">{product.name}</h2>
                </div>
              </div>
              <div className="space-y-4">
                {[
                  { icon: <MapPin className="h-5 w-5" />, text: 'Review your service location' },
                  { icon: <Zap className="h-5 w-5" />, text: 'Match options to your requirements' },
                  { icon: <CheckCircle className="h-5 w-5" />, text: 'Get clear next steps from our team' },
                ].map((item) => (
                  <div key={item.text} className="flex items-center gap-3 rounded-xl border border-white/10 bg-gray-900/50 p-4">
                    <span className="text-brand-green">{item.icon}</span>
                    <span className="font-medium text-gray-200">{item.text}</span>
                  </div>
                ))}
              </div>
              <p className="mt-6 text-sm leading-relaxed text-gray-400">{product.availabilityNote}</p>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-white py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto mb-12 max-w-3xl text-center">
            <p className="mb-3 text-sm font-bold uppercase tracking-widest text-brand-blue">{product.name}</p>
            <h2 className="text-3xl font-extrabold text-gray-900 sm:text-4xl">
              {product.overviewTitle ?? 'Connectivity planned around your site'}
            </h2>
            {product.overviewParagraphs ? (
              <div className="mt-4 space-y-4 text-lg leading-relaxed text-gray-600">
                {product.overviewParagraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
              </div>
            ) : (
              <p className="mt-4 text-lg leading-relaxed text-gray-600">
                Start with your address and business requirements. We’ll review the options and help you decide what to explore next.
              </p>
            )}
          </div>
          <div className="grid gap-6 md:grid-cols-3">
            {product.benefits.map((benefit, index) => (
              <article key={benefit.title} className="rounded-2xl border border-gray-200 bg-white p-7 shadow-sm">
                <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-brand-blue">
                  {index === 0 ? <Signal className="h-6 w-6" /> : index === 1 ? <MapPin className="h-6 w-6" /> : <Zap className="h-6 w-6" />}
                </div>
                <h3 className="mb-3 text-xl font-bold text-gray-900">{benefit.title}</h3>
                <p className="leading-relaxed text-gray-600">{benefit.description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {product.serviceCards && (
        <section className="bg-white py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="mx-auto mb-12 max-w-3xl text-center">
              <p className="mb-3 text-sm font-bold uppercase tracking-widest text-brand-blue">Tarana Wireless</p>
              <h2 className="text-3xl font-extrabold text-gray-900 sm:text-4xl">Choose a service option</h2>
            </div>
            <div className="grid gap-6 md:grid-cols-3">
              {product.serviceCards.map((speed) => (
                <article key={speed} className="overflow-hidden rounded-3xl border border-gray-200 bg-white shadow-lg">
                  <div className="bg-gradient-to-r from-gray-900 to-brand-blue px-7 py-7 text-white">
                    <p className="text-sm font-semibold uppercase tracking-wider text-blue-100">Business Wireless Tarana</p>
                    <h3 className="mt-3 text-3xl font-extrabold">{speed}</h3>
                  </div>
                  <div className="p-6">
                    <ul className="mb-6 grid gap-3 text-sm text-gray-700">
                      {[
                        'True Symmetrical Speed',
                        'Uncapped Access',
                        'No Fair Usage Policy',
                        'No Acceptable Usage Policy',
                        'No LOS / High Site Interference',
                      ].map((feature) => (
                        <li key={feature} className="flex items-center gap-2">
                          <CheckCircle className="h-4 w-4 flex-shrink-0 text-brand-green" />
                          <span>{feature}</span>
                        </li>
                      ))}
                    </ul>
                    <Button type="button" onClick={requestQuote} className="w-full font-bold">
                      Get a Quote
                    </Button>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}

      {product.packages && (
        <section className="bg-gray-50 py-20">
          <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
            <div className="mx-auto mb-12 max-w-3xl text-center">
              <p className="mb-3 text-sm font-bold uppercase tracking-widest text-brand-blue">Dedicated 5G packages</p>
              <h2 className="text-3xl font-extrabold text-gray-900 sm:text-4xl">Choose your package</h2>
              <p className="mt-4 text-lg text-gray-600">Compare the available download and upload speeds.</p>
            </div>
            <div className="grid gap-6 md:grid-cols-2">
              {product.packages.map((plan) => (
                <article key={plan.name} className="overflow-hidden rounded-3xl border border-gray-200 bg-white shadow-lg">
                  <div className="bg-gradient-to-r from-gray-900 to-brand-blue px-7 py-6 text-white">
                    <p className="text-sm font-semibold uppercase tracking-wider text-blue-100">Asymmetrical 5G</p>
                    <h3 className="mt-2 text-2xl font-extrabold">{plan.name}</h3>
                  </div>
                  <div className="p-7">
                    <p className="mb-6 text-gray-700">{plan.description}</p>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="rounded-2xl bg-blue-50 p-5">
                        <p className="text-sm font-medium text-gray-600">Download</p>
                        <p className="mt-1 text-2xl font-extrabold text-brand-blue">{plan.downloadSpeed}</p>
                      </div>
                      <div className="rounded-2xl bg-green-50 p-5">
                        <p className="text-sm font-medium text-gray-600">Upload</p>
                        <p className="mt-1 text-2xl font-extrabold text-gray-900">{plan.uploadSpeed}</p>
                      </div>
                    </div>
                    <ul className="mt-6 grid gap-3 text-sm text-gray-700 sm:grid-cols-2">
                      {[
                        'No Fair Usage Policy',
                        'No Acceptable Usage Policy',
                        'Truly Uncapped',
                        'Guaranteed speeds',
                      ].map((feature) => (
                        <li key={feature} className="flex items-center gap-2">
                          <CheckCircle className="h-4 w-4 flex-shrink-0 text-brand-green" />
                          <span>{feature}</span>
                        </li>
                      ))}
                    </ul>
                    <Button type="button" onClick={requestQuote} className="mt-6 w-full font-bold">
                      Get Quote
                    </Button>
                  </div>
                </article>
              ))}
            </div>
            <p className="mt-8 text-center text-sm font-medium text-gray-600">
              Compatible with all 5G Routers. Routers &amp; Hardware Optional.
            </p>
            <p className="mt-2 text-center text-sm font-medium text-gray-600">
              Router &amp; Hardware installation required.
            </p>
          </div>
        </section>
      )}

      {product.packages && (
        <section className="bg-white py-16 sm:py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="mx-auto mb-8 max-w-3xl text-center">
              <p className="mb-3 text-sm font-bold uppercase tracking-widest text-brand-blue">Coverage check</p>
              <h2 className="text-3xl font-extrabold text-gray-900 sm:text-4xl">Check coverage for your location</h2>
            </div>
            <div className="mx-auto h-[570px] w-3/4 overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm sm:h-[615px]">
              <iframe
                title="5G coverage map"
                src="https://coverage.onetel.co.za/"
                loading="lazy"
                referrerPolicy="strict-origin-when-cross-origin"
                allow="geolocation"
                className="-translate-y-12 block h-[618px] w-full border-0 sm:h-[663px]"
              />
            </div>
          </div>
        </section>
      )}

      <section className="bg-gray-50 py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:items-center">
            <div>
              <p className="mb-3 text-sm font-bold uppercase tracking-widest text-brand-blue">How it works</p>
              <h2 className="text-3xl font-extrabold text-gray-900 sm:text-4xl">A clear route to a quote</h2>
              <p className="mt-4 leading-relaxed text-gray-600">
                We’ll use your location and requirements to guide the conversation. No coverage or performance is promised until the service has been assessed.
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              {[
                { number: '01', title: 'Share your site', text: 'Tell us the address and how you plan to use the connection.' },
                { number: '02', title: 'Review options', text: 'Our team checks availability and relevant service choices.' },
                { number: '03', title: 'Get a quote', text: 'We’ll follow up with options and next steps for your site.' },
              ].map((step) => (
                <div key={step.number} className="rounded-2xl border border-gray-200 bg-white p-6">
                  <p className="mb-4 text-sm font-extrabold text-brand-blue">{step.number}</p>
                  <h3 className="mb-2 font-bold text-gray-900">{step.title}</h3>
                  <p className="text-sm leading-relaxed text-gray-600">{step.text}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section id="wireless-inquiry" className="scroll-mt-24 bg-white py-20">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 lg:grid-cols-[0.8fr_1.2fr] lg:px-8">
          <div>
            <p className="mb-3 text-sm font-bold uppercase tracking-widest text-brand-blue">Talk to our team</p>
            <h2 className="text-3xl font-extrabold text-gray-900 sm:text-4xl">Request {product.name}</h2>
            <p className="mt-4 leading-relaxed text-gray-600">
              Send us your details and a little about the site. Our connectivity team will get back to you to discuss availability and suitable options.
            </p>
            <p className="mt-5 rounded-xl bg-blue-50 p-4 text-sm leading-relaxed text-blue-900">
              {product.availabilityNote}
            </p>
          </div>
          <div id="wireless-inquiry-form" className="scroll-mt-24 rounded-3xl border border-gray-200 bg-gray-50 p-6 shadow-sm sm:p-8">
            <ServiceInquiryForm
              key={product.serviceName}
              serviceName={product.serviceName}
              includeAddressFields={product.includeAddressFields}
            />
          </div>
        </div>
      </section>
      <ServiceFaqSection path={path} />
    </>
  );
};

export default WirelessConnectivityProductPage;
