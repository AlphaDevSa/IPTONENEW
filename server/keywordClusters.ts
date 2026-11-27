import { Router } from 'express';
import type { Pool } from 'pg';
import { requireAdmin, type AuthRequest } from './auth';
import { isSearchDestination, searchDestinations } from './siteSearch';

export const keywordIntents = ['informational', 'commercial', 'transactional', 'navigational'] as const;
export type KeywordIntent = typeof keywordIntents[number];

export interface KeywordClusterInput {
  term: string;
  topic: string;
  intent: KeywordIntent;
  destinationPath: string;
  notes: string;
}

const textField = (value: unknown, maxLength: number) =>
  typeof value === 'string' ? value.trim().slice(0, maxLength) : '';

export const parseKeywordClusterInput = (value: unknown): KeywordClusterInput | null => {
  if (!value || typeof value !== 'object') return null;
  const input = value as Record<string, unknown>;
  const term = textField(input.term, 200);
  const topic = textField(input.topic, 120);
  const intent = input.intent;
  const destinationPath = textField(input.destinationPath, 300);
  const notes = textField(input.notes, 2000);
  if (!term || !topic || typeof intent !== 'string' || !keywordIntents.includes(intent as KeywordIntent)) return null;
  if (!destinationPath.startsWith('/') || destinationPath.startsWith('//') || !isSearchDestination(destinationPath)) return null;
  return { term, topic, intent: intent as KeywordIntent, destinationPath, notes };
};

const selectFields = `
  id, term, topic, intent,
  destination_path AS "destinationPath",
  notes,
  created_at AS "createdAt",
  updated_at AS "updatedAt"
`;

const isUniqueViolation = (error: unknown) =>
  typeof error === 'object' && error !== null && 'code' in error && (error as { code?: string }).code === '23505';

export const createKeywordClustersRouter = (pool: Pool) => {
  const router = Router();
  router.use(requireAdmin);

  router.get('/destinations', async (_request, response) => {
    try {
      const topics = await pool.query<{ topic: string }>(
        `SELECT topic
         FROM (SELECT DISTINCT topic FROM keyword_clusters) AS keyword_topics
         ORDER BY lower(topic), topic
         LIMIT 500`,
      );
      response.json({
        destinations: searchDestinations,
        topics: topics.rows.map((row) => row.topic),
      });
    } catch (error) {
      console.error('Keyword explorer destination options query failed:', error);
      response.status(500).json({ error: 'Unable to load keyword options.' });
    }
  });

  router.get('/', async (request, response) => {
    const query = textField(request.query.q, 120);
    const topic = textField(request.query.topic, 120);
    const intent = textField(request.query.intent, 30);
    const destinationPath = textField(request.query.destinationPath, 300);
    const values: string[] = [];
    const where: string[] = [];

    if (query) {
      values.push(query);
      const parameter = `$${values.length}`;
      where.push(`position(lower(${parameter}) in lower(term || ' ' || topic || ' ' || notes || ' ' || destination_path)) > 0`);
    }
    if (topic) {
      values.push(topic);
      where.push(`topic = $${values.length}`);
    }
    if (keywordIntents.includes(intent as KeywordIntent)) {
      values.push(intent);
      where.push(`intent = $${values.length}`);
    }
    if (destinationPath && isSearchDestination(destinationPath)) {
      values.push(destinationPath);
      where.push(`destination_path = $${values.length}`);
    }

    try {
      const result = await pool.query(
        `SELECT ${selectFields}
         FROM keyword_clusters
         ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
         ORDER BY lower(topic), lower(term)
         LIMIT 500`,
        values,
      );
      response.json({ records: result.rows });
    } catch {
      response.status(500).json({ error: 'Unable to load keyword records.' });
    }
  });

  router.post('/', async (request, response) => {
    const input = parseKeywordClusterInput(request.body);
    if (!input) return response.status(400).json({ error: 'Provide a term, topic, valid intent and public destination page.' });
    const userId = (request as AuthRequest).authUser!.id;
    try {
      const result = await pool.query(
        `INSERT INTO keyword_clusters (term, topic, intent, destination_path, notes, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $6)
         RETURNING ${selectFields}`,
        [input.term, input.topic, input.intent, input.destinationPath, input.notes, userId],
      );
      response.status(201).json({ record: result.rows[0] });
    } catch (error) {
      if (isUniqueViolation(error)) return response.status(409).json({ error: 'That term is already saved under this topic.' });
      response.status(500).json({ error: 'Unable to save the keyword record.' });
    }
  });

  router.patch('/:id', async (request, response) => {
    const id = Number(request.params.id);
    if (!Number.isSafeInteger(id) || id < 1) return response.status(400).json({ error: 'Invalid keyword record.' });
    const input = parseKeywordClusterInput(request.body);
    if (!input) return response.status(400).json({ error: 'Provide a term, topic, valid intent and public destination page.' });
    try {
      const result = await pool.query(
        `UPDATE keyword_clusters
         SET term = $1, topic = $2, intent = $3, destination_path = $4, notes = $5,
             updated_by = $6, updated_at = NOW()
         WHERE id = $7
         RETURNING ${selectFields}`,
        [input.term, input.topic, input.intent, input.destinationPath, input.notes, (request as AuthRequest).authUser!.id, id],
      );
      if (!result.rowCount) return response.status(404).json({ error: 'Keyword record not found.' });
      response.json({ record: result.rows[0] });
    } catch (error) {
      if (isUniqueViolation(error)) return response.status(409).json({ error: 'That term is already saved under this topic.' });
      response.status(500).json({ error: 'Unable to update the keyword record.' });
    }
  });

  router.delete('/:id', async (request, response) => {
    const id = Number(request.params.id);
    if (!Number.isSafeInteger(id) || id < 1) return response.status(400).json({ error: 'Invalid keyword record.' });
    try {
      const result = await pool.query('DELETE FROM keyword_clusters WHERE id = $1 RETURNING id', [id]);
      if (!result.rowCount) return response.status(404).json({ error: 'Keyword record not found.' });
      response.json({ deleted: true });
    } catch {
      response.status(500).json({ error: 'Unable to delete the keyword record.' });
    }
  });

  return router;
};
