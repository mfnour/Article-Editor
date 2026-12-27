import test from 'node:test';
import assert from 'node:assert/strict';
import { renderPublicHtml } from '../src/public/render';
import { guides, pageMeta, publicNavigation, publicPaths } from '../src/public/content';

const template = '<html><head><title>Default</title><meta name="description" content="Default"/><meta property="og:title" content="Default"/></head><body><div id="root"></div></body></html>';

test('every menu destination exposes unique, crawlable content and metadata without JavaScript', () => {
  assert.equal(publicNavigation.length, 6);
  assert.equal(publicPaths.length, 9);
  const titles = new Set<string>();
  for (const path of publicPaths) {
    const html = renderPublicHtml(template, path);
    assert.equal((html.match(/<h1[ >]/g) || []).length, 1, path);
    assert.ok(html.includes(pageMeta[path].title), path);
    assert.equal((html.match(/name="description"/g) || []).length, 1, path);
    assert.ok(html.includes(`rel="canonical" href="__PUBLIC_SITE_ORIGIN__${path}"`), path);
    const data = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)![1]);
    assert.equal(data['@graph'][0].inLanguage, 'fa-IR');
    assert.equal(data['@graph'][1]['@type'], 'BreadcrumbList');
    assert.ok((html.match(/<p[ >]/g) || []).length >= 5, path);
    for (const item of publicNavigation) assert.ok(html.includes(`href="${item.path}"`), `${path} -> ${item.path}`);
    titles.add(html.match(/<title>(.*?)<\/title>/)![1]);
  }
  assert.equal(titles.size, publicPaths.length);
});

test('each complete blog guide has working contents anchors and an actionable checklist', () => {
  for (const guide of guides) {
    const html = renderPublicHtml(template, `/blog/${guide.slug}`);
    for (let index = 1; index <= guide.sections.length; index++) {
      assert.ok(html.includes(`href="#part-${index}"`));
      assert.ok(html.includes(`id="part-${index}"`));
    }
    for (const item of guide.checklist) assert.ok(html.includes(item));
    const data = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)![1]);
    assert.equal(data['@graph'][0]['@type'], 'Article');
    assert.equal(data['@graph'][1].itemListElement.length, 3);
  }
});
