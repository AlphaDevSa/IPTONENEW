import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderSitemapXml } from '../server/seo';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sitemap = renderSitemapXml();

await Promise.all([
  path.join(root, 'sitemap.xml'),
  path.join(root, 'public', 'sitemap.xml'),
].map((filePath) => writeFile(filePath, sitemap, 'utf8')));

console.log('Updated root and public sitemap.xml from the live indexable route list.');
