export const CHECKSUM_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ012345';

export interface ExtractedIdInput {
  ok: boolean;
  raw: string;
  cleaned: string;
  extractedFromUrl: boolean;
  error?: string;
}

export interface IdConversionResult {
  ok: boolean;
  input: string;
  cleaned: string;
  extractedFromUrl: boolean;
  inputLength?: 15 | 18;
  id15?: string;
  id18?: string;
  caseRestored?: boolean;
  warning?: string;
  error?: string;
}

export interface BulkRowResult {
  line: number;
  raw: string;
  ok: boolean;
  id15?: string;
  id18?: string;
  caseRestored?: boolean;
  status: 'ok' | 'case_restored' | 'error';
  message?: string;
}

export interface BulkConversionResult {
  ok: boolean;
  overLimit: boolean;
  maxLines: number;
  totalNonBlank: number;
  validCount: number;
  restoredCount: number;
  invalidCount: number;
  error?: string;
  rows: BulkRowResult[];
}

const trim = (s: string) => s.replace(/^[\s\u00A0]+|[\s\u00A0]+$/g, '');
const ID_RE = /^[A-Za-z0-9]{15}([A-Za-z0-9]{3})?$/;
const safeUrl = (s: string, b?: string) => {
  try {
    return new URL(s, b);
  } catch {
    return null;
  }
};

function fromUrl(u: URL): [string?, string?] {
  let p = u.pathname;
  try {
    p = decodeURIComponent(p);
  } catch {
    /* keep raw pathname */
  }
  if (/^\/lightning\/o\//i.test(p)) return [undefined, 'Object home URL contains no record ID.'];
  const lr = /^\/lightning\/r\/(?:\w+\/)?([A-Za-z0-9]{15,18})(?:\/|$)/i.exec(p);
  if (lr && ID_RE.test(lr[1])) return [lr[1]];
  for (const [k, v] of u.searchParams) if (/^id$/i.test(k) && trim(v)) return [trim(v)];
  const a = u.searchParams.get('address'), au = a && safeUrl(a, 'https://example.my.salesforce.com');
  if (au) {
    const r = fromUrl(au);
    if (r[0]) return r;
  }
  const f = new Set(
    [...p.split('/'), ...[...u.searchParams.values()].map((v) => trim(v).replace(/^\/+|\/+$/g, '')), ...u.hash.slice(1).split(/[/?&=#]/)].filter((t) => ID_RE.test(t))
  );
  return f.size === 1 ? [[...f][0]] : [undefined, f.size ? 'Multiple candidate IDs found in URL; paste the specific ID.' : 'No Salesforce record ID found in URL.'];
}

function cleanId(raw: string): [string, boolean, string?] {
  let s = trim(raw), u = false;
  if (s.endsWith(',')) s = trim(s.slice(0, -1));
  const qi = "'\"`\u2018\u201C".indexOf(s[0]);
  if (s.length > 1 && qi >= 0 && s[s.length - 1] === "'\"`\u2019\u201D"[qi]) s = trim(s.slice(1, -1));
  if (!s) return [s, u, 'Enter a 15- or 18-character Salesforce ID or record URL.'];
  if (/^https?:\/\//i.test(s)) {
    u = true;
    const pu = safeUrl(s);
    if (!pu) return [s, u, 'Invalid URL format.'];
    const [v, e] = fromUrl(pu);
    if (!v) return [s, u, e || 'No Salesforce record ID found in URL.'];
    s = v;
  }
  const bad = /[^A-Za-z0-9]/.exec(s);
  return bad
    ? [s, u, `Invalid ${/\s/.test(bad[0]) ? 'whitespace' : `character '${bad[0]}'`} at position ${bad.index + 1} (only A\u2013Z, a\u2013z, 0\u20139 allowed).`]
    : s.length === 15 || s.length === 18
    ? [s, u]
    : [s, u, `Expected 15 or 18 characters; found ${s.length}.`];
}

export function extractIdInput(raw: string): ExtractedIdInput {
  const [cleaned, extractedFromUrl, error] = cleanId(raw);
  return { ok: !error, raw, cleaned, extractedFromUrl, error };
}

export function computeSuffix(id15: string): string {
  let sfx = '';
  for (let g = 0; g < 3; g++) {
    let v = 0;
    for (let i = 0; i < 5; i++) if (id15[g * 5 + i] >= 'A' && id15[g * 5 + i] <= 'Z') v |= 1 << i;
    sfx += CHECKSUM_ALPHABET[v];
  }
  return sfx;
}

export function convertId(input: string): IdConversionResult {
  const [s, extractedFromUrl, err] = cleanId(input), base = { input, cleaned: s, extractedFromUrl };
  if (err) return { ...base, ok: false, error: err };
  if (s.length === 15) return { ...base, ok: true, inputLength: 15, id15: s, id18: s + computeSuffix(s), caseRestored: false };

  const rawSfx = s.slice(15), upSfx = rawSfx.toUpperCase();
  let id15 = '';
  for (let g = 0; g < 3; g++) {
    const bits = CHECKSUM_ALPHABET.indexOf(upSfx[g]);
    if (bits < 0) return { ...base, ok: false, inputLength: 18, error: `Invalid checksum character '${rawSfx[g]}' at position ${16 + g} (allowed: A\u2013Z, 0\u20135).` };
    for (let i = 0; i < 5; i++) {
      const ch = s[g * 5 + i], up = !!(bits & (1 << i));
      if (ch <= '9' && up) return { ...base, ok: false, inputLength: 18, error: `Checksum suffix marks digit '${ch}' (position ${g * 5 + i + 1}) as uppercase.` };
      id15 += up ? ch.toUpperCase() : ch.toLowerCase();
    }
  }
  const id18 = id15 + upSfx, caseRestored = s !== id18;
  return {
    ...base,
    ok: true,
    inputLength: 18,
    id15,
    id18,
    caseRestored,
    warning: caseRestored ? 'Case restored from 3-character checksum suffix (matches Apex Id.valueOf(str, true)).' : undefined,
  };
}

export function convertBulk(text: string, options?: { maxLines?: number }): BulkConversionResult {
  const maxLines = (options && options.maxLines) || 1000, entries: Array<[number, string]> = [];
  text.split(/\r\n|\r|\n/).forEach((l, i) => trim(l) && entries.push([i + 1, l]));
  const overLimit = entries.length > maxLines;
  let validCount = 0, restoredCount = 0, invalidCount = 0;
  const rows: BulkRowResult[] = overLimit
    ? []
    : entries.map(([line, raw]) => {
        const r = convertId(raw);
        if (r.ok && r.id15 && r.id18) {
          validCount++;
          if (r.caseRestored) restoredCount++;
          return { line, raw, ok: true, id15: r.id15, id18: r.id18, caseRestored: r.caseRestored, status: r.caseRestored ? 'case_restored' : 'ok', message: r.warning };
        }
        invalidCount++;
        return { line, raw, ok: false, status: 'error', message: r.error };
      });
  return {
    ok: !overLimit && !invalidCount && entries.length > 0,
    overLimit,
    maxLines,
    totalNonBlank: entries.length,
    validCount,
    restoredCount,
    invalidCount,
    error: overLimit ? `Bulk conversion is capped at ${maxLines} non-blank lines (found ${entries.length}).` : undefined,
    rows,
  };
}

const okR = (b: BulkConversionResult) => b.rows.filter((r) => r.ok);
export const formatBulkCsv = (b: BulkConversionResult): string =>
  ['line,id15,id18,status', ...okR(b).map((r) => `${r.line},${r.id15},${r.id18},${r.status}`)].join('\n') + '\n';
export const formatBulkTsv = (b: BulkConversionResult): string => okR(b).map((r) => `${r.id15}\t${r.id18}`).join('\n');
export const formatBulkColumn = (b: BulkConversionResult, col: 'id15' | 'id18'): string => okR(b).map((r) => r[col]!).join('\n');
