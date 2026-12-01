import { Router } from 'express';
import type { Pool } from 'pg';
import { requireAdmin, type AuthRequest } from './auth';
import { getSeoPageCatalog, loadSeoMetadataOverrides } from './seo';

const textField = (value: unknown) => typeof value === 'string' ? value.trim() : '';

const isRoutePath = (value: string) =>
  value.startsWith('/') && !value.startsWith('//') && !value.includes('?') && !value.includes('#');

export const createSeoMetadataRouter = (pool: Pool, root: string) => {
  const router = Router();
  router.use(requireAdmin);

  router.get('/', async (_request, response) => {
    try {
      const [pages, keywords] = await Promise.all([
        getSeoPageCatalog(root, pool),
        pool.query<{
          term: string;
          topic: string;
          intent: string;
          destinationPath: string;
          notes: string;
        }>(
          `SELECT term, topic, intent, destination_path AS "destinationPath", notes
           FROM keyword_clusters
           ORDER BY lower(term), lower(topic)`,
        ),
      ]);
      const keywordsByPath = new Map<string, typeof keywords.rows>();
      for (const keyword of keywords.rows) {
        const current = keywordsByPath.get(keyword.destinationPath) || [];
        current.push(keyword);
        keywordsByPath.set(keyword.destinationPath, current);
      }
      response.json({
        pages: pages.map((page) => ({
          ...page,
          associatedKeywords: page.keywords.split(',').map((term) => term.trim()).filter(Boolean),
          keywordRecords: keywordsByPath.get(page.path) || [],
        })),
      });
    } catch (error) {
      console.error('Admin SEO metadata load failed:', error);
      response.status(500).json({ error: 'Unable to load active page SEO. Check that the SEO metadata database update is applied.' });
    }
  });

  router.put('/', async (request, response) => {
    const pagePath = textField(request.body?.path);
    const title = textField(request.body?.title);
    const description = textField(request.body?.description);
    const keywords = textField(request.body?.keywords);
    if (!isRoutePath(pagePath) || !title || !description || !keywords) {
      return response.status(400).json({ error: 'Enter a live page, title, description and keywords.' });
    }
    if (pagePath.length > 300 || title.length > 160 || description.length > 500 || keywords.length > 3000) {
      return response.status(400).json({ error: 'Keep the page path under 300, title under 160, description under 500 and keywords under 3,000 characters.' });
    }

    try {
      const pages = await getSeoPageCatalog(root, pool);
      if (!pages.some((page) => page.path === pagePath && page.indexable)) {
        return response.status(400).json({ error: 'Choose a current indexable public destination.' });
      }

      const result = await pool.query(
        `INSERT INTO seo_page_metadata
           (destination_path, title, description, keywords, updated_by, updated_at)
         VALUES ($1, $2, $3, $4, $5, NOW())
         ON CONFLICT (destination_path)
         DO UPDATE SET
           title = EXCLUDED.title,
           description = EXCLUDED.description,
           keywords = EXCLUDED.keywords,
           updated_by = EXCLUDED.updated_by,
           updated_at = NOW()
         RETURNING destination_path AS "path", title, description, keywords, updated_at AS "updatedAt"`,
        [pagePath, title, description, keywords, (request as AuthRequest).authUser!.id],
      );
      response.json({ saved: true, metadata: result.rows[0] });
    } catch (error) {
      console.error('Admin SEO metadata save failed:', error);
      response.status(500).json({ error: 'Unable to save page SEO metadata.' });
    }
  });

  router.post('/reset', async (request, response) => {
    const pagePath = textField(request.body?.path);
    if (!isRoutePath(pagePath) || pagePath.length > 300) return response.status(400).json({ error: 'Choose a valid public destination.' });
    try {
      const pages = await getSeoPageCatalog(root, pool);
      if (!pages.some((page) => page.path === pagePath && page.indexable)) {
        return response.status(400).json({ error: 'Choose a current indexable public destination.' });
      }
      await pool.query('DELETE FROM seo_page_metadata WHERE destination_path = $1', [pagePath]);
      const overrides = await loadSeoMetadataOverrides(pool);
      response.json({ reset: true, path: pagePath, hasCustomMetadata: overrides.has(pagePath) });
    } catch (error) {
      console.error('Admin SEO metadata reset failed:', error);
      response.status(500).json({ error: 'Unable to restore the website metadata for this page.' });
    }
  });

  return router;
};
