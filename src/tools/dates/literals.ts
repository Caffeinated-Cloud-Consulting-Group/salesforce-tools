export type DateLiteralCategory =
  | 'Days'
  | 'Weeks'
  | 'Months'
  | 'Calendar Quarters'
  | 'Calendar Years'
  | 'Fiscal Quarters'
  | 'Fiscal Years';

export type SoqlDateOperator = '=' | '!=' | '<>' | '<' | '<=' | '>' | '>=';
export const SOQL_DATE_OPERATORS: readonly SoqlDateOperator[] = ['=', '!=', '<>', '<', '<=', '>', '>='];
export type DateLiteralUnit = number;

export const LITERAL_CATEGORIES: readonly DateLiteralCategory[] = [
  'Days',
  'Weeks',
  'Months',
  'Calendar Quarters',
  'Calendar Years',
  'Fiscal Quarters',
  'Fiscal Years',
];

export interface DateLiteralSpec {
  name: string;
  category: DateLiteralCategory;
  unitIndex: number;
  parameterized: boolean;
  label: string;
}

const mk = (s: string, unitIndex: number): DateLiteralSpec => {
  const parameterized = s.endsWith(':');
  const name = parameterized ? s.slice(0, -1) : s;
  return {
    name,
    category: LITERAL_CATEGORIES[unitIndex],
    unitIndex,
    parameterized,
    label: parameterized ? `${name}:n` : name,
  };
};

export const DATE_LITERAL_SPECS: readonly DateLiteralSpec[] = [
  ...'YESTERDAY TODAY TOMORROW LAST_90_DAYS NEXT_90_DAYS LAST_N_DAYS: NEXT_N_DAYS: N_DAYS_AGO:'.split(' ').map((s) => mk(s, 0)),
  ...'WEEK MONTH QUARTER YEAR FISCAL_QUARTER FISCAL_YEAR'.split(' ').flatMap((t, i) =>
    [`LAST_${t}`, `THIS_${t}`, `NEXT_${t}`, `LAST_N_${t}S:`, `NEXT_N_${t}S:`, `N_${t}S_AGO:`].map((s) => mk(s, i + 1))
  ),
];

export const LITERAL_SPEC_MAP = new Map<string, DateLiteralSpec>(DATE_LITERAL_SPECS.map((s) => [s.name, s]));
export const isValidSoqlFieldName = (f: string): boolean => /^[A-Za-z]\w*(?:\.[A-Za-z]\w*){0,5}$/.test(f.trim());

export interface ParsedDateLiteral {
  ok: boolean;
  input: string;
  normalized: string;
  spec?: DateLiteralSpec;
  n?: number;
  extractedOperator?: SoqlDateOperator;
  extractedField?: string;
  error?: string;
  hint?: string;
}

export interface ParseLiteralOptions {
  allowZero?: boolean;
}

export function parseDateLiteral(rawInput: string, options?: ParseLiteralOptions): ParsedDateLiteral {
  let w = rawInput.trim().replace(/^where\s+/i, '');
  let extractedField: string | undefined, extractedOperator: SoqlDateOperator | undefined;
  const m = /^(?:([A-Za-z][\w.]*)\s*)?(!=|<>|<=|>=|=|<|>)\s*(.+)$/.exec(w);
  if (m && (!m[1] || isValidSoqlFieldName(m[1]))) {
    extractedField = m[1];
    extractedOperator = m[2] as SoqlDateOperator;
    w = m[3].trim();
  }

  const c = w.indexOf(':');
  const rawName = (c >= 0 ? w.slice(0, c) : w).trim().toUpperCase();
  const rawArg = c >= 0 ? w.slice(c + 1).trim() : null;
  const spec = LITERAL_SPEC_MAP.get(rawName);
  const res = (ok: boolean, normalized: string, error?: string, n?: number, hint?: string): ParsedDateLiteral => ({
    ok,
    input: rawInput,
    normalized,
    spec,
    n,
    extractedField,
    extractedOperator,
    error,
    hint,
  });

  if (!w) return res(false, '', 'Enter a SOQL date literal (for example TODAY or LAST_N_DAYS:30).');
  if (!spec) {
    return res(
      false,
      rawName,
      `Unknown SOQL date literal "${rawName}".`,
      undefined,
      /FISCAL_(WEEK|MONTH)/.test(rawName) ? 'SOQL supports fiscal quarters and fiscal years only.' : undefined
    );
  }
  if (!spec.parameterized) {
    return rawArg !== null ? res(false, spec.name, `${spec.name} does not accept a ":n" parameter.`) : res(true, spec.name);
  }
  const n = rawArg && /^[+-]?\d+$/.test(rawArg) ? +rawArg : -1;
  return !Number.isSafeInteger(n) || n < 0 || (!n && !(options && options.allowZero))
    ? res(false, `${spec.name}:${rawArg || ''}`, `${spec.name} requires a positive integer parameter (e.g. ${spec.name}:7).`)
    : res(true, `${spec.name}:${n}`, undefined, n);
}
