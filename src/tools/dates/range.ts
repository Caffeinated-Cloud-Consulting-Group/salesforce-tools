import {
  addDays,
  addMonthsClamped,
  compareLocalDate,
  dayOfWeek,
  diffCalendarDays,
  formatIsoDate,
  formatUtcIso,
  formatWallDateTime,
  getBrowserTimeZone,
  getWallTimeInZone,
  isValidTimeZone,
  ld,
  MONTH_NAMES,
  parseIsoDate,
  startOfLocalDay,
  WEEKDAY_NAMES,
  type LocalDate,
} from '../../core/timezone';
import {
  isValidSoqlFieldName,
  parseDateLiteral,
  SOQL_DATE_OPERATORS,
  type DateLiteralSpec,
  type SoqlDateOperator,
} from './literals';

export type SoqlFieldType = 'dateTime' | 'date';

export interface ExplainDateOptions {
  referenceDate?: string | Date | LocalDate;
  timeZone?: string;
  weekStart?: number;
  fiscalStartMonth?: number;
  field?: string;
  fieldType?: SoqlFieldType;
  operator?: SoqlDateOperator;
  allowZero?: boolean;
}

export interface DateExplanationResult {
  ok: boolean;
  normalized: string;
  operator: SoqlDateOperator;
  field: string;
  fieldType: SoqlFieldType;
  timeZone: string;
  referenceDate: LocalDate;
  firstDate?: string;
  lastIncludedDate?: string;
  endExclusiveDate?: string;
  dayCount?: number;
  startLocalFormatted?: string;
  endLocalFormatted?: string;
  startUtc?: string;
  endUtc?: string;
  includesReferenceDate?: boolean;
  hasDstShift?: boolean;
  dstNotes: string[];
  warnings: string[];
  notes: string[];
  summary?: string;
  whereLiteralClause?: string;
  whereFixedClause?: string;
  error?: string;
  hint?: string;
}

const MIN_UTC = Date.UTC(1700, 0, 1) - 14 * 36e5;
const MAX_UTC = Date.UTC(4000, 11, 31, 23, 59, 59) + 14 * 36e5;
const fmtLong = (d: LocalDate) => `${MONTH_NAMES[d.month - 1]} ${d.day}, ${d.year}`;
const toLd = (d: LocalDate): LocalDate => ld(d.year, d.month, d.day);

const resolveRef = (r: ExplainDateOptions['referenceDate'], tz: string): LocalDate | null =>
  !r
    ? toLd(getWallTimeInZone(Date.now(), tz))
    : typeof r === 'string'
    ? parseIsoDate(r)
    : r instanceof Date
    ? Number.isNaN(+r) ? null : toLd(getWallTimeInZone(+r, tz))
    : parseIsoDate(formatIsoDate(r));

function computeSpan(spec: DateLiteralSpec, n = 0, ref: LocalDate, wk: number, fyM: number): [LocalDate, LocalDate, boolean] {
  const nm = spec.name, u = spec.unitIndex;
  if (!u) {
    const [a, b] = {
      YESTERDAY: [-1, 0],
      TODAY: [0, 1],
      TOMORROW: [1, 2],
      LAST_90_DAYS: [-90, 1],
      NEXT_90_DAYS: [1, 91],
      LAST_N_DAYS: [-n, 1],
      NEXT_N_DAYS: [1, n + 1],
      N_DAYS_AGO: [-n, 1 - n],
    }[nm]!;
    return [addDays(ref, a), addDays(ref, b), a >= b];
  }

  const [offU, spanU]: [number, number] = nm.startsWith('THIS_')
    ? [0, 1]
    : nm.startsWith('LAST_N_')
    ? [-n, n]
    : nm.startsWith('NEXT_N_')
    ? [1, n]
    : nm.startsWith('LAST_')
    ? [-1, 1]
    : nm.startsWith('NEXT_')
    ? [1, 1]
    : [-n, 1];

  if (u === 1) {
    const first = addDays(ref, -((dayOfWeek(ref.year, ref.month, ref.day) - wk + 7) % 7) + offU * 7);
    return [first, addDays(first, spanU * 7), !spanU];
  }

  let by = ref.year, bm = ref.month, um = 1;
  if (u === 3) {
    bm = (((bm - 1) / 3) | 0) * 3 + 1;
    um = 3;
  } else if (u === 4) {
    bm = 1;
    um = 12;
  } else if (u > 4) {
    if (bm < fyM) by--;
    if (u === 6) {
      bm = fyM;
      um = 12;
    } else {
      const fq = addMonthsClamped(by, fyM, ((((ref.year - by) * 12 + bm - fyM) / 3) | 0) * 3);
      by = fq.year;
      bm = fq.month;
      um = 3;
    }
  }

  const s = addMonthsClamped(by, bm, offU * um);
  const e = spanU > 0 ? addMonthsClamped(s.year, s.month, spanU * um) : s;
  return [ld(s.year, s.month, 1), ld(e.year, e.month, 1), spanU <= 0];
}

export function explainDateLiteral(rawInput: string, options?: ExplainDateOptions): DateExplanationResult {
  const o = options || {};
  const timeZone = o.timeZone !== undefined ? o.timeZone : getBrowserTimeZone();
  const wk = o.weekStart !== undefined ? o.weekStart : 0;
  const fyM = o.fiscalStartMonth !== undefined ? o.fiscalStartMonth : 1;
  const fieldType: SoqlFieldType = o.fieldType === 'date' ? 'date' : 'dateTime';
  const parsed = parseDateLiteral(rawInput, { allowZero: o.allowZero });
  const operator: SoqlDateOperator =
    parsed.extractedOperator || (o.operator && SOQL_DATE_OPERATORS.includes(o.operator) ? o.operator : '=');
  const field = parsed.extractedField || (o.field && o.field.trim()) || 'CreatedDate';

  const dstNotes: string[] = [], warnings: string[] = [], notes: string[] = [];
  let referenceDate = ld(2026, 12, 28);
  const base = () => ({ normalized: parsed.normalized, operator, field, fieldType, timeZone, referenceDate, dstNotes, warnings, notes });
  const fail = (error?: string, hint?: string): DateExplanationResult => ({ ...base(), ok: false, error, hint });

  if (!isValidTimeZone(timeZone)) return fail(`Unrecognized IANA timezone "${timeZone}".`);
  const rRef = resolveRef(o.referenceDate, timeZone);
  if (!rRef) return fail('Invalid reference date (expected YYYY-MM-DD).');
  referenceDate = rRef;
  if (!Number.isInteger(wk) || wk < 0 || wk > 6 || !Number.isInteger(fyM) || fyM < 1 || fyM > 12) return fail('Invalid week or fiscal year setting.');
  if (!isValidSoqlFieldName(field)) return fail(`Invalid SOQL field API name "${field}".`);
  if (!parsed.ok || !parsed.spec) return fail(parsed.error, parsed.hint);

  const [first, endEx, empty] = computeSpan(parsed.spec, parsed.n, referenceDate, wk, fyM);
  const sRes = first.year >= 1699 && endEx.year <= 4001 ? startOfLocalDay(first, timeZone) : null;
  const eRes = sRes ? startOfLocalDay(endEx, timeZone) : null;
  if (!sRes || !eRes || sRes.utcMs < MIN_UTC || eRes.utcMs > MAX_UTC) return fail('Resolved window exceeds Salesforce SOQL 1700\u20134000 year limits.');

  const lastInc = empty ? first : addDays(endEx, -1);
  const dayCount = empty ? 0 : diffCalendarDays(first, lastInc);
  const includesReferenceDate = !empty && compareLocalDate(referenceDate, first) >= 0 && compareLocalDate(referenceDate, lastInc) <= 0;

  const sn = parsed.spec.name, u = parsed.spec.unitIndex;
  if (parsed.n === 0) warnings.push('Undocumented :0 parameter; prefer TODAY or THIS_* in production SOQL.');
  if (sn === 'LAST_N_DAYS' || sn === 'LAST_90_DAYS') warnings.push('Includes today through local midnight (unlike LAST_N_WEEKS / LAST_N_MONTHS, which exclude the current unit).');
  if (sn === 'LAST_N_YEARS') warnings.push('Runtime SOQL matches the n preceding calendar years (excluding THIS_YEAR), despite older docs stating n+1.');
  if (sRes.utcMs < 0 && /(CreatedDate|LastModifiedDate|SystemModstamp)$/i.test(field)) warnings.push(`System audit field "${field}" only accepts dates from 1970-01-01T00:00:00Z onward.`);
  if (u > 4) notes.push(`Assumes Standard Fiscal Year starting ${MONTH_NAMES[fyM - 1]} 1 (Custom Fiscal Years follow org Period definitions).`);
  if (u === 1) notes.push(`Week boundaries anchored to ${WEEKDAY_NAMES[wk]} per user locale.`);

  const hasDstShift =
    !empty && (sRes.offsetMinutes !== eRes.offsetMinutes || sRes.dstStatus === 'gap' || eRes.dstStatus === 'gap' || eRes.utcMs - sRes.utcMs !== dayCount * 864e5);
  if (sRes.dstStatus === 'gap') dstNotes.push(`DST skipped local midnight; window begins at ${formatWallDateTime(sRes.actualWall, false)} (${sRes.offsetLabel}).`);
  else if (hasDstShift) dstNotes.push(`Crosses a DST transition (${sRes.offsetLabel} \u2192 ${eRes.offsetLabel}); UTC Z boundaries adjust automatically.`);

  const firstDate = formatIsoDate(first), lastIncludedDate = formatIsoDate(lastInc), endExclusiveDate = formatIsoDate(endEx);
  const startUtc = formatUtcIso(sRes.utcMs), endUtc = formatUtcIso(eRes.utcMs);
  const sT = fieldType === 'dateTime' ? startUtc : firstDate, eT = fieldType === 'dateTime' ? endUtc : endExclusiveDate;
  const oi = SOQL_DATE_OPERATORS.indexOf(operator);
  const whereFixedClause =
    oi === 1 || oi === 2
      ? `WHERE (${field} < ${sT} OR ${field} >= ${eT} OR ${field} = NULL)`
      : `WHERE ${field} ${[`>= ${sT} AND ${field} < ${empty ? sT : eT}`, '', '', `< ${sT}`, `< ${eT}`, `>= ${eT}`, `>= ${sT}`][oi]}`;

  const sL = fmtLong(first), eL = fmtLong(lastInc);
  const summary =
    [
      `${empty ? 'Empty window (0 days)' : dayCount === 1 ? `Matches ${sL} (1 calendar day)` : `Matches ${sL} through ${eL}${includesReferenceDate ? ', including today' : ''} (${dayCount} days)`}.`,
      `Matches records outside ${sL} \u2013 ${eL} (or NULL).`,
      `Matches records outside ${sL} \u2013 ${eL} (or NULL).`,
      `Matches records strictly before ${sL}.`,
      `Matches records up through the end of ${eL}.`,
      `Matches records strictly after ${eL}.`,
      `Matches records on or after ${sL}.`,
    ][oi];

  return {
    ...base(),
    ok: true,
    firstDate,
    lastIncludedDate,
    endExclusiveDate,
    dayCount,
    startLocalFormatted: `${formatWallDateTime(sRes.actualWall)} (${sRes.offsetLabel})`,
    endLocalFormatted: `${formatWallDateTime(eRes.actualWall)} (${eRes.offsetLabel})`,
    startUtc,
    endUtc,
    includesReferenceDate,
    hasDstShift,
    summary,
    whereLiteralClause: `WHERE ${field} ${operator} ${parsed.normalized}`,
    whereFixedClause,
  };
}
