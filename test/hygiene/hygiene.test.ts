import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(process.cwd());

function walkFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (['node_modules', '.git', 'dist', '_site', 'playwright-report', 'test-results'].includes(entry)) continue;
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) walkFiles(full, out);
    else out.push(full);
  }
  return out;
}

describe('public repository security, privacy, and architecture hygiene', () => {
  const srcFiles = walkFiles(join(ROOT, 'src')).filter((f) => ['.ts', '.css'].includes(extname(f)));
  const allRepoFiles = walkFiles(ROOT).filter((f) =>
    ['.ts', '.js', '.mjs', '.css', '.html', '.md', '.json', '.yml'].includes(extname(f))
  );

  it('uses zero network, cookie, or Web Storage APIs and zero innerHTML sinks in src/', () => {
    const forbidden = [
      /\bfetch\s*\(/,
      /\bXMLHttpRequest\b/,
      /\bsendBeacon\b/,
      /\blocalStorage\b/,
      /\bsessionStorage\b/,
      /\bdocument\.cookie\b/,
      /\.innerHTML\b/,
      /\.outerHTML\b/,
      /\.insertAdjacentHTML\b/,
    ];

    for (const file of srcFiles) {
      const content = readFileSync(file, 'utf8');
      for (const pattern of forbidden) {
        expect(pattern.test(content), `Forbidden API ${pattern} in ${relative(ROOT, file)}`).toBe(false);
      }
    }
  });

  it('enforces tool isolation (no tool imports from another tool)', () => {
    for (const tool of ['id', 'dates', 'cron']) {
      const files = walkFiles(join(ROOT, 'src', 'tools', tool));
      for (const file of files) {
        const content = readFileSync(file, 'utf8');
        for (const other of ['id', 'dates', 'cron']) {
          if (other === tool) continue;
          expect(content).not.toMatch(new RegExp(`tools/${other}\\b`));
          expect(content).not.toMatch(new RegExp(`\\.\\./${other}/`));
        }
      }
    }
  });

  it('contains zero private org domains, secrets, local user paths, personal names, or excluded cron hashes', () => {
    const EXCLUDED_CRON_SHA256 = '329652c3c59edc4f3a4e9dc279ba260d8cc71abc422e5ad26b9547d025344b46';
    const EXCLUDED_NAME_SHA256 = '6587152bbd1b6459ef8846025181ed73909115bed32e006b70bf7304404f2e9e';
    const CRON_6_CANDIDATE_RE = /\b\d{1,2}\s+\d{1,2}\s+\d{1,2}\s+[A-Za-z0-9*,/?#-]+\s+[A-Za-z0-9*,/?#-]+\s+[A-Za-z0-9*,/?#-]+/g;

    for (const file of allRepoFiles) {
      if (file.endsWith('package-lock.json')) continue;
      const content = readFileSync(file, 'utf8');
      const rel = relative(ROOT, file);

      const candidates = content.match(CRON_6_CANDIDATE_RE) ?? [];
      for (const candidate of candidates) {
        const norm = candidate.trim().toUpperCase().split(/\s+/).join(' ');
        const digest = createHash('sha256').update('c3g-hygiene-v1:' + norm).digest('hex');
        expect(digest, `Excluded cron schedule found in ${rel}`).not.toBe(EXCLUDED_CRON_SHA256);
      }

      const words = new Set((content.match(/[A-Za-z]{4,}/g) ?? []).map((w) => w.toUpperCase()));
      for (const word of words) {
        const digest = createHash('sha256').update('c3g-name-hygiene-v1:' + word).digest('hex');
        expect(digest, `Excluded personal name attribution found in ${rel}`).not.toBe(EXCLUDED_NAME_SHA256);
      }
      expect(/C:\\Users\\/i.test(content), `Local Windows path leaked in ${rel}`).toBe(false);

      // Ensure any *.my.salesforce.com or *.lightning.force.com host in the repo is strictly "example.*"
      const sfHosts = content.match(/[A-Za-z0-9-]+\.(?:my\.salesforce\.com|lightning\.force\.com)/gi) ?? [];
      for (const host of sfHosts) {
        expect(host.toLowerCase().startsWith('example.'), `Non-example Salesforce host "${host}" in ${rel}`).toBe(
          true
        );
      }
    }
  });
});
