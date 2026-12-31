import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import * as esbuild from 'esbuild';
import { INDEXABLE_PAGES, PAGES, SITE, TOOL_PAGES } from '../site/pages.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const siteSrcDir = resolve(root, 'site');
const outDir = resolve(root, '_site');

function sha256Short(bufOrStr, len = 10) {
  return createHash('sha256').update(bufOrStr).digest('hex').slice(0, len);
}

function escHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderTemplate(template, slots, label) {
  const rendered = template.replace(/\{\{([A-Za-z0-9_]+)\}\}/g, (_match, key) => {
    if (!(key in slots)) {
      throw new Error(`Unknown placeholder {{${key}}} in ${label}`);
    }
    return String(slots[key]);
  });
  if (/\{\{/.test(rendered)) {
    throw new Error(`Unresolved placeholder syntax remaining in ${label}`);
  }
  return rendered;
}

function canonicalUrl(slug) {
  if (!slug.startsWith('/') || (!slug.endsWith('/') && slug !== '/404.html')) {
    throw new Error(`Invalid page slug "${slug}"`);
  }
  return `${SITE.origin}${slug}`;
}

function renderToolSheet(toolPage) {
  return [
    `      <div class="tool-sheet" data-world="${escHtml(toolPage.key)}">`,
    `        <h3>${escHtml(toolPage.cardTitle)}</h3>`,
    `        <p>${toolPage.cardDescriptionHtml}</p>`,
    `        <a class="btn btn-sheet" href="${escHtml(toolPage.slug)}">${escHtml(toolPage.cardLinkLabel)}</a>`,
    '      </div>',
  ].join('\n');
}

function renderHeaderNav(currentPage) {
  const items = [
    {
      label: 'Services',
      href: `${SITE.mainSiteUrl}#services`,
      current: false,
      activeSection: false,
    },
    {
      label: 'Approach',
      href: `${SITE.mainSiteUrl}#approach`,
      current: false,
      activeSection: false,
    },
    {
      label: 'Tools',
      href: '/',
      current: currentPage.key === 'index',
      activeSection: currentPage.key !== '404',
    },
    {
      label: 'Contact',
      href: SITE.contactUrl,
      current: false,
      activeSection: false,
    },
  ];
  return items
    .map((item) => {
      const aria = item.current ? ' aria-current="page"' : '';
      const activeAttr = item.activeSection ? ' data-active="true"' : '';
      return `        <a href="${escHtml(item.href)}"${aria}${activeAttr}>${escHtml(item.label)}</a>`;
    })
    .join('\n');
}

function renderBreadcrumbs(page, bottom = false) {
  if (!page.indexable) return '';
  const items =
    page.key === 'index'
      ? [
          `<li><a href="${escHtml(SITE.mainSiteUrl)}">${escHtml(SITE.orgShortName)}</a></li>`,
          `<li><span aria-current="page">${escHtml(page.breadcrumbName)}</span></li>`,
        ]
      : [
          `<li><a href="${escHtml(SITE.mainSiteUrl)}">${escHtml(SITE.orgShortName)}</a></li>`,
          `<li><a href="/">Salesforce tools</a></li>`,
          `<li><span aria-current="page">${escHtml(page.breadcrumbName)}</span></li>`,
        ];
  const cls = bottom ? 'breadcrumb breadcrumb-bottom' : 'breadcrumb';
  return `<nav class="${cls}" aria-label="Breadcrumb"><ol>${items.join('')}</ol></nav>`;
}

function renderOpening(page) {
  if (page.key === 'index') {
    return [
      '    <section class="hero-stage">',
      '      <div class="container">',
      `        <h1>${escHtml(page.h1)}</h1>`,
      `        <p class="hero-sub">${page.introHtml}</p>`,
      '      </div>',
      '    </section>',
    ].join('\n');
  }

  const crumbHtml = page.indexable ? `\n      ${renderBreadcrumbs(page, false)}` : '';
  const actionsHtml =
    page.key === '404'
      ? '\n      <div class="workspace-actions"><a class="btn btn-primary" href="/">View all Salesforce tools</a></div>'
      : '';

  return [
    '    <div class="container workspace-head">' + crumbHtml,
    `      <h1>${escHtml(page.h1)}</h1>`,
    `      <p class="workspace-intro">${page.introHtml}</p>${actionsHtml}`,
    '    </div>',
  ].join('\n');
}

function renderToolSection(page) {
  return [
    '<section class="tool" aria-labelledby="tool-heading">',
    `  <h2 id="tool-heading" class="sr-only">${escHtml(page.toolHeading)}</h2>`,
    `  <noscript><style>.tool-mount{min-height:0!important}</style><div class="noscript"><p>${page.noscriptHtml}</p></div></noscript>`,
    `  <div id="${escHtml(page.widgetHostId)}" class="tool-mount" data-sfc-tool="${escHtml(page.widgetKey)}" data-attribution="none"></div>`,
    '</section>',
  ].join('\n');
}

function renderRelatedTools(page) {
  const siblings = TOOL_PAGES.filter((t) => t.key !== page.key);
  return [
    '<section class="section-block section-ruled" aria-labelledby="related-heading">',
    '  <div class="container">',
    `    <h2 id="related-heading">${escHtml(SITE.relatedHeading)}</h2>`,
    '    <div class="sheet-grid grid-2">',
    siblings.map(renderToolSheet).join('\n'),
    '    </div>',
    '  </div>',
    '</section>',
  ].join('\n');
}

function renderCtaSection(page) {
  if (!page.ctaText) return '';
  return [
    '    <section class="cta-stage" aria-labelledby="cta-heading">',
    '      <div class="container">',
    '        <div class="cta-card">',
    `          <h2 id="cta-heading">${escHtml(page.ctaText)}</h2>`,
    `          <a class="btn btn-cta" href="${escHtml(SITE.contactUrl)}">${escHtml(SITE.ctaButtonLabel)}</a>`,
    '        </div>',
    '      </div>',
    '    </section>',
  ].join('\n');
}

function renderHeadMeta(page) {
  if (!page.indexable) {
    return '  <meta name="robots" content="noindex">';
  }
  const canonical = canonicalUrl(page.slug);
  const ogImageUrl = `${SITE.origin}${SITE.ogImagePath}`;
  return [
    `  <meta name="description" content="${escHtml(page.description)}">`,
    `  <link rel="canonical" href="${escHtml(canonical)}">`,
    '  <meta name="robots" content="index,follow,max-image-preview:large">',
    '  <meta property="og:type" content="website">',
    `  <meta property="og:site_name" content="${escHtml(SITE.orgName)}">`,
    '  <meta property="og:locale" content="en_US">',
    `  <meta property="og:title" content="${escHtml(page.title)}">`,
    `  <meta property="og:description" content="${escHtml(page.description)}">`,
    `  <meta property="og:url" content="${escHtml(canonical)}">`,
    `  <meta property="og:image" content="${escHtml(ogImageUrl)}">`,
    '  <meta property="og:image:type" content="image/jpeg">',
    '  <meta property="og:image:width" content="1200">',
    '  <meta property="og:image:height" content="630">',
    `  <meta property="og:image:alt" content="${escHtml(SITE.ogImageAlt)}">`,
    '  <meta name="twitter:card" content="summary_large_image">',
    `  <meta name="twitter:title" content="${escHtml(page.title)}">`,
    `  <meta name="twitter:description" content="${escHtml(page.description)}">`,
    `  <meta name="twitter:image" content="${escHtml(ogImageUrl)}">`,
    `  <meta name="twitter:image:alt" content="${escHtml(SITE.ogImageAlt)}">`,
  ].join('\n');
}

function buildJsonLd(page) {
  if (!page.indexable) return '';
  const orgId = `${SITE.mainSiteUrl}#organization`;
  const canonical = canonicalUrl(page.slug);
  const orgNode = {
    '@type': 'Organization',
    '@id': orgId,
    name: SITE.orgName,
    alternateName: SITE.orgShortName,
    url: SITE.mainSiteUrl,
    logo: `${SITE.origin}${SITE.orgLogoPath}`,
  };

  const graph = [orgNode];

  if (page.key === 'index') {
    graph.push({
      '@type': 'CollectionPage',
      '@id': `${canonical}#collection`,
      name: SITE.collectionName,
      url: canonical,
      description: page.description,
      inLanguage: 'en',
      publisher: { '@id': orgId },
      mainEntity: {
        '@type': 'ItemList',
        itemListElement: TOOL_PAGES.map((tool, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: tool.h1,
          url: canonicalUrl(tool.slug),
        })),
      },
    });
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: SITE.orgShortName, item: SITE.mainSiteUrl },
        { '@type': 'ListItem', position: 2, name: page.breadcrumbName, item: canonical },
      ],
    });
  } else {
    graph.push({
      '@type': 'WebApplication',
      '@id': `${canonical}#app`,
      name: page.h1,
      url: canonical,
      description: page.description,
      applicationCategory: 'DeveloperApplication',
      operatingSystem: 'Any',
      browserRequirements: 'Requires JavaScript',
      inLanguage: 'en',
      isAccessibleForFree: true,
      image: `${SITE.origin}${SITE.ogImagePath}`,
      offers: {
        '@type': 'Offer',
        price: 0,
        priceCurrency: 'USD',
      },
      publisher: { '@id': orgId },
    });
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: SITE.orgShortName, item: SITE.mainSiteUrl },
        { '@type': 'ListItem', position: 2, name: 'Salesforce tools', item: `${SITE.origin}/` },
        { '@type': 'ListItem', position: 3, name: page.breadcrumbName, item: canonical },
      ],
    });
  }

  const payload = {
    '@context': 'https://schema.org',
    '@graph': graph,
  };
  const serialized = JSON.stringify(payload).replace(/</g, '\\u003c');
  return `  <script type="application/ld+json">${serialized}</script>`;
}

function walkRelFiles(dir, base = dir, acc = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) walkRelFiles(full, base, acc);
    else acc.push(relative(base, full).split('\\').join('/'));
  }
  return acc.sort();
}

// 1. Clean _site/ only
rmSync(outDir, { recursive: true, force: true });
mkdirSync(join(outDir, 'assets', 'js'), { recursive: true });
mkdirSync(join(outDir, 'assets', 'images'), { recursive: true });
mkdirSync(join(outDir, 'assets', 'fonts'), { recursive: true });

const allowlist = new Set();

// 2. Validate & minify site.css (enforce explicit transitions & 2-font cap)
const rawSiteCss = readFileSync(join(siteSrcDir, 'assets', 'site.css'), 'utf8');
if (/transition\s*:\s*all\b/i.test(rawSiteCss)) {
  throw new Error('Disallowed "transition: all" found in site/assets/site.css');
}
const woffFamilies = new Set(
  [...rawSiteCss.matchAll(/@font-face\s*\{([^}]*)\}/g)]
    .filter((m) => m[1].includes('.woff2'))
    .map((m) => (m[1].match(/font-family:\s*"([^"]+)"/) || [])[1])
    .filter(Boolean)
);
if (woffFamilies.size > 2) {
  throw new Error(`Expected at most 2 web font families in site.css, found ${woffFamilies.size}: ${[...woffFamilies].join(', ')}`);
}

const minSiteCssRes = await esbuild.transform(rawSiteCss, { loader: 'css', minify: true });
const minSiteCss = minSiteCssRes.code.trim();
const siteCssHash = sha256Short(minSiteCss);
const siteCssRel = `assets/site.${siteCssHash}.css`;
writeFileSync(join(outDir, siteCssRel), minSiteCss, 'utf8');
allowlist.add(siteCssRel);

// 3. Copy & hash individual widget bundles (strip sourceMappingURL from deployed copy only)
const widgetScriptPaths = new Map();
const widgetBudgetsGzip = { cron: 18_000, id: 11_000, dates: 13_500 };

for (const tool of TOOL_PAGES) {
  const bundleSrc = resolve(root, tool.bundle);
  if (!existsSync(bundleSrc)) {
    throw new Error(`Missing built widget bundle ${tool.bundle}. Run "npm run build" before "npm run build:site".`);
  }
  const rawJs = readFileSync(bundleSrc, 'utf8');
  const cleanJs = rawJs.replace(/\r?\n?\/\/# sourceMappingURL=.*$/m, '').trimEnd() + '\n';
  if (cleanJs.includes('sourceMappingURL')) {
    throw new Error(`Failed to strip sourceMappingURL from deployed copy of ${tool.bundle}`);
  }
  const hash = sha256Short(cleanJs);
  const relJs = `assets/js/${tool.widgetKey}.${hash}.min.js`;
  writeFileSync(join(outDir, relJs), cleanJs, 'utf8');
  widgetScriptPaths.set(tool.key, `/${relJs}`);
  allowlist.add(relJs);
}

// 4. Copy root favicons, images, and 2-family WOFF2 + OFL files
const rootFiles = ['favicon-48.png', 'favicon-512.png', 'apple-touch-icon.png', 'favicon.ico'];
for (const file of rootFiles) {
  copyFileSync(join(siteSrcDir, 'assets', 'root', file), join(outDir, file));
  allowlist.add(file);
}

const imageFiles = [
  'c3g-logo-mark-96.png',
  'c3g-logo-lockup-on-dark.png',
  'og-image-1200x630.jpg',
];
for (const file of imageFiles) {
  const relImg = `assets/images/${file}`;
  copyFileSync(join(siteSrcDir, 'assets', 'images', file), join(outDir, relImg));
  allowlist.add(relImg);
}

const fontFiles = [
  'plus-jakarta-sans-latin-400.woff2',
  'plus-jakarta-sans-latin-500.woff2',
  'plus-jakarta-sans-latin-600.woff2',
  'plus-jakarta-sans-latin-700.woff2',
  'plus-jakarta-sans-latin-800.woff2',
  'ibm-plex-mono-latin-400.woff2',
  'ibm-plex-mono-latin-500.woff2',
  'OFL-Plus-Jakarta-Sans.txt',
  'OFL-IBM-Plex-Mono.txt',
];
for (const file of fontFiles) {
  const relFont = `assets/fonts/${file}`;
  copyFileSync(join(siteSrcDir, 'assets', 'fonts', file), join(outDir, relFont));
  allowlist.add(relFont);
}

// 5. Render HTML pages
const layoutTpl = readFileSync(join(siteSrcDir, 'layout.html'), 'utf8');
const allToolCardsHtml = TOOL_PAGES.map(renderToolSheet).join('\n');

for (const page of PAGES) {
  const pageTpl = readFileSync(join(siteSrcDir, 'pages', page.template), 'utf8');
  const pageSlots = {};
  if (page.key === 'index' || page.key === '404') {
    pageSlots.toolCardsHtml = allToolCardsHtml;
  }
  if (page.widgetKey) {
    pageSlots.toolSectionHtml = renderToolSection(page);
    pageSlots.relatedToolsHtml = renderRelatedTools(page);
  }
  const mainContentHtml = renderTemplate(pageTpl, pageSlots, `site/pages/${page.template}`);

  const scriptSrc = widgetScriptPaths.get(page.key);
  const widgetScriptHtml = scriptSrc ? `\n  <script src="${escHtml(scriptSrc)}" defer></script>` : '';
  const themeKey = page.widgetKey ? page.key : 'home';
  const pageFormat = page.key === 'index' ? 'hero' : 'workspace';
  const bottomBreadcrumbHtml =
    page.key === 'index' ? `\n    <div class="container">${renderBreadcrumbs(page, true)}</div>` : '';

  const html = renderTemplate(
    layoutTpl,
    {
      title: escHtml(page.title),
      headMetaHtml: renderHeadMeta(page),
      siteCssHref: escHtml(`/${siteCssRel}`),
      jsonLdHtml: buildJsonLd(page),
      themeKey: escHtml(themeKey),
      pageFormat: escHtml(pageFormat),
      headerLogoPath: escHtml(SITE.headerLogoPath),
      brandWordmark: escHtml(SITE.brandWordmark),
      headerNavHtml: renderHeaderNav(page),
      openingHtml: renderOpening(page),
      mainContentHtml,
      ctaSectionHtml: renderCtaSection(page),
      bottomBreadcrumbHtml,
      footerCopyright: escHtml(SITE.footerCopyright),
      mainSiteUrl: escHtml(SITE.mainSiteUrl),
      servicesUrl: escHtml(`${SITE.mainSiteUrl}#services`),
      contactUrl: escHtml(SITE.contactUrl),
      repoUrl: escHtml(SITE.repoUrl),
      footerNote: escHtml(SITE.footerNote),
      widgetScriptHtml,
    },
    `layout(${page.key})`
  );

  const destFile = join(outDir, page.outFile);
  mkdirSync(dirname(destFile), { recursive: true });
  writeFileSync(destFile, html, 'utf8');
  allowlist.add(page.outFile);
}

// 6. Generate sitemap.xml and robots.txt
const sitemapEntries = INDEXABLE_PAGES.map(
  (p) =>
    `  <url>\n    <loc>${escHtml(canonicalUrl(p.slug))}</loc>\n    <lastmod>${escHtml(p.lastmod)}</lastmod>\n  </url>`
).join('\n');

const sitemapXml = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  sitemapEntries,
  '</urlset>',
  '',
].join('\n');
writeFileSync(join(outDir, 'sitemap.xml'), sitemapXml, 'utf8');
allowlist.add('sitemap.xml');

const robotsTxt = `User-agent: *\nAllow: /\n\nSitemap: ${SITE.origin}/sitemap.xml\n`;
writeFileSync(join(outDir, 'robots.txt'), robotsTxt, 'utf8');
allowlist.add('robots.txt');

// 7. Post-build static verification (allowlist, budgets, SEO, JSON-LD, links, copy hygiene)
const actualFiles = walkRelFiles(outDir);
const expectedFiles = [...allowlist].sort();
if (JSON.stringify(actualFiles) !== JSON.stringify(expectedFiles)) {
  throw new Error(
    `Allowlist mismatch in _site/.\nExpected (${expectedFiles.length}): ${expectedFiles.join(', ')}\nActual (${actualFiles.length}): ${actualFiles.join(', ')}`
  );
}

const cssGzBytes = gzipSync(readFileSync(join(outDir, siteCssRel)), { level: 9 }).byteLength;
if (cssGzBytes > 20_000) {
  throw new Error(`Site CSS gzipped size ${cssGzBytes} B exceeds 20,000 B budget.`);
}
const headerLogoBytes = statSync(join(outDir, 'assets/images/c3g-logo-mark-96.png')).size;
if (headerLogoBytes > 20_000) {
  throw new Error(`Header logo ${headerLogoBytes} B exceeds 20,000 B budget.`);
}
for (const tool of TOOL_PAGES) {
  const relJs = widgetScriptPaths.get(tool.key).slice(1);
  const gzBytes = gzipSync(readFileSync(join(outDir, relJs)), { level: 9 }).byteLength;
  const maxGz = widgetBudgetsGzip[tool.widgetKey];
  if (gzBytes > maxGz) {
    throw new Error(`Deployed widget ${relJs} gzipped size ${gzBytes} B exceeds ${maxGz} B budget.`);
  }
}

const seenTitles = new Set();
const seenDescriptions = new Set();
const approvedExternalPrefixes = [
  SITE.mainSiteUrl,
  SITE.repoUrl,
  `${SITE.origin}/`,
  'https://schema.org',
];

function assertResolvableRootPath(urlPath, sourceFile) {
  const [pathname, hash] = urlPath.split('#');
  if (pathname) {
    if (!pathname.startsWith('/')) {
      throw new Error(`Non-root-relative path "${urlPath}" in ${sourceFile}`);
    }
    const cleanRel = posix.normalize(pathname).replace(/^\/+/, '');
    const candidate = pathname.endsWith('/') ? join(outDir, cleanRel, 'index.html') : join(outDir, cleanRel);
    if (!existsSync(candidate) || statSync(candidate).isDirectory()) {
      throw new Error(`Broken internal reference "${urlPath}" in ${sourceFile}`);
    }
    if (!posix.extname(pathname) && !pathname.endsWith('/')) {
      throw new Error(`Internal page link "${urlPath}" in ${sourceFile} must end with a trailing slash`);
    }
  }
  return hash || null;
}

for (const page of PAGES) {
  const html = readFileSync(join(outDir, page.outFile), 'utf8');

  if (/\u2014|&mdash;| \u2013 | &ndash; /.test(html)) {
    throw new Error(`Em-dash or spaced en-dash found in generated HTML ${page.outFile}`);
  }

  if (seenTitles.has(page.title)) throw new Error(`Duplicate page title "${page.title}"`);
  seenTitles.add(page.title);

  const h1Matches = html.match(/<h1\b/gi) ?? [];
  if (h1Matches.length !== 1) {
    throw new Error(`Expected exactly 1 <h1> in ${page.outFile}, found ${h1Matches.length}`);
  }

  const idsInDoc = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));

  if (page.indexable) {
    if (seenDescriptions.has(page.description)) {
      throw new Error(`Duplicate meta description on ${page.key}`);
    }
    seenDescriptions.add(page.description);

    const expectedCanonical = canonicalUrl(page.slug);
    if (!html.includes(`<link rel="canonical" href="${expectedCanonical}">`)) {
      throw new Error(`Missing or mismatched canonical in ${page.outFile}`);
    }
    if (!html.includes(`<meta property="og:url" content="${expectedCanonical}">`)) {
      throw new Error(`Missing or mismatched og:url in ${page.outFile}`);
    }

    const ldMatches = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    if (ldMatches.length !== 1) {
      throw new Error(`Expected 1 JSON-LD script in ${page.outFile}, found ${ldMatches.length}`);
    }
    const parsedLd = JSON.parse(ldMatches[0][1]);
    const types = (parsedLd['@graph'] ?? []).map((n) => n['@type']);
    if (!types.includes('Organization') || !types.includes('BreadcrumbList')) {
      throw new Error(`Missing required JSON-LD types in ${page.outFile}`);
    }
    if (types.includes('FAQPage') || types.includes('HowTo')) {
      throw new Error(`Disallowed FAQPage/HowTo JSON-LD present in ${page.outFile}`);
    }
  } else {
    if (!html.includes('<meta name="robots" content="noindex">')) {
      throw new Error(`404 page ${page.outFile} must have noindex robots tag`);
    }
    if (html.includes('rel="canonical"') || html.includes('application/ld+json')) {
      throw new Error(`404 page ${page.outFile} must not include canonical or JSON-LD`);
    }
  }

  for (const match of html.matchAll(/\b(?:href|src)="([^"]+)"/g)) {
    const ref = match[1];
    if (ref.startsWith('#')) {
      const frag = ref.slice(1);
      if (!idsInDoc.has(frag)) {
        throw new Error(`Broken fragment "${ref}" in ${page.outFile}`);
      }
    } else if (ref.startsWith('/')) {
      const frag = assertResolvableRootPath(ref, page.outFile);
      if (frag) {
        const targetPath = ref.split('#')[0];
        const targetFile = targetPath.endsWith('/')
          ? join(outDir, targetPath.slice(1), 'index.html')
          : join(outDir, targetPath.slice(1));
        const targetHtml = readFileSync(targetFile, 'utf8');
        if (!new RegExp(`\\bid="${frag}"`).test(targetHtml)) {
          throw new Error(`Broken cross-page fragment "${ref}" in ${page.outFile}`);
        }
      }
    } else if (/^https?:\/\//i.test(ref)) {
      if (!approvedExternalPrefixes.some((prefix) => ref === prefix || ref.startsWith(prefix))) {
        throw new Error(`Unapproved external URL "${ref}" in ${page.outFile}`);
      }
    } else {
      throw new Error(`Unexpected relative or non-HTTPS URL "${ref}" in ${page.outFile}`);
    }
  }
}

console.log(
  `Built C3G Tools static site into _site/ (${actualFiles.length} allowlisted files, CSS ${(cssGzBytes / 1000).toFixed(2)} KB gzip)`
);
