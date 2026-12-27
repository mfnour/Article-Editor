import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderPublicHtml } from '../src/public/render';
import { publicPaths } from '../src/public/content';

const template = readFileSync('dist/index.html', 'utf8');
for (const path of publicPaths) {
  const directory = join('dist', path);
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, 'index.html'), renderPublicHtml(template, path));
}
console.log(`Prerendered ${publicPaths.length} public pages.`);
