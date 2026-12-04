import React from 'react';
import { Link } from 'react-router-dom';
import { landlineCityPages } from './landlineCityPages';

const LandlineLocationsPage: React.FC = () => (
  <main className="bg-white text-slate-900">
    <section className="relative isolate overflow-hidden bg-gradient-to-br from-slate-950 via-blue-950 to-blue-800 text-white">
      <div aria-hidden="true" className="absolute -right-24 -top-32 -z-10 h-96 w-96 rounded-full border border-white/10 shadow-[0_0_0_40px_rgba(255,255,255,0.03),0_0_0_90px_rgba(255,255,255,0.02)]" />
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8 lg:py-24">
        <p className="text-sm font-bold uppercase tracking-[0.18em] text-lime-300">IPT One · Virtual Landline Numbers</p>
        <h1 className="mt-4 max-w-4xl text-4xl font-black tracking-tight sm:text-5xl lg:text-6xl">
          Business Landline Numbers by City in South Africa
        </h1>
        <p className="mt-6 max-w-3xl text-lg leading-8 text-blue-100">
          Explore geographic business number information for major South African cities. Each city page explains its local area-code reference and how to ask IPT One about a new number or number porting.
        </p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <Link
            to="/services/landline-numbers#order-section"
            className="inline-flex min-h-12 items-center justify-center rounded-xl bg-lime-400 px-6 py-3 text-sm font-extrabold text-slate-950 transition hover:bg-lime-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            View landline options
          </Link>
          <Link
            to="/locations"
            className="inline-flex min-h-12 items-center justify-center rounded-xl border border-white/35 px-6 py-3 text-sm font-bold text-white transition hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            Browse all South African places
          </Link>
        </div>
      </div>
    </section>

    <section aria-labelledby="city-pages-heading" className="bg-slate-50 py-14 sm:py-18">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl">
          <p className="text-sm font-bold uppercase tracking-[0.15em] text-blue-700">City guides</p>
          <h2 id="city-pages-heading" className="mt-2 text-3xl font-black tracking-tight text-slate-950 sm:text-4xl">
            Choose a city or area code
          </h2>
          <p className="mt-4 text-base leading-7 text-slate-600">
            These guides cover geographic business landline numbers in Gauteng, the Western Cape, KwaZulu-Natal, the Eastern Cape, the Free State, Limpopo and Mpumalanga.
          </p>
        </div>

        <ul className="mt-9 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {landlineCityPages.map((city) => (
            <li key={city.slug}>
              <Link
                to={`/services/landline-numbers/${city.slug}`}
                className="group flex h-full min-h-44 flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                aria-label={`Landline number information for ${city.name}, ${city.province}, area code ${city.areaCode}`}
              >
                <span className="text-xs font-bold uppercase tracking-[0.14em] text-slate-500">{city.province}</span>
                <span className="mt-2 text-xl font-extrabold text-slate-950 group-hover:text-blue-800">{city.name}</span>
                <span className="mt-4 inline-flex w-fit items-center rounded-full bg-blue-50 px-3 py-1.5 text-sm font-bold text-blue-800">
                  Area code {city.areaCode}
                </span>
                <span className="mt-auto pt-5 text-sm font-bold text-blue-700">
                  View city guide <span aria-hidden="true">→</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>

    <section aria-labelledby="availability-heading" className="py-14 sm:py-18">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(260px,0.65fr)] lg:px-8">
        <div>
          <p className="text-sm font-bold uppercase tracking-[0.15em] text-blue-700">Before you order</p>
          <h2 id="availability-heading" className="mt-2 text-3xl font-black tracking-tight text-slate-950">Area codes identify a region, not live availability</h2>
          <p className="mt-4 max-w-3xl text-base leading-7 text-slate-600">
            A listed area code is a geographic reference and does not guarantee that a new number is available or that an existing number is eligible to port. IPT One confirms number inventory and porting eligibility before an order is accepted.
          </p>
          <p className="mt-4 max-w-3xl text-base leading-7 text-slate-600">
            Virtual landline numbers use VoIP and can be answered through supported apps or devices. You can check the current rental and ordering options on the main landline numbers page.
          </p>
        </div>
        <aside className="rounded-2xl border border-blue-100 bg-blue-50 p-6 sm:p-8">
          <h3 className="text-xl font-extrabold text-slate-950">Need another town or suburb?</h3>
          <p className="mt-3 text-sm leading-6 text-slate-700">
            Search the full South African place-name directory, then contact IPT One to check the specific number and service requirements.
          </p>
          <div className="mt-6 flex flex-col items-start gap-3">
            <Link to="/locations" className="font-bold text-blue-800 underline underline-offset-4">Search all locations</Link>
            <Link to="/contact" className="font-bold text-blue-800 underline underline-offset-4">Contact IPT One</Link>
          </div>
        </aside>
      </div>
    </section>
  </main>
);

export default LandlineLocationsPage;
