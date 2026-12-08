import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { before, test } from 'node:test';

const baseUrl = (process.env.SSR_TEST_BASE_URL || 'http://127.0.0.1:5000').replace(/\/+$/, '');
const browserPath = process.env.CHROMIUM_PATH || 'chromium';

const pages = [
  {
    path: '/',
    heading: 'Business VoIP, Hosted PBX & Fibre Solutions in South Africa',
    copy: 'Empower your organization with enterprise-grade Cloud PBX, Hosted PBX, Uncapped Fibre',
    internalLink: '/services/hosted-pbx',
    formCount: 1,
  },
  {
    path: '/locations',
    heading: 'Where does your business need to connect?',
    copy: 'Look up a South African city or town and explore IPT One’s business communications and connectivity services.',
    internalLink: '/services/landline-numbers/gqeberha',
    formCount: 0,
  },
  {
    path: '/coverage-check',
    heading: 'Is your area Fibre Ready?',
    copy: "Don't settle for slow internet. We check availability across OpenServe, Vumatel, Frogfoot, MetroFibre and 20+ other networks instantly to find you the best deal.",
    formCount: 1,
  },
  {
    path: '/services/hosted-pbx',
    heading: 'Enterprise-Grade Hosted PBX',
    copy: 'Eliminate expensive on-premise hardware. Upgrade to a flexible, cloud-based phone system',
    internalLink: '/services/sip-trunks',
    formCount: 1,
  },
  {
    path: '/services/sip-trunks',
    heading: 'Business SIP Trunking.',
    copy: 'Connect your on-premise PBX to the world. Replace expensive ISDN and analogue lines',
    internalLink: '/services',
    formCount: 0,
  },
  {
    path: '/services/voip-solutions',
    heading: 'Enterprise VoIP Solutions.',
    copy: 'Future-proof your communication infrastructure. Switch to a reliable, cloud-based voice platform',
    internalLink: '/services',
    formCount: 1,
  },
  {
    path: '/services/landline-numbers',
    heading: 'Virtual Landline Numbers.',
    copy: 'Turn your smartphone into a business phone system with a geographic 011 or 021 number',
    internalLink: '/services',
    formCount: 1,
  },
  {
    path: '/services/landline-numbers/locations',
    heading: 'Business Landline Numbers by City, Town & Province',
    copy: 'Browse listed cities and towns across all nine South African provinces',
    internalLink: '/services/landline-numbers/johannesburg',
    formCount: 0,
  },
  {
    path: '/services/mobile-cli',
    heading: 'Mobile CLI Solutions.',
    copy: 'Improve outbound contactability and answer rates. Present South African mobile Caller Line Identifiers',
    internalLink: '/services',
    formCount: 0,
  },
  {
    path: '/services/number-rotation',
    heading: 'MobiCaller and MobiCaller+',
    copy: 'Keep your outbound numbers productive. Rotate outbound caller IDs at configurable intervals',
    internalLink: '/services',
    formCount: 1,
  },
  {
    path: '/services/number-porting',
    heading: 'Number Porting Services.',
    copy: 'Migrate your existing business numbers to the cloud without interruption. We handle the admin',
    internalLink: '/services',
    formCount: 1,
  },
  {
    path: '/services/call-center',
    heading: 'Call Center Solutions.',
    copy: 'Smart routing, live wallboards, analytics and CRM integrations in one cloud contact centre platform.',
    internalLink: '/services',
    formCount: 0,
  },
  {
    path: '/services/call-center/bpo',
    heading: 'BPO and Outsourced Contact Centres.',
    copy: 'Connect your agents, present numbers customers answer, and keep your outbound operations productive.',
    internalLink: '/services/call-center',
    formCount: 1,
  },
  {
    path: '/services/call-center-solutions',
    heading: 'Cloud Call Center Solutions.',
    copy: 'Empower your agents with a unified Omnichannel Cloud Contact Center.',
    internalLink: '/services',
    formCount: 2,
  },
  {
    path: '/connectivity/fiber-internet',
    heading: 'Speed of Light.',
    copy: 'Uncapped, unshaped, and symmetrical fibre internet',
    internalLink: '/connectivity/fiber-internet/home',
    formCount: 0,
  },
  {
    path: '/connectivity/lte-5g',
    heading: 'Wireless Speed, Unleashed.',
    copy: 'Cut the cables without cutting the speed. Instant, plug-and-play 5G and LTE connectivity for your home, business, or mobile workforce.',
    internalLink: '/connectivity',
    formCount: 1,
  },
  {
    path: '/connectivity/data-sim',
    heading: 'Pure Data, Pure Speed.',
    copy: "The versatile connectivity solution for Home, Office, and Mobile use. Plug into any device and get online instantly with South Africa's best network.",
    internalLink: '/connectivity/data-sim/mtn',
    formCount: 1,
  },
  {
    path: '/connectivity/lte-5g/fixed',
    heading: 'Fixed Wireless for Home & Business.',
    copy: 'Reliable, high-speed internet without the wait. Plug-and-play 5G & LTE routers locked to your location for optimized performance and stability.',
    internalLink: '/connectivity',
    formCount: 1,
  },
  {
    path: '/connectivity/lte-5g/mobile',
    heading: 'Freedom to Roam.',
    copy: 'High-speed MTN LTE & 5G data that travels with you. No fixed location, no contracts. Just pure connectivity for your smartphone, tablet, or router.',
    internalLink: '/connectivity',
    formCount: 1,
  },
  {
    path: '/connectivity/lte-5g/mtn-fixed',
    heading: 'Fixed Wireless for Home & Business.',
    copy: 'Reliable, high-speed internet without the wait. Plug-and-play 5G & LTE routers locked to your location for optimized performance and stability.',
    internalLink: '/connectivity',
    formCount: 1,
  },
  {
    path: '/connectivity/lte-5g/mtn-mobile',
    heading: 'Freedom to Roam.',
    copy: 'High-speed MTN LTE & 5G data that travels with you. No fixed location, no contracts. Just pure connectivity for your smartphone, tablet, or router.',
    internalLink: '/connectivity',
    formCount: 1,
  },
  {
    path: '/connectivity/data-sim/mtn',
    heading: 'Data That Moves With You.',
    copy: "Connect your tablets, routers, and IoT devices to South Africa's best network. High-speed LTE & 5G data wherever you go.",
    internalLink: '/connectivity/data-sim',
    formCount: 1,
  },
  {
    path: '/connectivity/lte-5g/telkom-data-sim',
    heading: 'Your Data. Your Device.',
    copy: 'Get affordable Telkom LTE & 5G data without the hardware costs. Pop the SIM into any router, tablet, or phone and get connected instantly.',
    internalLink: '/connectivity',
    formCount: 1,
  },
  {
    path: '/connectivity/lte-5g/telkom-one',
    heading: 'One Plan. Infinite Possibilities.',
    copy: 'The ultimate all-in-one mobile solution. Get Data, All-Network Minutes, SMS, and Unlimited WhatsApp in a single package. Plus, choose your own Golden Number.',
    internalLink: '/connectivity',
    formCount: 1,
  },
  {
    path: '/connectivity/lte-5g/vodacom',
    heading: 'Further Together.',
    copy: "Connect your home and business with South Africa's most reliable network. Experience the speed of Vodacom 5G and the stability of business-grade LTE.",
    internalLink: '/connectivity',
    formCount: 0,
  },
  {
    path: '/connectivity/tarana-wireless',
    heading: 'Tarana Wireless: Next-level connectivity, no wires attached.',
    copy: 'Urban, rural, or metro. Explore fast, unlimited wireless internet',
    formCount: 1,
  },
  {
    path: '/services/hosted-pbx/vitalpbx',
    heading: 'Unified Communications, Simplified.',
    copy: 'VitalPBX combines voice, video, chat, and mobility into one powerful platform.',
    internalLink: '/services/hosted-pbx',
    formCount: 1,
  },
  {
    path: '/services/hosted-pbx/vodia',
    heading: 'Cloud Voice, Built for Business.',
    copy: 'Experience the stability of Vodia PBX',
    internalLink: '/services/hosted-pbx',
    formCount: 1,
  },
  {
    path: '/services/hosted-pbx/ucx',
    heading: 'UCX Hosted PBX.',
    copy: 'Unified Customer Experience. A powerful, all-in-one cloud communication platform',
    internalLink: '/services/hosted-pbx',
    formCount: 1,
  },
  {
    path: '/services/hosted-pbx/yeastar',
    heading: 'Yeastar Hosted PBX.',
    copy: 'Digital Workplace Solution. Elevate business communications with the Yeastar P-Series Cloud Edition.',
    internalLink: '/services/hosted-pbx',
    formCount: 1,
  },
  {
    path: '/services/hosted-pbx/bicom-pbx',
    heading: 'Enterprise-Grade Unified Communications',
    copy: 'Power your business with Bicom Systems PBXware.',
    internalLink: '/services/hosted-pbx',
    formCount: 2,
  },
  {
    path: '/services/hosted-pbx/ipt-hosted-extensions',
    heading: 'Business Voice, Perfectly Scaled',
    copy: 'Stop paying for capacity you don\'t use.',
    internalLink: '/services/hosted-pbx',
    formCount: 1,
  },
  {
    path: '/partners/wholesale/vodia-multi-tenant',
    heading: "The MSP's Choice for Cloud Voice",
    copy: 'Built from the ground up for multi-tenancy. Vodia allows Service Providers to host, manage, and bill unlimited tenants',
    internalLink: '/partners/wholesale',
    formCount: 1,
  },
  {
    path: '/partners/wholesale/vitalpbx-multi-tenant',
    heading: 'Build Your VoIP Empire with VitalPBX Carrier',
    copy: 'The all-in-one Multi-Tenant solution. Combine a powerful Softswitch, advanced Billing engine, and modern WebRTC clients',
    internalLink: '/partners/wholesale',
    formCount: 1,
  },
  {
    path: '/partners/wholesale/bicom-multi-tenant',
    heading: 'The Gold Standard for Hosted VoIP',
    copy: 'Bicom Systems PBXware Multi-Tenant is the platform of choice for ITSPs and MSPs worldwide.',
    internalLink: '/partners/wholesale',
    formCount: 1,
  },
  {
    path: '/partners/wholesale',
    heading: 'Scale Your Telecoms Empire',
    copy: 'Wholesale Voice, aggressive A-Z rates, and white-label infrastructure for high-growth ISPs and Carriers.',
    internalLink: '/partners',
    formCount: 1,
  },
  {
    path: '/partners/wholesale/billing-platform',
    heading: 'The Engine Room of Your VoIP Business',
    copy: 'A carrier-grade VoIP Softswitch and Billing Platform designed for Service Providers.',
    internalLink: '/partners/wholesale',
    formCount: 1,
  },
  {
    path: '/partners/wholesale/voice-rates',
    heading: 'Wholesale Voice Termination Rates',
    copy: 'Wholesale Voice Rates. Premium CLI routes. Aggressive volume-based pricing.',
    internalLink: '/partners/wholesale',
    formCount: 1,
  },
  {
    path: '/support-policy',
    heading: 'Support Policy',
    copy: 'Our standard support response target is within 24 hours after we receive your support request.',
    formCount: 0,
  },
] as const;

const fetchPage = async (pathname: string) => {
  let response: Response;
  try {
    response = await fetch(`${baseUrl}${pathname}`);
  } catch (error) {
    throw new Error(
      `Could not reach ${baseUrl}. Start the application or set SSR_TEST_BASE_URL before running test:ssr.`,
      { cause: error },
    );
  }
  assert.equal(response.status, 200, `${pathname} should return HTTP 200`);
  assert.match(response.headers.get('content-type') || '', /text\/html/i);
  return response.text();
};

const extractRootMarkup = (html: string) => {
  const rootOpen = /<div\b(?=[^>]*\bid=["']root["'])[^>]*>/i.exec(html);
  assert.ok(rootOpen, 'HTML response should contain the React root');

  const rootContentStart = rootOpen.index + rootOpen[0].length;
  const divTags = /<\/?div\b[^>]*>/gi;
  divTags.lastIndex = rootContentStart;
  let depth = 1;
  let match: RegExpExecArray | null;

  while ((match = divTags.exec(html))) {
    if (/^<\/div/i.test(match[0])) depth -= 1;
    else if (!/\/>$/.test(match[0])) depth += 1;

    if (depth === 0) return html.slice(rootContentStart, match.index);
  }

  assert.fail('React root should have a closing div');
};

const plainText = (markup: string) => markup
  .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
  .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&amp;/g, '&')
  .replace(/&quot;/g, '"')
  .replace(/&#(?:39|x27);/gi, "'")
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>')
  .replace(/\s+/g, ' ')
  .trim();

const noJavaScriptPackagePaths = new Set([
  '/connectivity/lte-5g',
  '/connectivity/data-sim',
  '/connectivity/lte-5g/fixed',
  '/connectivity/lte-5g/mobile',
  '/connectivity/lte-5g/mtn-fixed',
  '/connectivity/lte-5g/mtn-mobile',
  '/connectivity/data-sim/mtn',
  '/connectivity/lte-5g/telkom-data-sim',
  '/connectivity/lte-5g/telkom-one',
]);

const assertPageMarkup = (markup: string, page: (typeof pages)[number]) => {
  const text = plainText(markup);
  assert.ok(text.includes(page.heading), `${page.path} should render its expected heading`);
  assert.ok(text.includes(page.copy), `${page.path} should render its expected page copy`);
  if ('internalLink' in page && page.internalLink) {
    assert.ok(
      markup.includes(`href="${page.internalLink}"`),
      `${page.path} should render the internal link ${page.internalLink}`,
    );
  }
  if (page.path === '/services/landline-numbers') {
    assert.ok(markup.includes('href="/locations"'), 'landline numbers should link to the locations directory');
    assert.ok(markup.includes('href="/services/landline-numbers/locations"'), 'landline numbers should link to the city guide hub');
  }

  const forms = markup.match(/<form\b/gi) || [];
  assert.equal(forms.length, page.formCount, `${page.path} should render its expected form markup`);
  if (page.path === '/services/call-center-solutions') {
    assert.match(markup, /MobiContact seats \/ users/i, 'Call Center Solutions should render the MobiContact order form');
  }
  if (page.formCount) {
    if (noJavaScriptPackagePaths.has(page.path)) {
      assert.match(markup, /data-package-request/, `${page.path} should render its direct-post package form`);
      assert.match(markup, /<input(?=[^>]*name="name")(?=[^>]*required)[^>]*>/i, `${page.path} package form should require a name`);
      assert.match(markup, /<input(?=[^>]*name="_replyto")(?=[^>]*type="email")(?=[^>]*required)[^>]*>/i, `${page.path} package form should require an email`);
      assert.match(markup, /name="package"/i, `${page.path} package form should collect the requested package`);
    } else {
      const nameFieldId = page.path === '/partners/wholesale' ? 'companyName' : 'name';
      assert.match(
        markup,
        new RegExp(`<input[^>]*id="${nameFieldId}"`, 'i'),
        `${page.path} form should include its name field`,
      );
    }
  }
};

const runChromiumDump = async (url: string) => {
  const profileDir = await mkdtemp(path.join(os.tmpdir(), 'iptone-ssr-chromium-'));
  const args = [
    '--headless',
    '--no-sandbox',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--disable-background-networking',
    '--disable-extensions',
    '--no-first-run',
    '--no-default-browser-check',
    '--enable-logging=stderr',
    '--virtual-time-budget=5000',
    `--user-data-dir=${profileDir}`,
    '--dump-dom',
    url,
  ];

  try {
    return await new Promise<{ html: string; stderr: string }>((resolve, reject) => {
      const child = spawn(browserPath, args, { detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
      let html = '';
      let stderr = '';
      let settled = false;

      const stopProcessGroup = (signal: NodeJS.Signals) => {
        if (!child.pid) return;
        try {
          process.kill(-child.pid, signal);
        } catch {
          // The browser may already have exited after printing the document.
        }
      };

      const timeout = setTimeout(() => {
        stopProcessGroup('SIGKILL');
        if (!settled) {
          settled = true;
          reject(new Error(`Chromium did not finish loading ${url} within 25 seconds.`));
        }
      }, 25_000);

      child.stdout.setEncoding('utf8');
      child.stderr.setEncoding('utf8');
      child.stdout.on('data', (chunk: string) => {
        html += chunk;
        if (html.includes('</html>')) stopProcessGroup('SIGTERM');
      });
      child.stderr.on('data', (chunk: string) => {
        stderr += chunk;
      });
      child.once('error', (error) => {
        clearTimeout(timeout);
        if (!settled) {
          settled = true;
          reject(new Error(`Could not start Chromium (${browserPath}). Set CHROMIUM_PATH to its executable.`, { cause: error }));
        }
      });
      child.once('close', () => {
        clearTimeout(timeout);
        if (settled) return;
        settled = true;
        if (!html.includes('</html>')) {
          reject(new Error(`Chromium did not return a complete HTML document for ${url}.\n${stderr}`));
          return;
        }
        resolve({ html, stderr });
      });
    });
  } finally {
    await rm(profileDir, { recursive: true, force: true });
  }
};

before(async () => {
  await fetchPage('/');
});

for (const page of pages) {
  test(`server response for ${page.path} includes content, links, and forms`, async () => {
    const html = await fetchPage(page.path);
    const rootMarkup = extractRootMarkup(html);
    assert.ok(rootMarkup.length > 500, `${page.path} should contain server-rendered page content`);
    assertPageMarkup(rootMarkup, page);
  });
}

test('support policy explains SLA and third-party timing and follows Terms in the footer', async () => {
  const html = await fetchPage('/support-policy');
  const rootMarkup = extractRootMarkup(html);
  const text = plainText(rootMarkup);
  assert.match(text, /response target may be reduced to within 12 hours/i);
  assert.match(text, /standard 24-hour response target for that provider/i);
  assert.ok(text.includes('support@iptone.co.za'));
  assert.ok(text.includes('Tel: 0836000152'));
  assert.ok(rootMarkup.includes('href="tel:+27836000152"'));
  assert.ok(text.includes('Support Policy questions and answers'));
  assert.ok(text.includes('Does an IPT One SLA change a third-party provider’s response time?'));
  const faqSchemas = [...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)]
    .map((match) => JSON.parse(match[1]) as { '@type'?: string; mainEntity?: unknown[] })
    .filter((schema) => schema['@type'] === 'FAQPage');
  assert.equal(faqSchemas.length, 1, 'support policy should expose one FAQ structured data block');
  assert.equal(faqSchemas[0].mainEntity?.length, 5, 'support FAQ structured data should match the visible five answers');
  assert.match(
    rootMarkup,
    /<button[^>]*>Terms &amp; Conditions<\/button><\/li>\s*<li><button[^>]*>Support Policy<\/button>/,
  );
});

test('service and category hubs render their content before JavaScript', async () => {
  for (const pathname of ['/services', '/connectivity', '/partners']) {
    const html = await fetchPage(pathname);
    const rootMarkup = extractRootMarkup(html);
    assert.ok(rootMarkup.length > 500, `${pathname} should contain server-rendered page content`);
    assert.match(rootMarkup, /<h1\b/i, `${pathname} should render a page heading before JavaScript`);
  }
});

test('PBX signup confirmation is branded, server-rendered, and noindex', async () => {
  const html = await fetchPage('/pbx-signup-confirmation');
  const rootMarkup = extractRootMarkup(html);
  const text = plainText(rootMarkup);
  assert.ok(text.includes('Thank you — we received your request.'));
  assert.ok(text.includes('Our team will review your request and contact you shortly.'));
  assert.ok(rootMarkup.includes('href="/"'));
  assert.match(html, /name="robots" content="noindex, nofollow"/);
  assert.match(html, /rel="canonical" href="https:\/\/iptone\.co\.za\/pbx-signup-confirmation"/);
});

test('browser hydration preserves the homepage server-rendered content', { timeout: 30_000 }, async () => {
  const serverHtml = await fetchPage('/');
  const serverMarkup = extractRootMarkup(serverHtml);
  assertPageMarkup(serverMarkup, pages[0]);

  const browser = await runChromiumDump(`${baseUrl}/`);
  const hydratedMarkup = extractRootMarkup(browser.html);
  assertPageMarkup(hydratedMarkup, pages[0]);
  assert.ok(
    plainText(hydratedMarkup).includes(pages[0].copy),
    'homepage copy should remain after browser JavaScript and hydration run',
  );
  assert.doesNotMatch(
    browser.stderr,
    /hydration failed|text content does not match|error while hydrating/i,
    'browser should not report React hydration errors',
  );
});
