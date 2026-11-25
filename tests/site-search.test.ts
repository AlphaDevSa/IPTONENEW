import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import express, { type Express } from 'express';
import { test } from 'node:test';
import type { Pool } from 'pg';
import { createKeywordClustersRouter } from '../server/keywordClusters';
import { protectApiAccess } from '../server/apiSecurity';
import { createSiteSearchRouter, searchSiteContent } from '../server/siteSearch';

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

test('public search covers pages, FAQs, and alternate location names', () => {
  const pages = searchSiteContent('business fibre', 'pages');
  assert.ok(pages.some((result) => result.url === '/connectivity/fiber-internet/business'));

  const faqs = searchSiteContent('what is VoIP', 'faqs');
  assert.ok(faqs.some((result) => result.title === 'What is VoIP?' && result.url === '/faq'));

  const locations = searchSiteContent('Port Elizabeth', 'locations');
  assert.ok(locations.some((result) =>
    result.title === 'Gqeberha'
    && result.url === '/services/landline-numbers/gqeberha',
  ));
  assert.ok(locations.every((result) => result.url.startsWith('/') && !result.url.includes('?')));
  assert.deepEqual(searchSiteContent('x'), []);
});

test('site search is a public POST endpoint and does not accept query URLs', async () => {
  const app = express();
  app.use(express.json());
  app.use('/api', protectApiAccess);
  app.use('/api/site-search', createSiteSearchRouter());

  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/site-search`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: 'Port Elizabeth', type: 'locations' }),
    });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('x-robots-tag') || '', /noindex, nofollow/i);
    const payload = await response.json() as { results: { title: string; url: string }[] };
    assert.ok(payload.results.some((result) => result.title === 'Gqeberha'));
    assert.ok(payload.results.every((result) => !result.url.includes('Port Elizabeth')));

    const queryUrl = await fetch(`${baseUrl}/api/site-search?q=Port%20Elizabeth`);
    assert.equal(queryUrl.status, 401, 'GET query strings are not a public search-results page');
  });
});

test('keyword records require admin access and persist validated edits', async () => {
  const previousAdminEmail = process.env.ADMIN_EMAIL;
  process.env.ADMIN_EMAIL = 'site-search-admin@example.test';

  interface StoredRecord {
    id: number;
    term: string;
    topic: string;
    intent: string;
    destinationPath: string;
    notes: string;
    createdAt: string;
    updatedAt: string;
  }
  const records: StoredRecord[] = [];
  let nextId = 1;
  const pool = {
    query: async (sql: string, values: (string | number)[] = []) => {
      if (sql.includes('SELECT DISTINCT topic')) {
        return { rows: [...new Set(records.map((record) => record.topic))].map((topic) => ({ topic })) };
      }
      if (sql.includes('INSERT INTO keyword_clusters')) {
        const [term, topic, intent, destinationPath, notes] = values as string[];
        if (records.some((record) => record.term.toLowerCase() === term.toLowerCase() && record.topic.toLowerCase() === topic.toLowerCase())) {
          throw Object.assign(new Error('duplicate'), { code: '23505' });
        }
        const record = { id: nextId++, term, topic, intent, destinationPath, notes, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
        records.push(record);
        return { rows: [record], rowCount: 1 };
      }
      if (sql.includes('UPDATE keyword_clusters')) {
        const [term, topic, intent, destinationPath, notes, _userId, id] = values as (string | number)[];
        const record = records.find((item) => item.id === id);
        if (!record) return { rows: [], rowCount: 0 };
        Object.assign(record, { term, topic, intent, destinationPath, notes, updatedAt: new Date().toISOString() });
        return { rows: [record], rowCount: 1 };
      }
      if (sql.includes('DELETE FROM keyword_clusters')) {
        const id = values[0];
        const index = records.findIndex((record) => record.id === id);
        if (index < 0) return { rows: [], rowCount: 0 };
        records.splice(index, 1);
        return { rows: [{ id }], rowCount: 1 };
      }
      if (sql.includes('FROM keyword_clusters')) {
        let filtered = [...records];
        const queryParam = sql.match(/position\(lower\(\$(\d+)\)/);
        if (queryParam) {
          const query = String(values[Number(queryParam[1]) - 1]).toLowerCase();
          filtered = filtered.filter((record) => `${record.term} ${record.topic} ${record.notes} ${record.destinationPath}`.toLowerCase().includes(query));
        }
        for (const [column, key] of [['topic', 'topic'], ['intent', 'intent'], ['destination_path', 'destinationPath']] as const) {
          const parameter = sql.match(new RegExp(`${column} = \\$(\\d+)`));
          if (parameter) filtered = filtered.filter((record) => record[key] === values[Number(parameter[1]) - 1]);
        }
        return { rows: filtered, rowCount: filtered.length };
      }
      throw new Error(`Unexpected SQL in test: ${sql}`);
    },
  } as unknown as Pool;

  const adminApp = express();
  adminApp.use(express.json());
  adminApp.use((request, _response, next) => {
    Object.assign(request, { authUser: { id: 'admin-1', email: process.env.ADMIN_EMAIL, role: 'admin' } });
    next();
  });
  adminApp.use('/api', protectApiAccess);
  adminApp.use('/api/admin/keyword-clusters', createKeywordClustersRouter(pool));

  const unauthenticatedApp = express();
  unauthenticatedApp.use(express.json());
  unauthenticatedApp.use('/api', protectApiAccess);
  unauthenticatedApp.use('/api/admin/keyword-clusters', createKeywordClustersRouter(pool));

  try {
    await withServer(unauthenticatedApp, async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/admin/keyword-clusters`);
      assert.equal(response.status, 401);
    });

    await withServer(adminApp, async (baseUrl) => {
      const destinationsResponse = await fetch(`${baseUrl}/api/admin/keyword-clusters/destinations`);
      assert.equal(destinationsResponse.status, 200);
      const destinations = await destinationsResponse.json() as { destinations: { path: string }[]; topics: string[] };
      assert.ok(destinations.destinations.some((destination) => destination.path === '/locations'));
      assert.deepEqual(destinations.topics, []);

      const invalidResponse = await fetch(`${baseUrl}/api/admin/keyword-clusters`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ term: 'VoIP', topic: 'Voice', intent: 'informational', destinationPath: '//other.example', notes: '' }),
      });
      assert.equal(invalidResponse.status, 400);

      const createResponse = await fetch(`${baseUrl}/api/admin/keyword-clusters`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ term: 'business VoIP', topic: 'Voice', intent: 'commercial', destinationPath: '/services/voip-solutions', notes: 'Core offer' }),
      });
      assert.equal(createResponse.status, 201);
      const created = (await createResponse.json() as { record: StoredRecord }).record;
      assert.equal(created.term, 'business VoIP');

      const listResponse = await fetch(`${baseUrl}/api/admin/keyword-clusters?topic=Voice`);
      const listed = await listResponse.json() as { records: StoredRecord[] };
      assert.equal(listed.records.length, 1);
      assert.equal(listed.records[0].topic, 'Voice');

      const updateResponse = await fetch(`${baseUrl}/api/admin/keyword-clusters/${created.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ term: 'Hosted VoIP', topic: 'Voice', intent: 'informational', destinationPath: '/services/hosted-pbx', notes: 'Updated term' }),
      });
      assert.equal(updateResponse.status, 200);
      assert.equal((await updateResponse.json() as { record: StoredRecord }).record.term, 'Hosted VoIP');

      const topicsResponse = await fetch(`${baseUrl}/api/admin/keyword-clusters/destinations`);
      assert.deepEqual((await topicsResponse.json() as { topics: string[] }).topics, ['Voice']);

      const deleteResponse = await fetch(`${baseUrl}/api/admin/keyword-clusters/${created.id}`, { method: 'DELETE' });
      assert.equal(deleteResponse.status, 200);
      assert.equal(records.length, 0);
    });
  } finally {
    if (previousAdminEmail === undefined) delete process.env.ADMIN_EMAIL;
    else process.env.ADMIN_EMAIL = previousAdminEmail;
  }
});
