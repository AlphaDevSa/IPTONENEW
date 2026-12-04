import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import express, { type Express } from 'express';
import type { Pool } from 'pg';
import { test } from 'node:test';
import { createSeoMetadataRouter } from '../server/seoMetadata';
import { createMetadataHandler, createSeoMiddleware } from '../server/seo';

const withServer = async (app: Express, run: (baseUrl: string) => Promise<void>) => {
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
};

test('admins can review, edit, publish, and reset active page SEO metadata', async () => {
  const previousAdminEmail = process.env.ADMIN_EMAIL;
  process.env.ADMIN_EMAIL = 'seo-admin@example.test';

  const overrides = new Map<string, { title: string; description: string; keywords: string; updatedAt: Date }>();
  const keywordRows = [{
    term: 'business VoIP',
    topic: 'Voice',
    intent: 'commercial',
    destinationPath: '/services/voip-solutions',
    notes: 'Existing mapped term',
  }];
  const pool = {
    query: async (sql: string, values: (string | number)[] = []) => {
      if (sql.includes('SELECT') && sql.includes('FROM seo_page_metadata')) {
        return { rows: [...overrides.entries()].map(([destinationPath, metadata]) => ({ destinationPath, ...metadata })) };
      }
      if (sql.includes('FROM keyword_clusters')) return { rows: keywordRows };
      if (sql.includes('INSERT INTO seo_page_metadata')) {
        const [destinationPath, title, description, keywords] = values as string[];
        const metadata = { title, description, keywords, updatedAt: new Date() };
        overrides.set(destinationPath, metadata);
        return { rows: [{ path: destinationPath, ...metadata }], rowCount: 1 };
      }
      if (sql.includes('DELETE FROM seo_page_metadata')) {
        overrides.delete(String(values[0]));
        return { rows: [], rowCount: 1 };
      }
      throw new Error(`Unexpected SQL in SEO metadata test: ${sql}`);
    },
  } as unknown as Pool;

  const root = process.cwd();
  const adminApp = express();
  adminApp.use(express.json());
  adminApp.use((request, _response, next) => {
    Object.assign(request, { authUser: { id: 'seo-admin', email: process.env.ADMIN_EMAIL, role: 'admin' } });
    next();
  });
  adminApp.use('/api/admin/seo-metadata', createSeoMetadataRouter(pool, root));
  adminApp.get('/metadata.json', createMetadataHandler(root, pool));

  const publicApp = express();
  publicApp.use(createSeoMiddleware({
    root,
    pool,
    loadIndexHtml: async () => '<!doctype html><html><head><title>Base title</title></head><body><div id="root"></div></body></html>',
  }));

  try {
    const unauthenticatedApp = express();
    unauthenticatedApp.use(express.json());
    unauthenticatedApp.use('/api/admin/seo-metadata', createSeoMetadataRouter(pool, root));
    await withServer(unauthenticatedApp, async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/admin/seo-metadata`);
      assert.equal(response.status, 401);
    });

    await withServer(adminApp, async (baseUrl) => {
      const initialResponse = await fetch(`${baseUrl}/api/admin/seo-metadata`);
      assert.equal(initialResponse.status, 200);
      const initial = await initialResponse.json() as {
        pages: { path: string; title: string; associatedKeywords: string[]; keywordRecords: { term: string }[] }[];
      };
      const initialPage = initial.pages.find((page) => page.path === '/services/voip-solutions');
      assert.ok(initialPage);
      assert.ok(initialPage.title);
      assert.ok(initialPage.associatedKeywords.length > 0);
      assert.equal(initialPage.keywordRecords[0]?.term, 'business VoIP');
      assert.ok(initial.pages.some((page) => page.path === '/services/landline-numbers/gqeberha'));

      const invalid = await fetch(`${baseUrl}/api/admin/seo-metadata`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: '/admin', title: 'No', description: 'No', keywords: 'No' }),
      });
      assert.equal(invalid.status, 400);

      const save = await fetch(`${baseUrl}/api/admin/seo-metadata`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          path: '/services/voip-solutions',
          title: 'Business VoIP and Hosted Voice | IPT One',
          description: 'Custom metadata for hosted voice services in South Africa.',
          keywords: 'business VoIP, hosted voice, cloud calling',
        }),
      });
      assert.equal(save.status, 200);

      const saveCity = await fetch(`${baseUrl}/api/admin/seo-metadata`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          path: '/services/landline-numbers/gqeberha',
          title: 'Gqeberha Business Landline Numbers | IPT One',
          description: 'Business landline numbers and porting options for Gqeberha.',
          keywords: 'Gqeberha landline, business number porting',
        }),
      });
      assert.equal(saveCity.status, 200);

      const metadataResponse = await fetch(`${baseUrl}/metadata.json`);
      const metadata = await metadataResponse.json() as { routes: { path: string; title: string; hasCustomMetadata: boolean }[] };
      const liveRoute = metadata.routes.find((route) => route.path === '/services/voip-solutions');
      assert.equal(liveRoute?.title, 'Business VoIP and Hosted Voice | IPT One');
      assert.equal(liveRoute?.hasCustomMetadata, true);
      assert.equal(metadata.routes.find((route) => route.path === '/services/landline-numbers/gqeberha')?.hasCustomMetadata, true);
    });

    await withServer(publicApp, async (baseUrl) => {
      const response = await fetch(`${baseUrl}/services/voip-solutions`);
      const html = await response.text();
      assert.equal(response.status, 200);
      assert.match(html, /<title>Business VoIP and Hosted Voice \| IPT One<\/title>/);
      assert.match(html, /name="keywords" content="business VoIP, hosted voice, cloud calling"/);
      assert.match(html, /application\/ld\+json/);
      assert.match(html, /ipt-active-seo-metadata/);

      const cityResponse = await fetch(`${baseUrl}/services/landline-numbers/gqeberha`);
      const cityHtml = await cityResponse.text();
      assert.equal(cityResponse.status, 200);
      assert.match(cityHtml, /<title>Gqeberha Business Landline Numbers \| IPT One<\/title>/);
      assert.match(cityHtml, /name="description" content="Business landline numbers and porting options for Gqeberha\."/);

      const cityHeadResponse = await fetch(`${baseUrl}/services/landline-numbers/gqeberha`, { method: 'HEAD' });
      assert.equal(cityHeadResponse.status, 200);
      assert.equal(await cityHeadResponse.text(), '');
    });

    await withServer(adminApp, async (baseUrl) => {
      const reset = await fetch(`${baseUrl}/api/admin/seo-metadata/reset`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: '/services/voip-solutions' }),
      });
      assert.equal(reset.status, 200);
      assert.equal(overrides.has('/services/voip-solutions'), false);
      const resetCity = await fetch(`${baseUrl}/api/admin/seo-metadata/reset`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: '/services/landline-numbers/gqeberha' }),
      });
      assert.equal(resetCity.status, 200);
      assert.equal(overrides.has('/services/landline-numbers/gqeberha'), false);
    });
  } finally {
    if (previousAdminEmail === undefined) delete process.env.ADMIN_EMAIL;
    else process.env.ADMIN_EMAIL = previousAdminEmail;
  }
});
