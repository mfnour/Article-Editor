import test from 'node:test';
import assert from 'node:assert/strict';
import { renderPublicHtml } from '../src/public/render';
import { guides, pageMeta, publicNavigation, publicPaths } from '../src/public/content';

const template = '<html><head><title>Default</title><meta name="description" content="Default"/><meta property="og:title" content="Default"/></head><body><div id="root"></div></body></html>';

test('every menu destination exposes unique, crawlable content and metadata without JavaScript', () => {
  assert.equal(publicNavigation.length, 6);
  assert.equal(publicPaths.length, publicNavigation.length + guides.length);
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


test('blog topics, original guides and source coverage remain discoverable', () => {
  assert.equal(new Set(guides.map(guide => guide.slug)).size, guides.length);
  for (const slug of ['scientific-search', 'article-outline', 'reference-management']) {
    assert.ok(guides.some(guide => guide.slug === slug));
  }
  const blog = renderPublicHtml(template, '/blog');
  for (const guide of guides) {
    assert.ok(blog.includes(`href="/blog/${guide.slug}"`), guide.slug);
    for (const slug of guide.relatedSlugs ?? []) {
      assert.ok(slug !== guide.slug && guides.some(item => item.slug === slug), slug);
    }
    if (guide.source) {
      const html = renderPublicHtml(template, `/blog/${guide.slug}`);
      assert.ok(html.includes(`href="${guide.source.url}"`), guide.slug);
      const data = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)![1]);
      assert.equal(data['@graph'][0].citation, guide.source.url);
    }
  }
  for (const topic of new Set(guides.map(guide => guide.category))) {
    assert.equal(blog.split(`aria-label="${topic}"`).length - 1, 1, topic);
  }
  const anchors = new Set(guides.flatMap(guide => guide.source ? [new URL(guide.source.url).hash] : []));
  for (const anchor of ['product-overview', 'lifecycle', 'engines', 'paper-analysis', 'literature-review', 'research-gap', 'academic-writing', 'proposal-thesis', 'professor-workspace', 'references', 'data-analysis', 'solutions', 'integrity', 'technology', 'interactive-demo', 'pricing', 'knowledge-center', 'faq']) {
    assert.ok(anchors.has(`#${anchor}`), anchor);
  }
});
