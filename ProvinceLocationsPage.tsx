import React, { useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { locationEntries, locationSource } from './locationDirectoryData';
import type { DirectoryLocation } from './locationDirectoryData';
import { provinceRoutes } from './provinceRouteInfo';

const normalize = (value: string) =>
  value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().trim();

const ProvinceLocationsPage: React.FC = () => {
  const { pathname } = useLocation();
  const province = provinceRoutes.find((entry) => entry.path === pathname);
  const [query, setQuery] = useState('');
  const normalizedQuery = normalize(query);

  const provincePlaces = useMemo(() => {
    if (!province) return [];
    return locationEntries
      .filter((entry) => entry.provinceCode === province.code)
      .sort((a, b) => a.name.localeCompare(b.name, 'en'));
  }, [province]);

  const filteredPlaces = useMemo(() => {
    if (!normalizedQuery) return provincePlaces;
    return provincePlaces.filter((entry) =>
      [entry.name, ...entry.aliases].some((name) => normalize(name).includes(normalizedQuery)),
    );
  }, [normalizedQuery, provincePlaces]);

  if (!province) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-slate-900">
        <h1 className="text-3xl font-extrabold">Province page unavailable</h1>
        <p className="mt-3 text-slate-600">Choose a province from the South Africa locations directory.</p>
        <Link className="mt-5 inline-flex font-bold text-blue-800 underline" to="/locations">Browse all locations</Link>
      </div>
    );
  }

  const renderPlace = (entry: DirectoryLocation) => (
    <li key={entry.geonameId} id={`place-${entry.geonameId}`} className="flex min-h-16 flex-col justify-between gap-2 border-b border-slate-100 py-3 sm:flex-row sm:items-center">
      <div>
        {entry.landlinePath ? (
          <Link to={entry.landlinePath} className="font-bold text-blue-800 underline decoration-blue-300 underline-offset-4 hover:text-blue-950">
            {entry.name}
          </Link>
        ) : (
          <span className="font-semibold text-slate-900">{entry.name}</span>
        )}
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
    <div className="bg-white text-slate-900">
      <header className="relative isolate overflow-hidden bg-gradient-to-br from-slate-950 via-blue-950 to-blue-800 text-white">
        <div aria-hidden="true" className="absolute -right-24 -top-32 -z-10 h-96 w-96 rounded-full border border-white/10 shadow-[0_0_0_40px_rgba(255,255,255,0.03),0_0_0_90px_rgba(255,255,255,0.02)]" />
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-18 lg:px-8 lg:py-20">
          <nav aria-label="Breadcrumb" className="mb-7 text-sm text-blue-100">
            <Link to="/locations" className="underline decoration-white/50 underline-offset-4 hover:text-white">South Africa locations</Link>
            <span className="mx-2" aria-hidden="true">/</span>
            <span aria-current="page">{province.name}</span>
          </nav>
          <p className="text-sm font-bold uppercase tracking-[0.18em] text-lime-300">Province place directory</p>
          <h1 className="mt-4 max-w-4xl text-4xl font-black tracking-tight sm:text-5xl lg:text-6xl">
            Cities and towns in {province.name}
          </h1>
          <p className="mt-6 max-w-3xl text-lg leading-8 text-blue-100">
            Browse {provincePlaces.length.toLocaleString()} listed populated places in {province.name}, South Africa.
            Open a dedicated landline guide where IPT One has published city-specific area-code information.
          </p>
          <Link
            to="/services/landline-numbers"
            className="mt-8 inline-flex min-h-12 items-center justify-center rounded-xl bg-lime-400 px-6 py-3 text-sm font-extrabold text-slate-950 transition hover:bg-lime-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            View landline ordering options <span className="ml-2" aria-hidden="true">→</span>
          </Link>
        </div>
      </header>

      <section aria-labelledby="province-city-guides" className="bg-slate-50 py-12 sm:py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <p className="text-sm font-bold uppercase tracking-[0.15em] text-blue-700">Published city pages</p>
          <h2 id="province-city-guides" className="mt-2 text-2xl font-black tracking-tight text-slate-950 sm:text-3xl">
            Landline guides in {province.name}
          </h2>
          {province.cityGuides.length > 0 ? (
            <>
              <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-600">
                These city guides include area-code context. Number availability and porting eligibility still require confirmation.
              </p>
              <ul className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {province.cityGuides.map((city) => (
                  <li key={city.slug}>
                    <Link
                      to={city.path}
                      className="group flex min-h-36 flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                      aria-label={`Landline number guide for ${city.name}, area code ${city.areaCode}`}
                    >
                      <span className="text-lg font-extrabold text-slate-950 group-hover:text-blue-800">{city.name}</span>
                      <span className="mt-2 text-sm text-slate-600">Geographic area code {city.areaCode}</span>
                      <span className="mt-auto pt-5 text-sm font-bold text-blue-700">View city guide <span aria-hidden="true">→</span></span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <div className="mt-5 rounded-xl border border-slate-200 bg-white p-5 text-sm leading-6 text-slate-700">
              No dedicated city landline guide is currently published for {province.name}. You can still review national number setup and ordering options.
              <Link to="/services/landline-numbers" className="ml-1 font-bold text-blue-800 underline underline-offset-4">View landline options</Link>
            </div>
          )}
        </div>
      </section>

      <section aria-labelledby="province-places-heading" className="bg-white py-12 sm:py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-sm font-bold uppercase tracking-[0.15em] text-blue-700">Place directory</p>
              <h2 id="province-places-heading" className="mt-2 text-2xl font-black tracking-tight text-slate-950 sm:text-3xl">
                Cities, towns and populated places
              </h2>
              <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-600">
                Search listed places and alternate names in {province.name}. Only places with a published city guide link to a landline page.
              </p>
            </div>
            <p className="text-sm font-semibold text-slate-600" aria-live="polite">
              {filteredPlaces.length.toLocaleString()} {filteredPlaces.length === 1 ? 'place' : 'places'}
              {normalizedQuery ? ' found' : ' listed'}
            </p>
          </div>

          <div className="mt-6 max-w-xl">
            <label htmlFor="province-place-search" className="block text-sm font-semibold text-slate-700">
              Search a city, town, or alternate name
            </label>
            <input
              id="province-place-search"
              type="search"
              autoComplete="off"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={`Search ${province.name} places`}
              className="mt-2 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-4 focus:ring-blue-100"
            />
          </div>

          {filteredPlaces.length > 0 ? (
            <ul className="mt-6 grid gap-x-8 rounded-2xl border border-slate-200 bg-white px-5 sm:grid-cols-2 sm:px-7">
              {filteredPlaces.map(renderPlace)}
            </ul>
          ) : (
            <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-8 text-center" role="status">
              <h3 className="text-lg font-bold text-slate-900">No matching places</h3>
              <p className="mt-2 text-sm leading-6 text-slate-600">Try another spelling or alternate name.</p>
            </div>
          )}

          <aside className="mt-6 rounded-xl bg-blue-50 p-5 text-sm leading-6 text-slate-700">
            <strong className="text-slate-950">Availability note:</strong> A listed place does not confirm IPT One service, a number inventory, or porting eligibility. Contact IPT One to confirm requirements for a specific address.
          </aside>
          <div className="mt-4 text-xs leading-5 text-slate-500">
            <p>Place-name source: <a className="font-semibold text-blue-800 underline" href={locationSource.url} target="_blank" rel="noreferrer">{locationSource.name}</a>; retrieved {locationSource.retrievedAt}. Attribution: <a className="font-semibold text-blue-800 underline" href={locationSource.attributionUrl} target="_blank" rel="noreferrer">GeoNames</a> ({locationSource.dataLicense}).</p>
            <p className="mt-1">{locationSource.limitations}</p>
          </div>
        </div>
      </section>

      <nav aria-label="Other province location pages" className="border-t border-slate-200 bg-slate-50 py-10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <h2 className="text-lg font-bold text-slate-950">Browse another province</h2>
          <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-3">
            {provinceRoutes.map((entry) => (
              <li key={entry.code}>
                <Link
                  to={entry.path}
                  aria-current={entry.path === province.path ? 'page' : undefined}
                  className="font-semibold text-blue-800 underline-offset-4 hover:underline"
                >
                  {entry.name}
                </Link>
              </li>
            ))}
            <li><Link to="/locations" className="font-semibold text-blue-800 underline-offset-4 hover:underline">All South African locations</Link></li>
          </ul>
        </div>
      </nav>
    </div>
  );
};

export default ProvinceLocationsPage;
