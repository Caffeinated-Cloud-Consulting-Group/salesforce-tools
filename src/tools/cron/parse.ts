import { daysInMonth, isLeapYear, MONTH_NAMES, WEEKDAY_NAMES } from '../../core/timezone';

export type FieldName = 'seconds' | 'minutes' | 'hours' | 'dayOfMonth' | 'month' | 'dayOfWeek' | 'year';
export const FIELD_ORDER = 'seconds minutes hours dayOfMonth month dayOfWeek year'.split(' ') as FieldName[];
export const FL = 'Sec:Seconds;Min:Minutes;Hour:Hours;Day:Day of month;Month:Month;Dow:Day of week;Year:Year'
  .split(';')
  .map((e) => e.split(':'));

export const MONTH_SHORT = ['', ...MONTH_NAMES.map((s) => s.slice(0, 3).toUpperCase())];
export const DOW_SHORT = ['', ...WEEKDAY_NAMES.map((s) => s.slice(0, 3).toUpperCase())];

export interface CronToken {
  raw: string;
  start: number;
  end: number;
}

export const scanTokens = (input: string): CronToken[] => {
  const tokens: CronToken[] = [];
  input.replace(/\S+/g, (raw, start: number) => (tokens.push({ raw, start, end: start + raw.length }), ''));
  return tokens;
};

const UDOW = [...DOW_SHORT.slice(1), 'SUN'];
export function tryConvertUnixCron(tokens: CronToken[]): string | null {
  if (tokens.length !== 5) return null;
  const [m0, h0, d, mo0, w] = tokens.map((t) => t.raw.toUpperCase());
  const m = /^\d+$/.test(m0) && +m0 <= 59 ? '' + +m0 : '0';
  const h = /^[0-9*,/-]+$/.test(h0) ? h0 : '0', mo = /^[A-Z0-9*,/-]+$/.test(mo0) ? mo0 : '*';
  return d === '*' && w !== '*'
    ? `0 ${m} ${h} ? ${mo} ${w.replace(/\b[0-7]\b/g, (x) => UDOW[+x] || x)}`
    : w === '*' ? `0 ${m} ${h} ${d} ${mo} ?` : null;
}

export interface Issue {
  level: 'error' | 'warning';
  field: FieldName | 'expression';
  index: number;
  code: string;
  message: string;
  fixExpression?: string;
}

export type SegmentNode = [0 | 1 | 2, number, number, number, boolean?];
export type StandardFieldAst = ['*'] | ['s', SegmentNode[]];
export type DayOfMonthAst = ['?'] | ['*'] | ['L'] | ['LW'] | ['W', number] | ['s', SegmentNode[]];
export type DayOfWeekAst = ['?'] | ['*'] | ['bL'] | ['dL', number] | ['#', number, number] | ['s', SegmentNode[]];
export type CronAst = [number, number, StandardFieldAst, DayOfMonthAst, StandardFieldAst, DayOfWeekAst, StandardFieldAst?];

export interface ParseResult {
  ok: boolean;
  input: string;
  normalized: string;
  fields: Record<FieldName, string>;
  ast?: CronAst;
  issues: Issue[];
}

const mkI = (level: 'error' | 'warning', fi: number, index: number, code: string, text: string, fixExpression?: string): Issue => ({
  level,
  field: fi < 0 ? 'expression' : FIELD_ORDER[fi],
  index,
  code,
  message: (fi < 0 ? '' : FL[fi][1] + ': ') + text,
  fixExpression,
});

function atom(raw: string, min: number, max: number, names?: string[]): number | null {
  const ni = names ? names.indexOf(raw) : -1;
  if (ni > 0) return ni;
  const n = /^[+-]?\d+$/.test(raw) ? +raw : NaN;
  return n >= min && n <= max ? n : null;
}

function parseSegs(fi: number, tok: CronToken, min: number, max: number, names?: string[]): [StandardFieldAst?, Issue?] {
  const raw = tok.raw.toUpperCase(), i = tok.start;
  if (raw === '*') return [['*']];
  const bad = (s: string): [undefined, Issue] => [undefined, mkI('error', fi, i, 'RANGE', `invalid token '${s}' (allowed range: ${min}\u2013${max}).`)];
  if (raw.includes('?') || raw.includes('#')) return bad(raw);

  const out: SegmentNode[] = [];
  for (const part of raw.split(',')) {
    if (!part) return bad(raw);
    const sp = part.split('/'), hasS = sp.length === 2;
    if (sp.length > 2 || (hasS && (!sp[0] || !/^[1-9]\d*$/.test(sp[1])))) return bad(part);
    const base = sp[0], step = hasS ? +sp[1] : 1;
    if (base === '*') {
      if (!hasS) return bad(part);
      out.push([2, min, max, step, true]);
    } else if (base.includes('-')) {
      const rp = base.split('-');
      const a = rp.length === 2 && rp[0] ? atom(rp[0], min, max, names) : null;
      const b = rp.length === 2 && rp[1] ? atom(rp[1], min, max, names) : null;
      if (a === null || b === null || a > b) return bad(base);
      out.push([hasS ? 2 : 1, a, b, step, false]);
    } else {
      const v = atom(base, min, max, names);
      if (v === null) return bad(base);
      out.push(hasS ? [2, v, max, step, false] : [0, v, v, 1]);
    }
  }
  return [['s', out]];
}

export function expandSegments(segments: SegmentNode[], min: number, max: number): number[] {
  const set = new Set<number>();
  for (const [, a, b, step] of segments) for (let v = a; v <= Math.min(max, b); v += step) if (v >= min) set.add(v);
  return [...set].sort((x, y) => x - y);
}

export const expandStandardField = (ast: StandardFieldAst, min: number, max: number): number[] =>
  ast[0] === '*' ? Array.from({ length: max - min + 1 }, (_, i) => min + i) : expandSegments(ast[1], min, max);

export function parseCron(expr: string, options?: { referenceYear?: number }): ParseResult {
  const tokens = scanTokens(expr), raw = tokens.map((t) => t.raw.toUpperCase());
  const fields = {} as Record<FieldName, string>;
  FIELD_ORDER.forEach((k, i) => (fields[k] = raw[i] || ''));
  const normalized = raw.join(' ');
  const fail = (issues: Issue[]): ParseResult => ({ ok: false, input: expr, normalized, fields, issues });

  if (!raw.length) return fail([mkI('error', -1, 0, 'EMPTY', 'Enter a 6- or 7-field Salesforce cron expression.')]);
  if (raw.length !== 6 && raw.length !== 7) {
    const spC = tokens.some((t, i) => (t.raw.endsWith(',') && i + 1 < tokens.length) || (t.raw[0] === ',' && i > 0));
    const fx = spC ? normalized.replace(/\s*,\s*/g, ',') : tryConvertUnixCron(tokens) || undefined;
    return fail([
      mkI(
        'error',
        -1,
        0,
        'COUNT',
        `Salesforce System.schedule expects 6 or 7 fields (found ${raw.length})${raw.length === 5 ? '; 5-field Unix cron lacks leading Seconds and ?' : ''}.`,
        fx
      ),
    ]);
  }

  const issues: Issue[] = [];
  const fixAt = (idx: number, v: string) => raw.map((x, j) => (j === idx ? v : x)).join(' ');
  const intF = (fi: 0 | 1) => {
    const t = tokens[fi];
    if (/^\d+$/.test(t.raw) && +t.raw <= 59) return +t.raw;
    issues.push(mkI('error', fi, t.start, 'RANGE', 'must be a single integer 0\u201359 (no *, /, -, or lists).'));
    if (fi && /[*,/-]/.test(t.raw)) issues.push(mkI('warning', 1, t.start, 'SUB_HOUR_FREQUENCY', 'Apex cron runs at most once per hour per job; see the Sub-Hourly tab to stagger multiple jobs.'));
    return -1;
  };

  const sec = intF(0), min = intF(1);
  const [hr, eHr] = parseSegs(2, tokens[2], 0, 23);
  if (eHr) issues.push(eHr);

  let dom: DayOfMonthAst | undefined;
  const r3 = raw[3], i3 = tokens[3].start;
  if (r3 === '?' || r3 === '*' || r3 === 'L') dom = [r3];
  else if (r3 === 'LW' || r3 === 'WL') dom = ['LW'];
  else if (r3.includes('L') || r3.includes('W')) {
    const wm = !/[,+-]/.test(r3) && /^(\d+)W$/.exec(r3);
    if (wm && +wm[1] >= 1 && +wm[1] <= 31) dom = ['W', +wm[1]];
    else issues.push(mkI('error', 3, i3, 'SYNTAX', `invalid token '${r3}' (use L, LW, or 1W\u201331W without lists or offsets).`));
  } else {
    const [dAst, eDom] = parseSegs(3, tokens[3], 1, 31);
    dom = dAst;
    if (eDom) issues.push(eDom);
  }

  const [mo, eMo] = parseSegs(4, tokens[4], 1, 12, MONTH_SHORT);
  if (eMo) issues.push(eMo);

  let dow: DayOfWeekAst | undefined;
  const r5 = raw[5], i5 = tokens[5].start;
  if (r5 === '?' || r5 === '*') dow = [r5];
  else if (r5 === 'L') dow = ['bL'];
  else if (r5.replace(/WED/g, '').includes('W')) issues.push(mkI('error', 5, i5, 'TOKEN', "'W' (nearest weekday) is valid only in Day of month."));
  else if (r5.includes('#')) {
    const sp = !/[,/-]/.test(r5) ? r5.split('#') : [];
    const d = sp.length === 2 ? atom(sp[0], 1, 7, DOW_SHORT) : null, n = sp.length === 2 ? atom(sp[1], 1, 5) : null;
    if (!d || !n) issues.push(mkI('error', 5, i5, 'RANGE', `invalid '${r5}' (expected single 1#1\u20137#5 or SUN#1\u2013SAT#5).`));
    else {
      dow = ['#', d, n];
      if (DOW_SHORT.indexOf(sp[0]) > 0) issues.push(mkI('warning', 5, i5, 'NAME_BEFORE_HASH', `numeric '${d}#${n}' is the documented Salesforce form.`, fixAt(5, `${d}#${n}`)));
    }
  } else if (r5.includes('L')) {
    const nm = !/[,/-]/.test(r5) && /^([A-Z]{3})L$/.exec(r5);
    const ni = nm ? DOW_SHORT.indexOf(nm[1]) : -1;
    const dm = !/[,/-]/.test(r5) && /^(\d+)L$/.exec(r5);
    if (ni > 0) issues.push(mkI('error', 5, i5, 'SYNTAX', `'${r5}' is rejected by Apex; use numeric '${ni}L' (1=SUN..7=SAT).`, fixAt(5, ni + 'L')));
    else if (dm && +dm[1] >= 1 && +dm[1] <= 7) dow = ['dL', +dm[1]];
    else issues.push(mkI('error', 5, i5, 'SYNTAX', `invalid '${r5}' (use bare L for Saturday or 1L\u20137L).`));
  } else {
    const [wAst, eDow] = parseSegs(5, tokens[5], 1, 7, DOW_SHORT);
    dow = wAst;
    if (eDow) issues.push(eDow);
  }

  const hasYear = raw.length === 7;
  let yr: StandardFieldAst | undefined;
  if (hasYear) {
    const [yAst, eYr] = parseSegs(6, tokens[6], 1970, 2099);
    yr = yAst;
    if (eYr) issues.push(eYr);
  }

  if ((r3 === '?') === (r5 === '?')) {
    const fx = r3 === '?' ? fixAt(3, '*') : r3 === '*' && r5 !== '*' ? fixAt(3, '?') : fixAt(5, '?');
    issues.push(
      mkI(
        'error',
        5,
        i5,
        r3 === '?' ? 'BOTH_DAY_FIELDS_QUESTION' : 'BOTH_DAY_FIELDS_SPECIFIED',
        "specify '?' in either Day of month or Day of week (never both).",
        fx
      )
    );
  }

  if (issues.some((x) => x.level === 'error') || sec < 0 || min < 0 || !hr || !dom || !mo || !dow || (hasYear && !yr)) {
    return fail(issues);
  }

  const months = expandStandardField(mo, 1, 12);
  const years = yr ? expandStandardField(yr, 1970, 2099) : null;
  if (years && years.length && Math.max(...years) < ((options && options.referenceYear) || new Date().getFullYear())) {
    issues.push(mkI('warning', 6, tokens[6].start, 'YEAR_IN_PAST', `year ${Math.max(...years)} is in the past; System.schedule throws "Based on configured schedule, the given trigger will never fire."`));
  }
  if (dom[0] === 'W' || dom[0] === 's') {
    const yrs = years || [2026, 2028];
    const maxD = yrs.length && months.length ? Math.max(...months.map((m) => (m !== 2 ? daysInMonth(2026, m) : yrs.some(isLeapYear) ? 29 : 28))) : 0;
    if (!(dom[0] === 'W' ? dom[1] <= maxD : expandSegments(dom[1], 1, 31).some((d) => d <= maxD))) {
      issues.push(mkI('warning', 3, i3, 'IMPOSSIBLE_CALENDAR_DATE', 'selected day never occurs in the chosen month(s); trigger will never fire.'));
    }
  }
  if (dow[0] === 's' && r5 === '1-5') issues.push(mkI('warning', 5, i5, 'SUN_1', 'in Salesforce 1 = Sunday, so 1-5 means Sunday\u2013Thursday (use MON-FRI or 2-6 for weekdays).'));

  return { ok: true, input: expr, normalized, fields, ast: [sec, min, hr, dom, mo, dow, yr], issues };
}

export const validateCron = (expr: string): Issue[] => parseCron(expr).issues;
