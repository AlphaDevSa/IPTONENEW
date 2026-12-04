import './_group.css';

const cities = [
  ['Pretoria', '012', '/services/landline-numbers/pretoria'],
  ['Johannesburg', '011 / 010', '/services/landline-numbers/johannesburg'],
  ['Cape Town', '021', '/services/landline-numbers/cape-town'],
  ['Durban', '031', '/services/landline-numbers/durban'],
  ['Gqeberha', '041', '/services/landline-numbers/gqeberha'],
  ['Polokwane', '015', '/services/landline-numbers/polokwane'],
  ['Bloemfontein', '051', '/services/landline-numbers/bloemfontein'],
  ['Nelspruit', '013', '/services/landline-numbers/nelspruit'],
  ['East London', '043', '/services/landline-numbers/east-london'],
  ['George', '044', '/services/landline-numbers/george'],
];

function ArrowIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="refined-arrow">
      <path d="M3.75 10h12.5m-5-5 5 5-5 5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Refined() {
  return (
    <div className="refined-page">
      <style>{`
        .refined-page {
          --ink: #102541;
          --navy: #092447;
          --navy-deep: #071b35;
          --blue: #1476b8;
          --blue-soft: #eaf4fa;
          --lime: #87ce24;
          --paper: #f4f7f8;
          --muted: #607286;
          color: var(--ink);
          background: var(--paper);
          font-family: "DM Sans", "Avenir Next", sans-serif;
          line-height: 1.55;
          min-height: 100vh;
          overflow: hidden;
        }
        .refined-page * { box-sizing: border-box; }
        .refined-page a { color: inherit; text-decoration: none; }
        .refined-page button, .refined-page input { font: inherit; }
        .refined-header {
          height: 82px; padding: 0 clamp(22px, 5.3vw, 82px); display: flex;
          align-items: center; justify-content: space-between; background: #fff;
          border-bottom: 1px solid #e7edf1; position: relative; z-index: 2;
        }
        .refined-logo { display: block; width: 185px; height: auto; }
        .refined-nav { display: flex; align-items: center; gap: 34px; color: #35485d; font-size: 13px; font-weight: 650; }
        .refined-nav a:not(.refined-nav-cta) { transition: color .2s ease; }
        .refined-nav a:not(.refined-nav-cta):hover { color: var(--blue); }
        .refined-nav-cta {
          display: inline-flex; align-items: center; gap: 12px; background: var(--lime);
          color: #122b12 !important; padding: 12px 18px; border-radius: 4px;
          box-shadow: 0 5px 14px #86c82a2b; transition: transform .2s ease, background .2s ease;
        }
        .refined-nav-cta:hover { transform: translateY(-2px); background: #98dc35; }
        .refined-hero {
          background: var(--navy); color: white; position: relative; isolation: isolate;
          min-height: 386px; padding: 60px clamp(24px, 8.1vw, 122px) 76px;
        }
        .refined-hero:before {
          content: ""; position: absolute; z-index: -1; inset: 0 0 0 auto; width: 48%;
          opacity: .23; background-image: url("data:image/svg+xml,%3Csvg width='560' height='420' viewBox='0 0 560 420' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' stroke='%237fadd1' stroke-width='1'%3E%3Cpath d='M264 12c-46 44-64 80-28 115s64 43 50 88-58 60-38 99 70 48 91 94'/%3E%3Cpath d='M294-4c-47 48-71 89-36 126s70 47 55 95-58 63-38 101 76 53 95 100'/%3E%3Cpath d='M326-17c-44 53-76 98-39 138s75 50 60 101-59 65-37 104 74 55 94 105'/%3E%3Cpath d='M357-24c-43 60-78 105-42 151s80 53 65 106-57 70-35 110 73 56 93 105'/%3E%3Cpath d='M389-22c-43 59-79 113-45 161s80 55 66 111-54 70-34 112 72 58 92 106'/%3E%3Cpath d='M420-19c-44 66-81 118-47 171s83 60 68 116-51 72-31 115 68 60 89 106'/%3E%3C/g%3E%3C/svg%3E");
          background-size: cover; background-position: center;
          mask-image: linear-gradient(90deg, transparent, black 30%);
        }
        .refined-hero:after {
          content: ""; position: absolute; width: 280px; height: 280px; border: 1px solid #8ba9c32e;
          border-radius: 50%; right: 14%; top: 39px; z-index: -1;
          box-shadow: 0 0 0 32px #8ba9c311, 0 0 0 66px #8ba9c30c;
        }
        .refined-hero-inner { max-width: 1190px; margin: auto; position: relative; }
        .refined-eyebrow {
          display: flex; align-items: center; gap: 11px; color: #b9d4e8;
          text-transform: uppercase; letter-spacing: .16em; font-size: 10px; font-weight: 750;
          margin: 0 0 19px;
        }
        .refined-eyebrow:before { content: ""; width: 24px; height: 2px; background: var(--lime); }
        .refined-hero h1 {
          max-width: 730px; margin: 0; font-family: "Outfit", "DM Sans", sans-serif;
          font-size: clamp(39px, 5.3vw, 66px); letter-spacing: -.047em; line-height: 1.03;
          font-weight: 620;
        }
        .refined-hero h1 span { color: #a9d7f1; }
        .refined-hero-copy { max-width: 540px; margin: 19px 0 0; color: #c6d5e3; font-size: 15px; line-height: 1.75; }
        .refined-hero-note {
          margin-top: 28px; display: flex; align-items: center; gap: 13px; color: #e8f1f8; font-size: 12px;
        }
        .refined-pin {
          display: grid; place-items: center; width: 33px; height: 33px; border: 1px solid #6384a3;
          border-radius: 50%; color: var(--lime); font-size: 13px; font-weight: 700;
        }
        .refined-hero-note strong { font-weight: 650; }
        .refined-hero-note span { color: #9db5ca; }
        .refined-content {
          max-width: 1190px; margin: -44px auto 0; padding: 0 24px 65px; position: relative;
          display: grid; grid-template-columns: minmax(0, 1.22fr) minmax(340px, .78fr); gap: 26px;
          align-items: start;
        }
        .refined-info { padding-top: 75px; }
        .refined-kicker { color: var(--blue); font-size: 10px; font-weight: 800; letter-spacing: .15em; text-transform: uppercase; }
        .refined-info h2 {
          margin: 9px 0 13px; font-family: "Outfit", "DM Sans", sans-serif; font-size: 28px;
          line-height: 1.2; letter-spacing: -.035em; color: var(--ink); font-weight: 600;
        }
        .refined-info > p { color: #52667a; font-size: 14px; max-width: 600px; margin: 0; line-height: 1.8; }
        .refined-callout {
          margin-top: 25px; display: flex; gap: 15px; align-items: flex-start; max-width: 610px;
          padding: 17px 18px; background: var(--blue-soft); border-left: 3px solid var(--blue); border-radius: 0 5px 5px 0;
        }
        .refined-callout-mark { color: var(--blue); font-size: 17px; line-height: 1; font-weight: 800; margin-top: 3px; }
        .refined-callout p { margin: 0; color: #35536c; font-size: 12px; line-height: 1.7; }
        .refined-callout strong { color: var(--ink); }
        .refined-form-card {
          background: #fff; border: 1px solid #e4ebef; border-radius: 8px; padding: 28px 29px 25px;
          box-shadow: 0 15px 42px #0a2d4a12;
        }
        .refined-form-head { display: flex; justify-content: space-between; gap: 15px; align-items: flex-start; margin-bottom: 18px; }
        .refined-form-head h2 { margin: 0; color: var(--ink); font-family: "Outfit", sans-serif; font-size: 23px; line-height: 1.2; letter-spacing: -.03em; font-weight: 600; }
        .refined-form-head p { margin: 7px 0 0; color: #718195; font-size: 12px; }
        .refined-form-code { flex: none; background: #f1f7fa; color: var(--blue); padding: 7px 9px; font-family: "Space Mono", monospace; font-size: 11px; font-weight: 700; letter-spacing: .03em; border-radius: 3px; }
        .refined-fields { display: grid; grid-template-columns: 1fr 1fr; gap: 13px 12px; }
        .refined-field { min-width: 0; }
        .refined-field-wide { grid-column: 1 / -1; }
        .refined-field label { display: block; margin-bottom: 5px; color: #31465b; font-size: 11px; font-weight: 700; }
        .refined-field input {
          width: 100%; min-height: 43px; border: 1px solid #dbe3e9; border-radius: 4px;
          padding: 10px 12px; color: var(--ink); background: #fbfcfd; font-size: 12px;
          outline: none; transition: border-color .18s ease, box-shadow .18s ease, background .18s ease;
        }
        .refined-field input::placeholder { color: #a0adba; }
        .refined-field input:focus { border-color: #3389c2; background: #fff; box-shadow: 0 0 0 3px #3389c21c; }
        .refined-hint { margin: 5px 0 0; color: #748497; font-size: 10px; }
        .refined-submit {
          width: 100%; margin-top: 17px; min-height: 47px; display: flex; align-items: center; justify-content: center;
          gap: 12px; border: 0; border-radius: 4px; background: var(--lime); color: #162b13;
          font-weight: 750; font-size: 12px; cursor: pointer; transition: transform .18s ease, background .18s ease, box-shadow .18s ease;
        }
        .refined-submit:hover { transform: translateY(-2px); background: #96dc33; box-shadow: 0 8px 20px #75b51e2c; }
        .refined-privacy { margin: 12px 0 0; text-align: center; color: #8997a5; font-size: 10px; }
        .refined-arrow { width: 17px; height: 17px; }
        .refined-local-band {
          background: #fff; border-top: 1px solid #e7edf1; border-bottom: 1px solid #e7edf1;
          padding: 25px 24px; display: flex; align-items: center; justify-content: center; gap: 22px;
        }
        .refined-local-band strong { color: var(--ink); font-size: 12px; }
        .refined-local-band span { color: #79899a; font-size: 11px; }
        .refined-local-band i { height: 26px; width: 1px; background: #d8e1e7; }
        .refined-footer { background: #f4f7f8; padding: 36px 24px 28px; }
        .refined-footer-inner { max-width: 1190px; margin: auto; }
        .refined-footer-top { display: flex; justify-content: space-between; align-items: end; margin-bottom: 17px; }
        .refined-footer h2 { margin: 0; color: var(--ink); font-family: "Outfit", sans-serif; font-size: 19px; font-weight: 600; letter-spacing: -.02em; }
        .refined-footer-top p { margin: 0; color: #77899a; font-size: 11px; }
        .refined-city-grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; }
        .refined-city-link {
          min-height: 48px; padding: 8px 11px; border: 1px solid #e1e8ec; border-radius: 4px;
          display: flex; justify-content: space-between; align-items: center; gap: 5px;
          color: #344a60 !important; font-size: 11px; background: #fff;
          transition: transform .18s ease, border-color .18s ease, box-shadow .18s ease;
        }
        .refined-city-link:hover { transform: translateY(-2px); border-color: #9bcbe6; box-shadow: 0 5px 13px #12344a0c; }
        .refined-city-link span:last-child { color: #74899b; font-family: "Space Mono", monospace; font-size: 9px; white-space: nowrap; }
        .refined-city-current { border-color: #98cbe4; background: #eff8fc; }
        .refined-directory { display: inline-flex; margin-top: 17px; gap: 9px; align-items: center; color: var(--blue) !important; font-size: 11px; font-weight: 750; }
        .refined-directory:hover { text-decoration: underline !important; text-underline-offset: 3px; }
        .refined-footnote { border-top: 1px solid #e1e8ec; margin-top: 25px; padding-top: 14px; display: flex; justify-content: space-between; color: #8493a1; font-size: 10px; }
        @media (max-width: 800px) {
          .refined-header { height: 72px; }
          .refined-logo { width: 156px; }
          .refined-nav { gap: 18px; }
          .refined-nav a:not(.refined-nav-cta) { display: none; }
          .refined-hero { min-height: 350px; padding-top: 52px; }
          .refined-hero:before { width: 65%; }
          .refined-content { grid-template-columns: 1fr; margin-top: -30px; max-width: 620px; gap: 12px; }
          .refined-info { padding-top: 42px; }
          .refined-form-card { grid-row: 1; }
          .refined-local-band { gap: 11px; flex-wrap: wrap; }
          .refined-local-band i { display: none; }
          .refined-city-grid { grid-template-columns: repeat(2, 1fr); }
        }
        @media (max-width: 480px) {
          .refined-header { padding-inline: 18px; }
          .refined-logo { width: 142px; }
          .refined-nav-cta { padding: 10px 12px; font-size: 11px; }
          .refined-hero { padding: 43px 20px 62px; min-height: 355px; }
          .refined-hero h1 { font-size: 42px; }
          .refined-hero-copy { font-size: 13px; }
          .refined-hero:after { right: -105px; top: 57px; }
          .refined-content { padding-inline: 16px; }
          .refined-form-card { padding: 23px 19px; }
          .refined-info h2 { font-size: 25px; }
          .refined-footer { padding-inline: 17px; }
          .refined-footer-top { display: block; }
          .refined-footer-top p { margin-top: 4px; }
          .refined-footnote { display: block; line-height: 1.8; }
        }
        @media (prefers-reduced-motion: reduce) {
          .refined-page *, .refined-page *:before, .refined-page *:after { transition-duration: .01ms !important; }
        }
      `}</style>

      <header className="refined-header">
        <a href="/" aria-label="IPT One Telecoms home">
          <img className="refined-logo" src="/__mockup/images/Logo2.png" alt="IPT One Telecoms" />
        </a>
        <nav className="refined-nav" aria-label="Main navigation">
          <a href="/services">Services</a>
          <a href="/locations">Locations</a>
          <a href="/about">About IPT One</a>
          <a className="refined-nav-cta" href="#enquiry">Talk to our team <ArrowIcon /></a>
        </nav>
      </header>

      <main>
        <section className="refined-hero" aria-labelledby="refined-title">
          <div className="refined-hero-inner">
            <p className="refined-eyebrow">Geographic business numbers · Limpopo</p>
            <h1 id="refined-title">A local voice for <span>Polokwane.</span></h1>
            <p className="refined-hero-copy">
              Give your business a credible local phone presence with a Polokwane geographic number.
              Straightforward voice services, backed by a team that understands your business.
            </p>
            <div className="refined-hero-note">
              <span className="refined-pin" aria-hidden="true">015</span>
              <div><strong>Polokwane area code</strong><br /><span>Local identity. Business-ready voice.</span></div>
            </div>
          </div>
        </section>

        <section className="refined-content" aria-label="Polokwane number information and enquiry">
          <article className="refined-info">
            <span className="refined-kicker">The 015 number range</span>
            <h2>Make it easy for local customers to reach you.</h2>
            <p>
              The 015 area code serves northern and eastern Limpopo, including Polokwane. A geographic
              number helps customers recognise your local connection while giving your business a
              dependable point of contact.
            </p>
            <div className="refined-callout">
              <span className="refined-callout-mark" aria-hidden="true">i</span>
              <p><strong>Availability and porting.</strong> Contact IPT One to confirm current number availability and porting eligibility for your requirements.</p>
            </div>
          </article>

          <aside id="enquiry" className="refined-form-card" aria-labelledby="refined-form-title">
            <div className="refined-form-head">
              <div>
                <h2 id="refined-form-title">Ask about 015 numbers</h2>
                <p>Tell us a little about your business.</p>
              </div>
              <span className="refined-form-code">015</span>
            </div>
            <form method="post" action="/api/form-submissions/forward">
              <input type="hidden" name="_subject" value="Landline Number Inquiry - Polokwane" />
              <input type="hidden" name="source_city" value="polokwane" />
              <div className="refined-fields">
                <div className="refined-field">
                  <label htmlFor="refined-name">Your name <span aria-hidden="true">*</span></label>
                  <input id="refined-name" name="name" type="text" autoComplete="name" placeholder="e.g. Thandi Mokoena" required />
                </div>
                <div className="refined-field">
                  <label htmlFor="refined-email">Work email <span aria-hidden="true">*</span></label>
                  <input id="refined-email" name="email" type="email" autoComplete="email" placeholder="you@business.co.za" required />
                </div>
                <div className="refined-field">
                  <label htmlFor="refined-phone">Phone number <span aria-hidden="true">*</span></label>
                  <input id="refined-phone" name="phone" type="tel" autoComplete="tel-national" inputMode="tel" pattern="[\s\(\)\.\-]*[0-9](?:[\s\(\)\.\-]*[0-9]){9}[\s\(\)\.\-]*" maxLength={24} placeholder="012 345 6789" aria-describedby="refined-phone-hint" required />
                  <p className="refined-hint" id="refined-phone-hint">Enter exactly 10 local digits; spaces, brackets, hyphens or dots are accepted.</p>
                </div>
                <div className="refined-field">
                  <label htmlFor="refined-company">Business name</label>
                  <input id="refined-company" name="company" type="text" autoComplete="organization" placeholder="Your company" />
                </div>
              </div>
              <button className="refined-submit" type="submit">Send enquiry <ArrowIcon /></button>
              <p className="refined-privacy">Our team will be in touch about your enquiry.</p>
            </form>
          </aside>
        </section>

        <div className="refined-local-band" aria-label="IPT One service qualities">
          <strong>Business voice, made practical.</strong>
          <i aria-hidden="true" />
          <span>Dependable voice services</span>
          <i aria-hidden="true" />
          <span>A credible local presence</span>
          <i aria-hidden="true" />
          <span>Guidance from IPT One</span>
        </div>
      </main>

      <footer className="refined-footer">
        <div className="refined-footer-inner">
          <div className="refined-footer-top">
            <h2>Choose your city</h2>
            <p>Explore geographic business numbers across South Africa.</p>
          </div>
          <nav className="refined-city-grid" aria-label="City geographic number pages">
            {cities.map(([city, code, href]) => (
              <a key={city} className={`refined-city-link${city === 'Polokwane' ? ' refined-city-current' : ''}`} href={href} aria-current={city === 'Polokwane' ? 'page' : undefined}>
                <span>{city}</span><span>({code})</span>
              </a>
            ))}
          </nav>
          <a className="refined-directory" href="/locations">Browse all South African locations <ArrowIcon /></a>
          <div className="refined-footnote">
            <span>IPT One Telecoms · Business voice services</span>
            <span>Polokwane, Limpopo · 015</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
