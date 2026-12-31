import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { existsSync } from 'node:fs';
import type { Server } from 'node:http';
import { resolve } from 'node:path';
import { createSiteServer } from '../../scripts/serve-site.mjs';
import { INDEXABLE_PAGES, PAGES, SITE, TOOL_PAGES } from '../../site/pages.mjs';

const SITE_DIR = resolve(process.cwd(), '_site');

let server: Server;
let baseUrl = '';

test.beforeAll(async () => {
  if (!existsSync(resolve(SITE_DIR, 'index.html'))) {
    throw new Error('Missing _site/index.html. Run "npm run build:site" before running E2E tests.');
  }
  server = createSiteServer(SITE_DIR);
  await new Promise<void>((resolveListen) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolveListen();
    });
  });
});

test.afterAll(async () => {
  await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
});

test('routes, trailing slashes, nested 404, sitemap.xml, and robots.txt match spec', async ({ page, request }) => {
  for (const entry of INDEXABLE_PAGES) {
    const res = await request.get(`${baseUrl}${entry.slug}`);
    expect(res.status(), `Status for ${entry.slug}`).toBe(200);
  }

  // Non-trailing-slash directory path redirects to trailing-slash URL
  const noSlashRes = await request.get(`${baseUrl}/salesforce-cron-expression`, { maxRedirects: 0 });
  expect(noSlashRes.status()).toBe(301);
  expect(noSlashRes.headers()['location']).toBe('/salesforce-cron-expression/');

  // Unknown nested URL returns 404 status with styled 404 page and root-relative assets working
  const resp404 = await page.goto(`${baseUrl}/unknown/nested/missing-page`);
  expect(resp404?.status()).toBe(404);
  await expect(page.locator('h1')).toHaveText("We couldn't find that page");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
  await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
  await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(0);
  await expect(page.locator('nav[aria-label="Breadcrumb"]')).toHaveCount(0);

  const logoLoaded = await page.locator('.site-brand img').evaluate((img: HTMLImageElement) => img.naturalWidth > 0);
  expect(logoLoaded).toBe(true);

  // sitemap.xml lists strictly the 4 canonical URLs
  const sitemapRes = await request.get(`${baseUrl}/sitemap.xml`);
  expect(sitemapRes.status()).toBe(200);
  const sitemapText = await sitemapRes.text();
  const locs = [...sitemapText.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  expect(locs).toEqual(INDEXABLE_PAGES.map((p) => `${SITE.origin}${p.slug}`));

  // robots.txt allows / and references sitemap.xml
  const robotsRes = await request.get(`${baseUrl}/robots.txt`);
  expect(robotsRes.status()).toBe(200);
  const robotsText = await robotsRes.text();
  expect(robotsText).toContain('User-agent: *');
  expect(robotsText).toContain('Allow: /');
  expect(robotsText).toContain(`Sitemap: ${SITE.origin}/sitemap.xml`);
});

test('SEO meta tags, Open Graph, Twitter cards, JSON-LD, and internal links match manifest on every indexable page', async ({
  page,
  request,
}) => {
  for (const entry of INDEXABLE_PAGES) {
    const canonical = `${SITE.origin}${entry.slug}`;
    await page.goto(`${baseUrl}${entry.slug}`);

    await expect(page).toHaveTitle(entry.title);
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('h1')).toHaveText(entry.h1);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', entry.description!);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', canonical);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'index,follow,max-image-preview:large');

    // Open Graph & Twitter
    await expect(page.locator('meta[property="og:type"]')).toHaveAttribute('content', 'website');
    await expect(page.locator('meta[property="og:site_name"]')).toHaveAttribute('content', SITE.orgName);
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', entry.title);
    await expect(page.locator('meta[property="og:description"]')).toHaveAttribute('content', entry.description!);
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', canonical);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', `${SITE.origin}${SITE.ogImagePath}`);
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image');
    await expect(page.locator('meta[name="twitter:title"]')).toHaveAttribute('content', entry.title);
    await expect(page.locator('meta[name="twitter:description"]')).toHaveAttribute('content', entry.description!);

    // JSON-LD matches visible breadcrumbs and page names
    const ldRaw = await page.locator('script[type="application/ld+json"]').textContent();
    expect(ldRaw).toBeTruthy();
    const ld = JSON.parse(ldRaw!);
    const graph = ld['@graph'] as Array<Record<string, unknown>>;
    expect(Array.isArray(graph)).toBe(true);

    const org = graph.find((n) => n['@type'] === 'Organization');
    expect(org?.['name']).toBe(SITE.orgName);

    const bc = graph.find((n) => n['@type'] === 'BreadcrumbList') as {
      itemListElement: Array<{ position: number; name: string; item: string }>;
    };
    const visibleCrumbs = await page.locator('nav[aria-label="Breadcrumb"] li').allTextContents();
    expect(bc.itemListElement.map((i) => i.name)).toEqual(visibleCrumbs.map((t) => t.trim()));

    if (entry.key === 'index') {
      const col = graph.find((n) => n['@type'] === 'CollectionPage');
      expect(col?.['name']).toBe(SITE.collectionName);
    } else {
      const app = graph.find((n) => n['@type'] === 'WebApplication');
      expect(app?.['name']).toBe(entry.h1);
      expect(app?.['url']).toBe(canonical);
    }

    // Verify all internal hrefs resolve with 200 and page links end with /
    const internalHrefs = await page.locator('a[href^="/"]').evaluateAll((els) =>
      els.map((el) => el.getAttribute('href') || '')
    );
    for (const href of internalHrefs) {
      expect(href.endsWith('/'), `Internal link ${href} on ${entry.slug} must use trailing slash`).toBe(true);
      const linkRes = await request.get(`${baseUrl}${href}`);
      expect(linkRes.status()).toBe(200);
    }
  }
});

test('query parameters and widget edits never alter clean canonical or og:url', async ({ page }) => {
  await page.goto(`${baseUrl}/salesforce-cron-expression/?cron.expr=0+0+8+%3F+*+MON-FRI`);
  const cronCanonical = `${SITE.origin}/salesforce-cron-expression/`;
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', cronCanonical);
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', cronCanonical);

  const cronInput = page.locator('#sf-cron input.sfc-mono').first();
  await cronInput.fill('0 30 14 1 * ?');
  await expect.poll(() => page.evaluate(() => location.search)).toContain('cron.expr=');
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', cronCanonical);
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', cronCanonical);

  await page.goto(`${baseUrl}/soql-date-literals/?dates.literal=THIS_MONTH`);
  const datesCanonical = `${SITE.origin}/soql-date-literals/`;
  const datesInput = page.locator('#sf-dates input.sfc-mono').first();
  await datesInput.fill('NEXT_N_DAYS:14');
  await expect.poll(() => page.evaluate(() => location.search)).toContain('dates.literal=');
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', datesCanonical);
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', datesCanonical);
});

test('pages render full copy, noscript fallbacks, collapsed mounts, and working navigation with JavaScript disabled', async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();

  for (const entry of PAGES) {
    const target = entry.key === '404' ? '/missing-nojs-page' : entry.slug;
    await page.goto(`${baseUrl}${target}`);
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('h1')).toHaveText(entry.h1);

    if (entry.widgetKey) {
      await expect(page.locator('.noscript')).toBeVisible();
      const mountHeight = await page.locator(`#${entry.widgetHostId}`).evaluate((el) => el.getBoundingClientRect().height);
      expect(mountHeight).toBe(0);
      await expect(page.locator('table.spec-table')).toBeVisible();
    }
  }

  // Navigate via link without JS
  await page.goto(`${baseUrl}/`);
  await page.locator('a.btn-sheet[href="/salesforce-cron-expression/"]').click();
  await expect(page.locator('h1')).toHaveText('Salesforce cron expression builder');

  await context.close();
});

test('widgets mount once with 2-font Plus Jakarta Sans workbench theme, zero attribution, zero third-party network, zero storage, and exact calculations at 1280px and 375px', async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const failedRequests: string[] = [];
  const externalRequests: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('requestfailed', (req) => failedRequests.push(`${req.url()} (${req.failure()?.errorText})`));
  page.on('request', (req) => {
    const url = req.url();
    if (!url.startsWith(baseUrl) && !url.startsWith('blob:') && !url.startsWith('data:')) {
      externalRequests.push(url);
    }
  });

  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 900 });

    for (const tool of TOOL_PAGES) {
      await page.goto(`${baseUrl}${tool.slug}`);
      const host = page.locator(`#${tool.widgetHostId}`);
      const root = host.locator('.sfc-root');
      await expect(root).toHaveCount(1);
      await expect(root).toBeVisible();

      // No "Built by C3G" attribution footer inside widget
      await expect(host.locator('.sfc-foot')).toHaveCount(0);
      await expect(host).not.toContainText('Built by');

      // Uses Plus Jakarta Sans font and crisp #FFFFFF workbench surface
      const computed = await host.locator('.sfc-c').first().evaluate((el) => {
        const cs = getComputedStyle(el);
        return { fontFamily: cs.fontFamily, bg: cs.backgroundColor };
      });
      expect(computed.fontFamily).toContain('Plus Jakarta Sans');
      expect(computed.bg).toBe('rgb(255, 255, 255)');

      if (tool.widgetKey === 'cron') {
        const inp = host.locator('input.sfc-mono').first();
        await inp.fill('0 0 9 15 * ? *');
        await expect(host).toContainText('9:00:00 AM');
        await expect(host).toContainText('on the 15th of every month');
      } else if (tool.widgetKey === 'id') {
        const inp = host.locator('input[type="text"]').first();
        await inp.fill('001Ab00000XyZ12');
        await expect(host).toContainText('001Ab00000XyZ12IAF');
        const loc = await page.evaluate(() => ({ search: location.search, hash: location.hash }));
        expect(loc).toEqual({ search: '', hash: '' });
      } else if (tool.widgetKey === 'dates') {
        const inp = host.locator('input.sfc-mono').first();
        await expect(inp).toHaveValue('LAST_N_DAYS:30');
      }

      const storageState = await page.evaluate(() => ({
        cookies: document.cookie,
        local: localStorage.length,
        session: sessionStorage.length,
      }));
      expect(storageState).toEqual({ cookies: '', local: 0, session: 0 });
    }
  }

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
  expect(failedRequests).toEqual([]);
  expect(externalRequests).toEqual([]);
});

test('zero horizontal overflow at 320/375/1280px, zero Axe WCAG 2.2 AA violations, keyboard navigation, and CLS < 0.05', async ({
  browser,
  page,
}) => {
  // 1. Cold-load CLS check across all indexable pages on both desktop (1280px) and mobile (375px)
  for (const width of [1280, 375]) {
    for (const entry of INDEXABLE_PAGES) {
      const clsCtx = await browser.newContext({ viewport: { width, height: 812 } });
      const clsPage = await clsCtx.newPage();
      await clsPage.addInitScript(() => {
        (window as unknown as { __cls: number }).__cls = 0;
        new PerformanceObserver((list) => {
          for (const item of list.getEntries() as Array<PerformanceEntry & { value?: number; hadRecentInput?: boolean }>) {
            if (!item.hadRecentInput && typeof item.value === 'number') {
              (window as unknown as { __cls: number }).__cls += item.value;
            }
          }
        }).observe({ type: 'layout-shift', buffered: true });
      });
      await clsPage.goto(`${baseUrl}${entry.slug}`, { waitUntil: 'networkidle' });
      await clsPage.waitForTimeout(150);
      const cls = await clsPage.evaluate(() => (window as unknown as { __cls: number }).__cls || 0);
      expect(cls, `CLS on ${entry.slug} at ${width}px`).toBeLessThan(0.05);
      await clsCtx.close();
    }
  }

  // 2. Responsive horizontal overflow check at 320px, 375px, 390x844, 1280px, and 1920px across all pages
  for (const [width, height] of [[320, 812], [375, 812], [390, 844], [1280, 800], [1920, 1080]] as const) {
    await page.setViewportSize({ width, height });
    for (const entry of PAGES) {
      const target = entry.key === '404' ? '/missing-responsive-check' : entry.slug;
      await page.goto(`${baseUrl}${target}`);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `Horizontal overflow on ${target} at ${width}px`).toBeLessThanOrEqual(0);
    }
  }

  // 2b. Carrd header parity & Gemini Frontend Design checks across 1280x800 (<=1680px) and 1920x1080 (>1680px)
  for (const [vpWidth, expectedContainer] of [[1280, 1080], [1920, 1440]] as const) {
    await page.setViewportSize({ width: vpWidth, height: 800 });
    for (const entry of INDEXABLE_PAGES) {
      await page.goto(`${baseUrl}${entry.slug}`);

      const navStats = await page.evaluate(() => {
        const header = document.querySelector('.site-header') as HTMLElement;
        const headerInner = document.querySelector('.header-inner') as HTMLElement;
        const brand = document.querySelector('.site-brand') as HTMLElement;
        const links = [...document.querySelectorAll('.site-nav a')] as HTMLAnchorElement[];
        const hRect = header.getBoundingClientRect();
        const bRect = brand.getBoundingClientRect();
        const bCenter = bRect.top + bRect.height / 2;
        const maxLinkDelta = Math.max(...links.map((l) => {
          const r = l.getBoundingClientRect();
          return Math.abs(r.top + r.height / 2 - bCenter);
        }));
        const heroSeam = document.body.dataset.format === 'hero'
          ? Math.abs((document.querySelector('.hero-stage') as HTMLElement).getBoundingClientRect().top - hRect.bottom)
          : 0;
        return {
          headerTop: hRect.top,
          headerBg: getComputedStyle(header).backgroundColor,
          containerWidth: Math.round(headerInner.getBoundingClientRect().width),
          brandText: brand.textContent?.trim(),
          brandHref: brand.getAttribute('href'),
          brandSize: parseFloat(getComputedStyle(brand).fontSize),
          linkLabels: links.map((l) => l.textContent?.trim()),
          linkHrefs: links.map((l) => l.getAttribute('href')),
          linkSize: parseFloat(getComputedStyle(links[0]).fontSize),
          maxLinkDelta,
          heroSeam,
        };
      });
      expect(navStats.headerTop).toBe(0);
      expect(navStats.headerBg).toBe('rgb(10, 30, 56)');
      expect(navStats.containerWidth).toBe(expectedContainer);
      expect(navStats.brandText).toBe('Caffeinated Cloud');
      expect(navStats.brandHref).toBe(SITE.mainSiteUrl);
      expect(navStats.linkLabels).toEqual(['Services', 'Approach', 'Tools', 'Contact']);
      expect(navStats.linkHrefs).toEqual([
        `${SITE.mainSiteUrl}#services`,
        `${SITE.mainSiteUrl}#approach`,
        '/',
        SITE.contactUrl,
      ]);
      expect(navStats.brandSize).toBeGreaterThan(navStats.linkSize);
      expect(navStats.maxLinkDelta).toBeLessThanOrEqual(4);
      expect(navStats.heroSeam).toBeLessThanOrEqual(1);

      if (vpWidth === 1280) {
        const tinyAboveFold = await page.evaluate(() => {
          const offenders: string[] = [];
          const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          let node: Node | null;
          while ((node = walker.nextNode())) {
            if (!node.nodeValue || !node.nodeValue.trim()) continue;
            const el = node.parentElement;
            if (!el || el.closest('.sr-only, .sfc-sr, script, style, noscript')) continue;
            const cs = getComputedStyle(el);
            if (cs.display === 'none' || cs.visibility === 'hidden') continue;
            const rect = el.getBoundingClientRect();
            if (rect.width === 0 || rect.height === 0 || rect.top >= 800 || rect.bottom <= 0) continue;
            const px = parseFloat(cs.fontSize);
            if (px < 12.95) {
              offenders.push(`${el.tagName}.${el.className}="${node.nodeValue.trim().slice(0, 24)}" (${px}px)`);
            }
          }
          return offenders;
        });
        expect(tinyAboveFold, `Text < 13px above fold on ${entry.slug}`).toEqual([]);
      }
    }
  }

  // 3. Axe WCAG 2.2 AA + heading-order audit across all pages (including post-interaction widget states)
  await page.setViewportSize({ width: 1280, height: 900 });
  for (const entry of PAGES) {
    const target = entry.key === '404' ? '/missing-axe-check' : entry.slug;
    await page.goto(`${baseUrl}${target}`);

    if (entry.widgetKey === 'id') {
      await page.locator('#sf-id input[type="text"]').first().fill('001Ab00000XyZ12');
    }
    if (entry.widgetKey) {
      await page.locator(`#${entry.widgetHostId} details.sfc-ref > summary`).click();
    }

    const axeRes = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .withRules(['heading-order'])
      .analyze();
    expect(axeRes.violations, `Axe violations on ${target}`).toEqual([]);
  }

  // 4. Keyboard-only Tab navigation reaches skip link, header nav, widget, and CTA
  await page.goto(`${baseUrl}/salesforce-cron-expression/`);
  const visitedLandmarks = { skip: false, header: false, widget: false, cta: false };

  for (let step = 0; step < 90; step++) {
    await page.keyboard.press('Tab');
    const hit = await page.evaluate(() => {
      const a = document.activeElement as HTMLElement | null;
      if (!a) return '';
      if (a.classList.contains('skip-link')) return 'skip';
      if (a.closest('.site-header')) return 'header';
      if (a.closest('.tool-mount')) return 'widget';
      if (a.closest('.cta-stage')) return 'cta';
      return '';
    });
    if (hit === 'skip') visitedLandmarks.skip = true;
    if (hit === 'header') visitedLandmarks.header = true;
    if (hit === 'widget') visitedLandmarks.widget = true;
    if (hit === 'cta') {
      visitedLandmarks.cta = true;
      break;
    }
  }

  expect(visitedLandmarks).toEqual({ skip: true, header: true, widget: true, cta: true });
});
