import { renderToString } from 'react-dom/server';
import { PublicPage } from './PublicPages';
import { guides, pageMeta } from './content';

export const ORIGIN_PLACEHOLDER = '__PUBLIC_SITE_ORIGIN__';
export function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]!));
}
export function renderPublicHtml(template: string, path: string) {
  const meta = pageMeta[path];
  if (!meta) throw new Error(`Unknown public page: ${path}`);
  const title = `${meta.title} | چت آرتیکل`;
  const canonical = `${ORIGIN_PLACEHOLDER}${path}`;
  const guide = guides.find(item => path === `/blog/${item.slug}`);
  const breadcrumbs = [
    { '@type': 'ListItem', position: 1, name: 'صفحه نخست', item: `${ORIGIN_PLACEHOLDER}/` },
    ...(guide ? [{ '@type': 'ListItem', position: 2, name: 'وبلاگ', item: `${ORIGIN_PLACEHOLDER}/blog` }] : []),
    { '@type': 'ListItem', position: guide ? 3 : 2, name: meta.title, item: canonical },
  ];
  const structuredData = {
    '@context': 'https://schema.org', '@graph': [
      { '@type': guide ? 'Article' : 'WebPage', '@id': `${canonical}#page`, url: canonical, name: meta.title, ...(guide ? { headline: meta.title, author: { '@type': 'Organization', name: 'چت آرتیکل' }, articleSection: guide.category, mainEntityOfPage: canonical, ...(guide.source ? { citation: guide.source.url, isBasedOn: guide.source.url } : {}) } : {}), description: meta.description, inLanguage: 'fa-IR' },
      { '@type': 'BreadcrumbList', itemListElement: breadcrumbs },
    ],
  };
  return template
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(title)}</title>`)
    .replace(/<meta\s+(?:name="description"|property="og:(?:title|description|type)")[^>]*>/g, '')
    .replace('</head>', `<meta name="description" content="${escapeHtml(meta.description)}"/>
      <link rel="canonical" href="${canonical}"/>
      <meta property="og:locale" content="fa_IR"/>
      <meta property="og:title" content="${escapeHtml(title)}"/>
      <meta property="og:description" content="${escapeHtml(meta.description)}"/>
      <meta property="og:type" content="${guide ? 'article' : 'website'}"/>
      <meta property="og:url" content="${canonical}"/>
      <meta name="twitter:title" content="${escapeHtml(title)}"/>
      <meta name="twitter:description" content="${escapeHtml(meta.description)}"/>
      <script type="application/ld+json">${JSON.stringify(structuredData).replace(/</g, '\\u003c')}</script>
    </head>`)
    .replace('<div id="root"></div>', `<div id="root">${renderToString(<PublicPage path={path}/>)}</div>`);
}
