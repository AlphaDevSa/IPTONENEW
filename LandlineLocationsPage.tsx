import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { landlineCityPages } from './landlineCityPages';
import { locationEntries, locationSource, provinces } from './locationDirectoryData';
import type { DirectoryLocation } from './locationDirectoryData';
import { provinceRoutes } from './provinceRouteInfo';

const normalize = (value: string) =>
  value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().trim();

const LandlineLocationsPage: React.FC = () => {
  const [query, setQuery] = useState('');
  const [selectedProvince, setSelectedProvince] = useState('all');
  const normalizedQuery = normalize(query);
  const filteredEntries = useMemo(() => locationEntries.filter((entry) => {
    const matchesProvince = selectedProvince === 'all' || entry.provinceCode === selectedProvince;
    const matchesQuery = !normalizedQuery || [entry.name, ...entry.aliases].some((name) =>
      normalize(name).includes(normalizedQuery),
    );
    return matchesProvince && matchesQuery;
  }), [normalizedQuery, selectedProvince]);
  const entriesByProvince = useMemo(() => provinceRoutes.map((province) => ({
    ...province,
    places: filteredEntries
      .filter((entry) => entry.provinceCode === province.code)
      .sort((a, b) => a.name.localeCompare(b.name, 'en')),
  })).filter((province) => province.places.length > 0), [filteredEntries]);
  const clearFilters = () => {
    setQuery('');
    setSelectedProvince('all');
  };
  const renderPlace = (entry: DirectoryLocation) => (
    <li id={`place-${entry.geonameId}`} key={entry.geonameId} className="flex min-h-14 flex-col justify-between gap-2 border-b border-slate-100 py-3 sm:flex-row sm:items-center">
      <div>
        <span className="block text-sm font-semibold text-slate-900">{entry.name}</span>
        {entry.aliases.length > 0 && (
          <span className="mt-1 block text-xs leading-5 text-slate-500">Also listed as {entry.aliases.join(', ')}</span>
        )}
      </div>
      {entry.landlinePath && (
        <Link
          to={entry.landlinePath}
          className="shrink-0 text-sm font-bold text-blue-700 underline underline-offset-4 hover:text-blue-900"
          aria-label={`Open landline number guide for ${entry.name}`}
        >
          Landline guide <span aria-hidden="true">→</span>
        </Link>
      )}
    </li>
  );

  return (
  <main className="bg-white text-slate-900">
    <section className="relative isolate overflow-hidden bg-gradient-to-br from-slate-950 via-blue-950 to-blue-800 text-white">
      <div aria-hidden="true" className="absolute -right-24 -top-32 -z-10 h-96 w-96 rounded-full border border-white/10 shadow-[0_0_0_40px_rgba(255,255,255,0.03),0_0_0_90px_rgba(255,255,255,0.02)]" />
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8 lg:py-24">
        <p className="text-sm font-bold uppercase tracking-[0.18em] text-lime-300">IPT One · Virtual Landline Numbers</p>
        <h1 className="mt-4 max-w-4xl text-4xl font-black tracking-tight sm:text-5xl lg:text-6xl">
          Business Landline Numbers by City, Town & Province
        </h1>
        <p className="mt-6 max-w-3xl text-lg leading-8 text-blue-100">
          Browse listed cities and towns across all nine South African provinces, then open a dedicated landline guide for the ten cities with published area-code information.
        </p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <Link
            to="/services/landline-numbers#order-section"
            className="inline-flex min-h-12 items-center justify-center rounded-xl bg-lime-400 px-6 py-3 text-sm font-extrabold text-slate-950 transition hover:bg-lime-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            View landline options
          </Link>
          <a
            href="#all-places-heading"
            className="inline-flex min-h-12 items-center justify-center rounded-xl border border-white/35 px-6 py-3 text-sm font-bold text-white transition hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            Search all cities and towns
          </a>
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

    <section aria-labelledby="all-places-heading" className="bg-white py-14 sm:py-18">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl">
          <p className="text-sm font-bold uppercase tracking-[0.15em] text-blue-700">All provinces</p>
          <h2 id="all-places-heading" className="mt-2 text-3xl font-black tracking-tight text-slate-950 sm:text-4xl">
            Search South African cities and towns
          </h2>
          <p className="mt-4 text-base leading-7 text-slate-600">
            Search the full populated-place directory or narrow it to a province. Alternate place names are searchable too. A dedicated landline link appears where a city guide is available.
          </p>
        </div>

        <div className="mt-7 grid gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-[minmax(0,1fr)_280px_auto] sm:items-end sm:p-5">
          <div>
            <label htmlFor="landline-place-search" className="block text-sm font-semibold text-slate-700">Search a city, town, or alternate name</label>
            <input
              id="landline-place-search"
              type="search"
              autoComplete="off"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Try Johannesburg or Port Elizabeth"
              className="mt-2 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-4 focus:ring-blue-100"
            />
          </div>
          <div>
            <label htmlFor="landline-province-filter" className="block text-sm font-semibold text-slate-700">Province</label>
            <select
              id="landline-province-filter"
              value={selectedProvince}
              onChange={(event) => setSelectedProvince(event.target.value)}
              className="mt-2 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-4 focus:ring-blue-100"
            >
              <option value="all">All nine provinces</option>
              {provinces.map((province) => <option key={province.code} value={province.code}>{province.name}</option>)}
            </select>
          </div>
          {(query || selectedProvince !== 'all') && (
            <button type="button" onClick={clearFilters} className="min-h-12 rounded-xl px-3 text-sm font-bold text-blue-800 underline underline-offset-4">
              Clear filters
            </button>
          )}
        </div>

        <p className="mt-4 text-sm font-semibold text-slate-600" aria-live="polite">
          {filteredEntries.length.toLocaleString()} {filteredEntries.length === 1 ? 'place' : 'places'}
          {normalizedQuery || selectedProvince !== 'all' ? ' found' : ' listed'}
        </p>

        {entriesByProvince.length > 0 ? (
          <div className="mt-3 divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white px-5 sm:px-7">
            {entriesByProvince.map((province) => (
              <section key={province.code} aria-labelledby={`landline-province-${province.code}`} className="py-6">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 id={`landline-province-${province.code}`} className="text-lg font-extrabold text-blue-900">
                    <Link to={province.path} className="underline-offset-4 hover:underline">{province.name}</Link>
                  </h3>
                  <span className="text-xs font-semibold text-slate-500">
                    {province.places.length.toLocaleString()} {province.places.length === 1 ? 'place' : 'places'}
                    {' · '}<Link to={province.path} className="text-blue-700 underline underline-offset-2">Province page</Link>
                  </span>
                </div>
                <ul className="mt-3 grid gap-x-8 sm:grid-cols-2">{province.places.map(renderPlace)}</ul>
              </section>
            ))}
          </div>
        ) : (
          <div className="mt-3 rounded-2xl border border-slate-200 bg-slate-50 p-8 text-center" role="status">
            <h3 className="text-lg font-bold text-slate-900">No matching places</h3>
            <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-slate-600">Try another spelling or province, or clear the filters to browse all listed places.</p>
            <button type="button" onClick={clearFilters} className="mt-4 font-bold text-blue-800 underline underline-offset-4">Show all places</button>
          </div>
        )}

        <aside className="mt-6 rounded-xl bg-blue-50 p-5 text-sm leading-6 text-slate-700">
          <strong className="text-slate-950">Number availability:</strong> Only ten cities currently have dedicated landline pages. A town appearing in this directory does not guarantee a number is available there; contact IPT One to confirm availability or porting eligibility.
        </aside>
        <div className="mt-5 text-xs leading-5 text-slate-500">
          <p>Place-name source: <a className="font-semibold text-blue-800 underline" href={locationSource.url} target="_blank" rel="noreferrer">{locationSource.name}</a>; retrieved {locationSource.retrievedAt}. Attribution: <a className="font-semibold text-blue-800 underline" href={locationSource.attributionUrl} target="_blank" rel="noreferrer">GeoNames</a> ({locationSource.dataLicense}).</p>
          <p className="mt-1">{locationSource.limitations}</p>
        </div>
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
          <h3 className="text-xl font-extrabold text-slate-950">Need to confirm a number for your place?</h3>
          <p className="mt-3 text-sm leading-6 text-slate-700">
            A place appearing in the directory is not a guarantee of geographic number inventory. Contact IPT One to confirm the specific number and porting requirements.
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
};

export default LandlineLocationsPage;
