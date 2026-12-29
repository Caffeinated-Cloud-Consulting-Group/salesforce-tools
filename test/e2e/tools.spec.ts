import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { createServer, type Server } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';

const ROOT = resolve(process.cwd());

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

let server: Server;
let baseUrl = '';

test.beforeAll(async () => {
  server = createServer((req, res) => {
    const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
    const safePath = normalize(reqUrl.pathname).replace(/^(\.\.[/\\])+/, '');
    const fullPath = join(ROOT, safePath === '/' ? 'demo/index.html' : safePath);
    if (!fullPath.startsWith(ROOT) || !existsSync(fullPath)) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const ext = extname(fullPath);
    res.writeHead(200, { 'Content-Type': MIME[ext] ?? 'application/octet-stream' });
    res.end(readFileSync(fullPath));
  });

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

test('demo host renders normalized full-width reference drawers and passes WCAG 2.2 AA across themes (closed and expanded)', async ({
  page,
}) => {
  const externalUrls: string[] = [];
  page.on('request', (req) => {
    const url = req.url();
    if (!url.startsWith(baseUrl) && !url.startsWith('blob:') && !url.startsWith('data:')) {
      externalUrls.push(url);
    }
  });

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${baseUrl}/demo/index.html`);

  for (const hostId of ['#sf-cron', '#sf-id', '#sf-dates']) {
    const root = page.locator(`${hostId} .sfc-root`);
    await expect(root).toBeVisible();

    // Every tool has exactly one normalized full-width bottom reference accordion, closed by default
    const allDetails = page.locator(`${hostId} details`);
    await expect(allDetails).toHaveCount(1);
    const refDrawer = page.locator(`${hostId} details.sfc-ref`);
    await expect(refDrawer).toBeVisible();
    await expect(refDrawer).not.toHaveAttribute('open', '');

    const rootBox = await root.boundingBox();
    const refBox = await refDrawer.boundingBox();
    expect(rootBox).not.toBeNull();
    expect(refBox).not.toBeNull();
    expect(Math.abs(refBox!.width - rootBox!.width)).toBeLessThanOrEqual(2);
  }

  // Populate ID converter so single-result breakdown table is also audited by axe
  await page.locator('#sf-id input[type="text"]').fill('001Ab00000XyZ12');
  await expect(page.locator('#sf-id')).toContainText('001Ab00000XyZ12IAF');

  // WCAG 2.2 AA scan in default Crema Light theme (accordions closed)
  const lightClosedAxe = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(lightClosedAxe.violations).toEqual([]);

  // Expand all three bottom reference drawers and verify official Salesforce doc links
  for (const hostId of ['#sf-cron', '#sf-id', '#sf-dates']) {
    await page.locator(`${hostId} details.sfc-ref > summary`).click();
    await expect(page.locator(`${hostId} details.sfc-ref`)).toHaveAttribute('open', '');
    const sfLinks = page.locator(`${hostId} details.sfc-ref a.sfc-doc-link[href*="salesforce.com"]`);
    expect(await sfLinks.count()).toBeGreaterThanOrEqual(2);
    await expect(sfLinks.first()).toBeVisible();
  }

  // WCAG 2.2 AA scan in Crema Light theme (accordions open)
  const lightOpenAxe = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(lightOpenAxe.violations).toEqual([]);

  // Switch to Espresso Dark theme and re-run WCAG 2.2 AA scan
  await page.locator('[data-set-theme="dark"]').click();
  const darkAxe = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(darkAxe.violations).toEqual([]);

  // Switch to Roast Accent theme and re-run WCAG 2.2 AA scan
  await page.locator('[data-set-theme="roast"]').click();
  const roastAxe = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(roastAxe.violations).toEqual([]);

  expect(externalUrls).toEqual([]);
});

test('cron 1-2-1-1 layout renders full-width presets/snippets, equal-height 2-col cards, and 0px shift across all 7 tabs', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${baseUrl}/demo/index.html`);

  const cronRoot = page.locator('#sf-cron .sfc-root');
  const presetsCard = page.locator('#sf-cron .sfc-cp-bar');
  const leftCard = page.locator('#sf-cron .sfc-cron-left');
  const rightCard = page.locator('#sf-cron .sfc-cron-right');
  const snippetsCard = page.locator('#sf-cron .sfc-cron-snippets');
  const bottomRef = page.locator('#sf-cron details.sfc-ref');

  await expect(presetsCard).toBeVisible();
  await expect(leftCard).toBeVisible();
  await expect(rightCard).toBeVisible();
  await expect(snippetsCard).toBeVisible();
  await expect(bottomRef).toBeVisible();

  const rootBox = (await cronRoot.boundingBox())!;
  const initialPresetsBox = (await presetsCard.boundingBox())!;
  const initialLeftBox = (await leftCard.boundingBox())!;
  const initialRightBox = (await rightCard.boundingBox())!;
  const initialSnippetsBox = (await snippetsCard.boundingBox())!;
  const initialRefBox = (await bottomRef.boundingBox())!;

  // Full-width Row 1 (Presets) above Row 2 (2-col), full-width Row 3 (Snippets) below Row 2
  expect(Math.abs(initialPresetsBox.width - rootBox.width)).toBeLessThanOrEqual(2);
  expect(Math.abs(initialSnippetsBox.width - rootBox.width)).toBeLessThanOrEqual(2);
  expect(initialPresetsBox.y + initialPresetsBox.height).toBeLessThan(initialLeftBox.y);
  expect(initialLeftBox.y + initialLeftBox.height).toBeLessThan(initialSnippetsBox.y);

  // Equal-height 2-column cards in Cron, ID Converter, and SOQL Dates
  expect(Math.abs(initialLeftBox.height - initialRightBox.height)).toBeLessThanOrEqual(1);
  for (const hostId of ['#sf-id', '#sf-dates']) {
    const pair = page.locator(`${hostId} .sfc-g > .sfc-c`);
    await expect(pair).toHaveCount(2);
    const b0 = (await pair.nth(0).boundingBox())!;
    const b1 = (await pair.nth(1).boundingBox())!;
    expect(Math.abs(b0.height - b1.height)).toBeLessThanOrEqual(1);
  }

  const tokenButtons = page.locator('#sf-cron button.sfc-ck');
  await expect(tokenButtons).toHaveCount(7);

  for (let i = 0; i < 7; i++) {
    await tokenButtons.nth(i).click();
    await expect(tokenButtons.nth(i)).toHaveAttribute('aria-pressed', 'true');

    const nextPresetsBox = (await presetsCard.boundingBox())!;
    const nextLeftBox = (await leftCard.boundingBox())!;
    const nextRightBox = (await rightCard.boundingBox())!;
    const nextSnippetsBox = (await snippetsCard.boundingBox())!;
    const nextRefBox = (await bottomRef.boundingBox())!;

    expect(nextPresetsBox.y).toBe(initialPresetsBox.y);
    expect(Math.abs(nextLeftBox.height - nextRightBox.height)).toBeLessThanOrEqual(1);
    expect(nextSnippetsBox.y).toBe(initialSnippetsBox.y);
    expect(nextRefBox.y).toBe(initialRefBox.y);
  }

  // Verify 4 WAI-ARIA underline tabs (System.schedule, Safe Reschedule, Sub-Hourly, CronTrigger SOQL)
  const apexTabs = page.locator('#sf-cron [role="tab"]');
  await expect(apexTabs).toHaveCount(4);

  await apexTabs.nth(1).click();
  await expect(apexTabs.nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(snippetsCard).toContainText('System.abortJob');

  await apexTabs.nth(2).click();
  await expect(apexTabs.nth(2)).toHaveAttribute('aria-selected', 'true');
  await expect(snippetsCard).toContainText('Scheduled Job :15');
  // Select custom "Every 2m" cadence from the Every #m dropdown and verify single non-repeating chevron + WCAG 2.2 AA
  const subSel = page.locator('#sf-cron select.sfc-sub-sel');
  await expect(subSel.locator('option[value=""]')).toBeDisabled();
  await expect(subSel.locator('option[value=""]')).toHaveAttribute('hidden', '');
  await subSel.selectOption('2');
  expect(await subSel.evaluate((el) => getComputedStyle(el).backgroundRepeat)).toBe('no-repeat');
  await expect(snippetsCard).toContainText('Scheduled Job :02');
  await expect(snippetsCard).toContainText('Scheduled Job :58');
  const subHourlyAxe = await new AxeBuilder({ page })
    .include('#sf-cron')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(subHourlyAxe.violations).toEqual([]);

  await apexTabs.nth(3).click();
  await expect(apexTabs.nth(3)).toHaveAttribute('aria-selected', 'true');
  await expect(snippetsCard).toContainText('FROM CronTrigger');
  await expect(snippetsCard).toContainText("WHERE CronJobDetail.Name = 'Scheduled Job'");
});

test('375px mobile layout has zero horizontal overflow and keyboard interactions work across tools', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`${baseUrl}/demo/index.html#cron-section`);

  // Keyboard flow on Cron input
  const cronInput = page.locator('#sf-cron input.sfc-mono').first();
  await cronInput.focus();
  await cronInput.fill('0 0 8 ? * MON-FRI');
  await expect(page.locator('#sf-cron')).toContainText('Monday through Friday');

  // Preserves Carrd #cron-section hash while updating ?cron.expr query state
  await expect
    .poll(() => page.evaluate(() => ({ hash: location.hash, search: location.search })))
    .toEqual({
      hash: '#cron-section',
      search: expect.stringContaining('cron.expr='),
    });

  // Bulk ID conversion on 375px stacks cleanly without horizontal scroll
  await page.locator('#sf-id button', { hasText: 'Bulk' }).click();
  await page.locator('#sf-id button', { hasText: 'Try sample' }).click();
  await expect(page.locator('#sf-id')).toContainText('4 converted');

  // SOQL date literal keyboard flow + open reference drawer on mobile
  const datesInput = page.locator('#sf-dates input.sfc-mono').first();
  await datesInput.focus();
  await datesInput.fill('>= LAST_N_MONTHS:2');
  await expect(page.locator('#sf-dates')).toContainText('WHERE CreatedDate >= LAST_N_MONTHS:2');
  await page.locator('#sf-dates details.sfc-ref > summary').click();

  const overflow = await page.evaluate(() => {
    return document.documentElement.scrollWidth - document.documentElement.clientWidth;
  });
  expect(overflow).toBeLessThanOrEqual(0);
});
