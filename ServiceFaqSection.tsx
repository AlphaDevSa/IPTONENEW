import React from 'react';
import Accordion from './Accordion';
import { serviceFaqData } from './faqData';

interface ServiceFaqSectionProps {
  path: string;
}

const ServiceFaqSection: React.FC<ServiceFaqSectionProps> = ({ path }) => {
  const faq = serviceFaqData[path];
  if (!faq) return null;

  return (
    <section className="bg-white py-16 sm:py-20" aria-labelledby="service-faq-heading">
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
        <div className="mb-10 text-center">
          <p className="mb-3 text-sm font-bold uppercase tracking-widest text-brand-blue">Service FAQs</p>
          <h2 id="service-faq-heading" className="text-3xl font-extrabold text-gray-900 sm:text-4xl">
            {faq.title} questions and answers
          </h2>
        </div>
        <div className="space-y-4">
          {faq.questions.map(({ q, a }) => (
            <Accordion key={q} title={q}>
              <p>{a}</p>
            </Accordion>
          ))}
        </div>
      </div>
    </section>
  );
};

export default ServiceFaqSection;
