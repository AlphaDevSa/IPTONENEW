import './_group.css';

export function Current() {
  return (
    <div className="bg-white text-gray-900 antialiased">
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <section className="grid lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2">
            <h1 className="text-3xl sm:text-4xl font-extrabold mb-4">Polokwane Geographic Business Numbers (015)</h1>
            <div className="bg-gray-50 border border-gray-200 rounded-xl p-6 mb-8">
              <h2 className="text-xl font-semibold mb-3">015 number range and availability</h2>
              <p className="text-gray-700">ICASA identifies 015 with northern and eastern Limpopo, including Polokwane. Contact IPT One to confirm current number availability and porting eligibility for your requirements.</p>
              <p className="mt-3 text-sm text-gray-600">
                <a href="https://www.icasa.org.za/uploads/files/Amendment-of-the-Numbering-Plan-Regulations-2016.pdf" target="_blank" rel="noopener noreferrer" className="text-brand-blue hover:underline">Source: ICASA Numbering Plan Amendment Regulations (2023)</a>
              </p>
            </div>
          </div>
          <aside className="lg:col-span-1">
            <div className="bg-gray-50 border border-gray-200 rounded-xl p-6">
              <h3 className="text-lg font-bold mb-4">Ask about 015 numbers</h3>
              <form method="post" action="/api/form-submissions/forward" className="space-y-4">
                <input type="hidden" name="_subject" value="Landline Number Inquiry - Polokwane" />
                <input type="hidden" name="source_city" value="polokwane" />
                <div>
                  <label className="block text-sm mb-1" htmlFor="name">Name</label>
                  <input id="name" name="name" type="text" className="w-full border border-gray-300 rounded-md p-2" required />
                </div>
                <div>
                  <label className="block text-sm mb-1" htmlFor="email">Email</label>
                  <input id="email" name="email" type="email" className="w-full border border-gray-300 rounded-md p-2" required />
                </div>
                <div>
                  <label className="block text-sm mb-1" htmlFor="phone">Phone</label>
                  <input id="phone" name="phone" type="tel" className="w-full border border-gray-300 rounded-md p-2" />
                </div>
                <div>
                  <label className="block text-sm mb-1" htmlFor="company">Business</label>
                  <input id="company" name="company" type="text" className="w-full border border-gray-300 rounded-md p-2" />
                </div>
                <button type="submit" className="w-full bg-brand-blue text-white font-semibold py-2 rounded-md">Send enquiry</button>
              </form>
            </div>
          </aside>
        </section>
      </main>
      <footer className="bg-gray-100 border-t border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <h4 className="text-sm font-semibold uppercase tracking-wide text-gray-700 mb-4">Choose Your City</h4>
          <nav className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2 text-sm">
            <a className="text-brand-blue hover:underline" href="/services/landline-numbers/pretoria">Pretoria (012)</a>
            <a className="text-brand-blue hover:underline" href="/services/landline-numbers/johannesburg">Johannesburg (011/010)</a>
            <a className="text-brand-blue hover:underline" href="/services/landline-numbers/cape-town">Cape Town (021)</a>
            <a className="text-brand-blue hover:underline" href="/services/landline-numbers/durban">Durban (031)</a>
            <a className="text-brand-blue hover:underline" href="/services/landline-numbers/gqeberha">Gqeberha (041)</a>
            <a className="text-brand-blue hover:underline" href="/services/landline-numbers/polokwane">Polokwane (015)</a>
            <a className="text-brand-blue hover:underline" href="/services/landline-numbers/bloemfontein">Bloemfontein (051)</a>
            <a className="text-brand-blue hover:underline" href="/services/landline-numbers/nelspruit">Nelspruit (013)</a>
            <a className="text-brand-blue hover:underline" href="/services/landline-numbers/east-london">East London (043)</a>
            <a className="text-brand-blue hover:underline" href="/services/landline-numbers/george">George (044)</a>
          </nav>
          <p className="mt-5 text-sm"><a className="text-brand-blue hover:underline" href="/locations">Browse all South African locations</a></p>
        </div>
      </footer>
    </div>
  );
}
