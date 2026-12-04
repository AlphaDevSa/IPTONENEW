import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { locationEntries, locationSource, provinces } from './locationDirectoryData';
import type { DirectoryLocation } from './locationDirectoryData';
import { provinceRoutes } from './provinceRouteInfo';

const normalize = (value: string) =>
  value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().trim();

const LocationsPage: React.FC = () => {
  const [query, setQuery] = useState('');
  const [selectedProvince, setSelectedProvince] = useState<string>('all');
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
    <li id={`place-${entry.geonameId}`} key={entry.geonameId} className="location-place">
      <div>
        <span className="place-name">{entry.name}</span>
        {entry.aliases.length > 0 && (
          <span className="place-aliases">
            Alternate names: {entry.aliases.join(', ')}
          </span>
        )}
      </div>
      {entry.landlinePath && (
        <a
          href={entry.landlinePath}
          className="landline-link"
          aria-label={`Explore landline numbers for ${entry.name}`}
        >
          Landline numbers <span aria-hidden="true">→</span>
        </a>
      )}
    </li>
  );

  return (
      <div className="locations-page">
      <style>{`
        .locations-page {
          --ipt-blue: #00539B;
          --ipt-lime: #B9D70B;
          --ink: #16344d;
          --muted: #617789;
          --line: #dce6ed;
          min-height: 100vh;
          background: #f3f7f9;
          color: var(--ink);
          font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        }
        .locations-page * { box-sizing: border-box; }
        .locations-wrap { max-width: 1180px; margin: 0 auto; padding: 34px 28px 76px; }
        .directory-label { color:var(--ipt-blue); font-size:12px; text-transform:uppercase; letter-spacing:.16em; font-weight:750; }
        .hero { position:relative; overflow:hidden; margin:26px 0 30px; padding:52px 54px 47px; border-radius:5px; background:var(--ipt-blue); color:#fff; }
        .hero:after { content:""; position:absolute; width:300px; height:300px; right:7%; top:-180px; border:1px solid rgba(255,255,255,.18); border-radius:50%; box-shadow:0 0 0 34px rgba(255,255,255,.035),0 0 0 70px rgba(255,255,255,.025); pointer-events:none; }
        .hero-kicker { margin:0 0 16px; color:#d4ed59; font-size:12px; font-weight:750; letter-spacing:.14em; text-transform:uppercase; }
        .hero h1 { max-width:740px; margin:0; font-size:clamp(36px,5.2vw,62px); line-height:1.03; letter-spacing:-.045em; font-weight:760; }
        .hero p { max-width:650px; margin:19px 0 0; color:rgba(255,255,255,.85); font-size:17px; line-height:1.65; }
        .service-note { display:flex; align-items:flex-start; gap:13px; margin-top:27px; max-width:710px; padding:15px 17px; color:#fff; background:rgba(0,35,71,.34); border-left:4px solid var(--ipt-lime); font-size:14px; line-height:1.55; }
        .service-note strong { color:#d8f05a; white-space:nowrap; }
        .directory-panel { background:#fff; border:1px solid var(--line); box-shadow:0 14px 40px rgba(19,54,79,.055); }
        .panel-top { padding:27px 30px 24px; border-bottom:1px solid var(--line); }
        .panel-heading { display:flex; align-items:flex-end; justify-content:space-between; gap:20px; margin-bottom:20px; }
        .panel-heading h2 { margin:0; font-size:23px; letter-spacing:-.025em; }
        .result-count { color:var(--muted); font-size:13px; font-variant-numeric:tabular-nums; white-space:nowrap; }
        .filters { display:grid; grid-template-columns:minmax(0,1fr) 260px auto; gap:12px; align-items:end; }
        .field-label { display:block; margin:0 0 7px; color:#38546b; font-size:12px; font-weight:700; }
        .search-wrap { position:relative; }
        .search-mark { position:absolute; left:14px; top:50%; width:17px; height:17px; transform:translateY(-55%); color:#71899a; pointer-events:none; }
        .search-input, .province-select { width:100%; min-height:48px; border:1px solid #bdcdd8; border-radius:3px; padding:11px 13px; color:var(--ink); background:#fff; font:inherit; font-size:14px; }
        .search-input { padding-left:42px; }
        .search-input:focus, .province-select:focus { outline:3px solid rgba(0,83,155,.2); border-color:var(--ipt-blue); }
        .clear-button { min-height:46px; padding:0 12px; border:0; color:var(--ipt-blue); background:transparent; font:inherit; font-size:13px; font-weight:700; cursor:pointer; }
        .clear-button:hover { text-decoration:underline; }
        .province-results { padding:5px 30px 20px; }
        .province-block { display:grid; grid-template-columns:220px minmax(0,1fr); gap:27px; padding:27px 0 25px; border-bottom:1px solid var(--line); }
        .province-heading { position:relative; padding-left:17px; }
        .province-heading:before { content:""; position:absolute; left:0; top:4px; bottom:3px; width:4px; background:var(--ipt-lime); }
         .province-heading h3 { margin:0 0 7px; color:var(--ipt-blue); font-size:17px; letter-spacing:-.02em; }
         .province-heading h3 a { color:inherit; text-decoration:none; }
         .province-heading h3 a:hover { text-decoration:underline; text-underline-offset:3px; }
        .province-heading span { color:var(--muted); font-size:12px; }
        .place-list { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:0 26px; margin:0; padding:0; list-style:none; }
        .location-place { display:flex; justify-content:space-between; align-items:flex-start; gap:12px; min-height:48px; padding:10px 0; border-bottom:1px solid #edf1f4; scroll-margin-top:8rem; }
        .place-name { display:block; color:#203e56; font-size:14px; font-weight:650; }
        .place-aliases { display:block; margin-top:3px; color:#788b99; font-size:11px; line-height:1.45; }
        .landline-link { flex:none; border:0; padding:3px 0; background:transparent; color:var(--ipt-blue); font:inherit; font-size:11px; font-weight:750; cursor:pointer; }
        .landline-link:hover { text-decoration:underline; }
        .landline-link:focus-visible, .clear-button:focus-visible { outline:3px solid rgba(0,83,155,.25); outline-offset:3px; }
        .empty-state { padding:55px 20px 59px; text-align:center; }
        .empty-mark { display:grid; place-items:center; width:44px; height:44px; margin:0 auto 16px; color:var(--ipt-blue); background:#edf4f8; border-radius:50%; font-size:20px; }
        .empty-state h3 { margin:0 0 8px; font-size:19px; }
        .empty-state p { max-width:440px; margin:0 auto 18px; color:var(--muted); font-size:14px; line-height:1.6; }
        .source-details { margin-top:25px; padding:22px 25px; border:1px solid var(--line); background:#eaf1f5; }
        .source-details h2 { margin:0 0 10px; color:var(--ipt-blue); font-size:14px; }
        .source-details p { margin:5px 0; color:#526c7f; font-size:12px; line-height:1.65; }
        .source-details a { color:var(--ipt-blue); text-underline-offset:2px; }
        .availability-warning { margin-top:12px !important; color:#344f64 !important; font-weight:700; }
        @media (max-width:720px) {
          .locations-wrap { padding:20px 16px 48px; }
          .directory-label { font-size:10px; text-align:right; }
          .hero { margin:19px 0 20px; padding:34px 23px 28px; }
          .hero p { font-size:15px; }
          .service-note { display:block; font-size:13px; }
          .service-note strong { display:block; margin-bottom:3px; }
          .panel-top { padding:22px 18px 18px; }
          .panel-heading { align-items:flex-start; flex-direction:column; gap:5px; }
          .filters { grid-template-columns:1fr; gap:13px; }
          .clear-button { justify-self:start; padding:3px 0; }
          .province-results { padding:0 18px 10px; }
          .province-block { display:block; padding:23px 0 18px; }
          .province-heading { margin-bottom:13px; }
          .place-list { grid-template-columns:1fr; }
        }
        @media (prefers-reduced-motion: no-preference) {
          .hero, .directory-panel { animation: locations-enter .45s ease-out both; }
          @keyframes locations-enter { from { opacity:.72; transform:translateY(8px); } to { opacity:1; transform:translateY(0); } }
        }
      `}</style>

      <div className="locations-wrap">
        <div className="directory-label">South Africa · Place directory</div>

        <section className="hero" aria-labelledby="locations-title">
          <p className="hero-kicker">Find a place. Start a conversation.</p>
          <h1 id="locations-title">Where does your business need to connect?</h1>
          <p>Look up a South African city or town and explore IPT One’s business communications and connectivity services. Search by a place’s listed name or an alternate name.</p>
          <div className="service-note">
            <strong>Availability check required</strong>
            <span>This place directory does not confirm IPT One service availability. Business VoIP, hosted PBX, fibre, LTE/5G and landline number options must be checked for your specific address and requirements.</span>
          </div>
        </section>

        <section className="directory-panel" aria-labelledby="directory-heading">
          <div className="panel-top">
            <div className="panel-heading">
              <h2 id="directory-heading">Browse places by province</h2>
              <span className="result-count" aria-live="polite">
                {filteredEntries.length.toLocaleString()} {filteredEntries.length === 1 ? 'place' : 'places'}
                {normalizedQuery ? ' found' : ' listed'}
              </span>
            </div>
            <div className="filters">
              <div>
                <label className="field-label" htmlFor="location-search">Search place names and alternate names</label>
                <div className="search-wrap">
                  <svg className="search-mark" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <circle cx="10.8" cy="10.8" r="6.8" stroke="currentColor" strokeWidth="1.8" />
                    <path d="m16 16 4.2 4.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                  </svg>
                  <input
                    id="location-search"
                    className="search-input"
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Try Durban or eThekwini"
                    autoComplete="off"
                  />
                </div>
              </div>
              <div>
                <label className="field-label" htmlFor="province-filter">Province</label>
                <select id="province-filter" className="province-select" value={selectedProvince} onChange={(event) => setSelectedProvince(event.target.value)}>
                  <option value="all">All provinces</option>
                  {provinces.map((province) => <option key={province.code} value={province.code}>{province.name}</option>)}
                </select>
              </div>
              {(query || selectedProvince !== 'all') && (
                <button className="clear-button" type="button" onClick={clearFilters}>Clear filters</button>
              )}
            </div>
          </div>

          {entriesByProvince.length > 0 ? (
            <div className="province-results">
              {entriesByProvince.map((province) => (
                <section className="province-block" key={province.code} aria-labelledby={`province-${province.code}`}>
                  <div className="province-heading">
                    <h3 id={`province-${province.code}`}><Link to={province.path}>{province.name}</Link></h3>
                    <span>
                      {province.places.length.toLocaleString()} {province.places.length === 1 ? 'place' : 'places'}
                      {' · '}<Link to={province.path}>Province page →</Link>
                    </span>
                  </div>
                  <ul className="place-list">{province.places.map(renderPlace)}</ul>
                </section>
              ))}
            </div>
          ) : (
            <div className="empty-state" role="status">
              <span className="empty-mark" aria-hidden="true">⌕</span>
              <h3>No matching places</h3>
              <p>We couldn’t find a place matching “{query}”{selectedProvince !== 'all' ? ' in this province' : ''}. Try another spelling or alternate name, or clear the filters to browse the full directory.</p>
              <button className="clear-button" type="button" onClick={clearFilters}>Show all places</button>
            </div>
          )}
        </section>

        <aside className="source-details" aria-labelledby="source-heading">
          <h2 id="source-heading">Place-name source and limitations</h2>
          <p>Source: <a href={locationSource.url} target="_blank" rel="noreferrer">{locationSource.name}</a>. Retrieved {locationSource.retrievedAt}.</p>
          <p>Attribution: <a href={locationSource.attributionUrl} target="_blank" rel="noreferrer">GeoNames</a>. Licence: <a href={locationSource.licenseUrl} target="_blank" rel="noreferrer">{locationSource.dataLicense}</a>.</p>
          <p>Province names: <a href={locationSource.provinceNamesSourceUrl} target="_blank" rel="noreferrer">{locationSource.provinceNamesSource}</a>.</p>
          <p>Included: {locationSource.inclusion}</p>
          <p>{locationSource.limitations}</p>
          <p className="availability-warning">This directory is for place-name discovery only. A listed location does not mean that any IPT One product or service is available there. Contact IPT One to check the specific address.</p>
        </aside>
      </div>
      </div>
  );
};

export default LocationsPage;
