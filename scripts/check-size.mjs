import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// CI anti-bloat bundle budgets (1 KB = 1,000 bytes), including injected CSS.
const budgets = [
  { file: 'dist/id.min.js', maxMin: 28_000, maxGzip: 11_000 },
  { file: 'dist/dates.min.js', maxMin: 34_000, maxGzip: 13_500 },
  { file: 'dist/cron.min.js', maxMin: 45_000, maxGzip: 18_000 },
  { file: 'dist/all.min.js', maxMin: 76_000, maxGzip: 29_000 },
];

let failed = false;
console.log('Bundle'.padEnd(20), 'Minified'.padEnd(22), 'Gzipped'.padEnd(22), 'Status');
console.log('-'.repeat(74));

for (const b of budgets) {
  const buf = readFileSync(resolve(root, b.file));
  const minBytes = buf.byteLength;
  const gzBytes = gzipSync(buf, { level: 9 }).byteLength;
  const ok = minBytes <= b.maxMin && gzBytes <= b.maxGzip;
  if (!ok) failed = true;

  const fmt = (n, lim) => `${(n / 1000).toFixed(2)} / ${(lim / 1000).toFixed(1)} KB`;
  console.log(
    b.file.padEnd(20),
    fmt(minBytes, b.maxMin).padEnd(22),
    fmt(gzBytes, b.maxGzip).padEnd(22),
    ok ? 'PASS' : 'OVER BUDGET'
  );
}

if (failed) {
  console.error('\nOne or more bundles exceeded its size budget.');
  process.exit(1);
}
