import { defineConfig } from '@playwright/test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const useSystemEdge =
  !process.env.CI &&
  process.platform === 'win32' &&
  existsSync(join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe'));

export default defineConfig({
  testDir: './test/e2e',
  timeout: 30_000,
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  use: {
    headless: true,
    channel: useSystemEdge ? 'msedge' : undefined,
    viewport: { width: 1280, height: 800 },
  },
});
