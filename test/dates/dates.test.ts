import { describe, expect, it } from 'vitest';
import { DATE_LITERAL_SPECS, explainDateLiteral } from '../../src/tools/dates/index';

describe('dates/literals & range — spec §5.1 and §5.6', () => {
  it('supports the exact 44 documented SOQL relative date literals', () => {
    expect(DATE_LITERAL_SPECS).toHaveLength(44);
    const uniqueNames = new Set(DATE_LITERAL_SPECS.map((s) => s.name));
    expect(uniqueNames.size).toBe(44);
  });

  const baseOpts = {
    referenceDate: '2026-12-28',
    timeZone: 'America/Chicago',
    weekStart: 0, // Sunday
    fiscalStartMonth: 2, // February
  } as const;

  const tableVectors: Array<[string, string, string, string, string]> = [
    ['YESTERDAY', '2026-12-27', '2026-12-27', '2026-12-27T06:00:00Z', '2026-12-28T06:00:00Z'],
    ['TODAY', '2026-12-28', '2026-12-28', '2026-12-28T06:00:00Z', '2026-12-29T06:00:00Z'],
    ['TOMORROW', '2026-12-29', '2026-12-29', '2026-12-29T06:00:00Z', '2026-12-30T06:00:00Z'],
    ['LAST_WEEK', '2026-12-20', '2026-12-26', '2026-12-20T06:00:00Z', '2026-12-27T06:00:00Z'],
    ['THIS_WEEK', '2026-12-27', '2027-01-02', '2026-12-27T06:00:00Z', '2027-01-03T06:00:00Z'],
    ['NEXT_WEEK', '2027-01-03', '2027-01-09', '2027-01-03T06:00:00Z', '2027-01-10T06:00:00Z'],
    ['LAST_MONTH', '2026-11-01', '2026-11-30', '2026-11-01T05:00:00Z', '2026-12-01T06:00:00Z'],
    ['THIS_MONTH', '2026-12-01', '2026-12-31', '2026-12-01T06:00:00Z', '2027-01-01T06:00:00Z'],
    ['NEXT_MONTH', '2027-01-01', '2027-01-31', '2027-01-01T06:00:00Z', '2027-02-01T06:00:00Z'],
    ['LAST_90_DAYS', '2026-09-29', '2026-12-28', '2026-09-29T05:00:00Z', '2026-12-29T06:00:00Z'],
    ['NEXT_90_DAYS', '2026-12-29', '2027-03-28', '2026-12-29T06:00:00Z', '2027-03-29T05:00:00Z'],
    ['LAST_N_DAYS:2', '2026-12-26', '2026-12-28', '2026-12-26T06:00:00Z', '2026-12-29T06:00:00Z'],
    ['NEXT_N_DAYS:2', '2026-12-29', '2026-12-30', '2026-12-29T06:00:00Z', '2026-12-31T06:00:00Z'],
    ['N_DAYS_AGO:2', '2026-12-26', '2026-12-26', '2026-12-26T06:00:00Z', '2026-12-27T06:00:00Z'],
    ['NEXT_N_WEEKS:2', '2027-01-03', '2027-01-16', '2027-01-03T06:00:00Z', '2027-01-17T06:00:00Z'],
    ['LAST_N_WEEKS:2', '2026-12-13', '2026-12-26', '2026-12-13T06:00:00Z', '2026-12-27T06:00:00Z'],
    ['N_WEEKS_AGO:2', '2026-12-13', '2026-12-19', '2026-12-13T06:00:00Z', '2026-12-20T06:00:00Z'],
    ['NEXT_N_MONTHS:2', '2027-01-01', '2027-02-28', '2027-01-01T06:00:00Z', '2027-03-01T06:00:00Z'],
    ['LAST_N_MONTHS:2', '2026-10-01', '2026-11-30', '2026-10-01T05:00:00Z', '2026-12-01T06:00:00Z'],
    ['N_MONTHS_AGO:2', '2026-10-01', '2026-10-31', '2026-10-01T05:00:00Z', '2026-11-01T05:00:00Z'],
    ['THIS_QUARTER', '2026-10-01', '2026-12-31', '2026-10-01T05:00:00Z', '2027-01-01T06:00:00Z'],
    ['LAST_QUARTER', '2026-07-01', '2026-09-30', '2026-07-01T05:00:00Z', '2026-10-01T05:00:00Z'],
    ['NEXT_QUARTER', '2027-01-01', '2027-03-31', '2027-01-01T06:00:00Z', '2027-04-01T05:00:00Z'],
    ['NEXT_N_QUARTERS:2', '2027-01-01', '2027-06-30', '2027-01-01T06:00:00Z', '2027-07-01T05:00:00Z'],
    ['LAST_N_QUARTERS:2', '2026-04-01', '2026-09-30', '2026-04-01T05:00:00Z', '2026-10-01T05:00:00Z'],
    ['N_QUARTERS_AGO:2', '2026-04-01', '2026-06-30', '2026-04-01T05:00:00Z', '2026-07-01T05:00:00Z'],
    ['THIS_YEAR', '2026-01-01', '2026-12-31', '2026-01-01T06:00:00Z', '2027-01-01T06:00:00Z'],
    ['LAST_YEAR', '2025-01-01', '2025-12-31', '2025-01-01T06:00:00Z', '2026-01-01T06:00:00Z'],
    ['NEXT_YEAR', '2027-01-01', '2027-12-31', '2027-01-01T06:00:00Z', '2028-01-01T06:00:00Z'],
    ['NEXT_N_YEARS:2', '2027-01-01', '2028-12-31', '2027-01-01T06:00:00Z', '2029-01-01T06:00:00Z'],
    ['LAST_N_YEARS:2', '2024-01-01', '2025-12-31', '2024-01-01T06:00:00Z', '2026-01-01T06:00:00Z'],
    ['N_YEARS_AGO:2', '2024-01-01', '2024-12-31', '2024-01-01T06:00:00Z', '2025-01-01T06:00:00Z'],
    ['THIS_FISCAL_QUARTER', '2026-11-01', '2027-01-31', '2026-11-01T05:00:00Z', '2027-02-01T06:00:00Z'],
    ['LAST_FISCAL_QUARTER', '2026-08-01', '2026-10-31', '2026-08-01T05:00:00Z', '2026-11-01T05:00:00Z'],
    ['NEXT_FISCAL_QUARTER', '2027-02-01', '2027-04-30', '2027-02-01T06:00:00Z', '2027-05-01T05:00:00Z'],
    ['NEXT_N_FISCAL_QUARTERS:2', '2027-02-01', '2027-07-31', '2027-02-01T06:00:00Z', '2027-08-01T05:00:00Z'],
    ['LAST_N_FISCAL_QUARTERS:2', '2026-05-01', '2026-10-31', '2026-05-01T05:00:00Z', '2026-11-01T05:00:00Z'],
    ['N_FISCAL_QUARTERS_AGO:2', '2026-05-01', '2026-07-31', '2026-05-01T05:00:00Z', '2026-08-01T05:00:00Z'],
    ['THIS_FISCAL_YEAR', '2026-02-01', '2027-01-31', '2026-02-01T06:00:00Z', '2027-02-01T06:00:00Z'],
    ['LAST_FISCAL_YEAR', '2025-02-01', '2026-01-31', '2025-02-01T06:00:00Z', '2026-02-01T06:00:00Z'],
    ['NEXT_FISCAL_YEAR', '2027-02-01', '2028-01-31', '2027-02-01T06:00:00Z', '2028-02-01T06:00:00Z'],
    ['NEXT_N_FISCAL_YEARS:2', '2027-02-01', '2029-01-31', '2027-02-01T06:00:00Z', '2029-02-01T06:00:00Z'],
    ['LAST_N_FISCAL_YEARS:2', '2024-02-01', '2026-01-31', '2024-02-01T06:00:00Z', '2026-02-01T06:00:00Z'],
    ['N_FISCAL_YEARS_AGO:2', '2024-02-01', '2025-01-31', '2024-02-01T06:00:00Z', '2025-02-01T06:00:00Z'],
  ];

  it.each(tableVectors)('calculates %s accurately', (literal, expFirst, expLast, expStartUtc, expEndUtc) => {
    const res = explainDateLiteral(literal, baseOpts);
    expect(res.ok).toBe(true);
    expect(res.firstDate).toBe(expFirst);
    expect(res.lastIncludedDate).toBe(expLast);
    expect(res.startUtc).toBe(expStartUtc);
    expect(res.endUtc).toBe(expEndUtc);
  });

  it('covers all additional §5.6 locale, DST, leap-year, fiscal-boundary, and error cases', () => {
    const monWeek = explainDateLiteral('THIS_WEEK', { ...baseOpts, weekStart: 1 });
    expect([monWeek.firstDate, monWeek.lastIncludedDate]).toEqual(['2026-12-28', '2027-01-03']);

    const satWeek = explainDateLiteral('THIS_WEEK', { ...baseOpts, weekStart: 6 });
    expect([satWeek.firstDate, satWeek.lastIncludedDate]).toEqual(['2026-12-26', '2027-01-01']);

    const tokyo = explainDateLiteral('TODAY', { ...baseOpts, timeZone: 'Asia/Tokyo' });
    expect([tokyo.startUtc, tokyo.endUtc]).toEqual(['2026-12-27T15:00:00Z', '2026-12-28T15:00:00Z']);

    const dstSpring = explainDateLiteral('TODAY', { ...baseOpts, referenceDate: '2027-03-14' });
    expect([dstSpring.startUtc, dstSpring.endUtc, dstSpring.hasDstShift]).toEqual([
      '2027-03-14T06:00:00Z',
      '2027-03-15T05:00:00Z',
      true,
    ]);

    const dstFall = explainDateLiteral('TODAY', { ...baseOpts, referenceDate: '2026-11-01' });
    expect([dstFall.startUtc, dstFall.endUtc, dstFall.hasDstShift]).toEqual([
      '2026-11-01T05:00:00Z',
      '2026-11-02T06:00:00Z',
      true,
    ]);

    const santiago = explainDateLiteral('TODAY', {
      ...baseOpts,
      referenceDate: '2026-09-06',
      timeZone: 'America/Santiago',
    });
    expect(santiago.startUtc).toBe('2026-09-06T04:00:00Z');
    expect(santiago.hasDstShift).toBe(true);

    const jan1 = explainDateLiteral('LAST_N_DAYS:1', { ...baseOpts, referenceDate: '2027-01-01' });
    expect([jan1.firstDate, jan1.lastIncludedDate]).toEqual(['2026-12-31', '2027-01-01']);

    const leapDay = explainDateLiteral('N_DAYS_AGO:1', { ...baseOpts, referenceDate: '2028-03-01' });
    expect([leapDay.firstDate, leapDay.lastIncludedDate]).toEqual(['2028-02-29', '2028-02-29']);

    const leapMonth = explainDateLiteral('LAST_MONTH', { ...baseOpts, referenceDate: '2028-03-01' });
    expect([leapMonth.firstDate, leapMonth.lastIncludedDate]).toEqual(['2028-02-01', '2028-02-29']);

    const fyEnd = explainDateLiteral('THIS_FISCAL_YEAR', { ...baseOpts, referenceDate: '2027-01-31' });
    expect([fyEnd.firstDate, fyEnd.lastIncludedDate]).toEqual(['2026-02-01', '2027-01-31']);

    const fyStart = explainDateLiteral('THIS_FISCAL_YEAR', { ...baseOpts, referenceDate: '2027-02-01' });
    expect([fyStart.firstDate, fyStart.lastIncludedDate]).toEqual(['2027-02-01', '2028-01-31']);

    const last5Years = explainDateLiteral('LAST_N_YEARS:5', baseOpts);
    expect([last5Years.firstDate, last5Years.lastIncludedDate]).toEqual(['2021-01-01', '2025-12-31']);
    expect(last5Years.warnings.length).toBeGreaterThan(0);

    const spacedLower = explainDateLiteral('last_n_days : 2', baseOpts);
    expect(spacedLower.ok).toBe(true);
    expect(spacedLower.normalized).toBe('LAST_N_DAYS:2');

    for (const bad of [
      'LAST_N_DAYS',
      'LAST_N_DAYS:0',
      'LAST_N_DAYS:-1',
      'LAST_N_DAYS:1.5',
      'TODAY:3',
      'NEXT_N_DAYS_AGO:2',
      'LAST_N_YEARS:5000',
    ]) {
      expect(explainDateLiteral(bad, baseOpts).ok).toBe(false);
    }

    // Optional SOQL :0 runtime inspection mode
    const zeroDays = explainDateLiteral('LAST_N_DAYS:0', { ...baseOpts, allowZero: true });
    expect(zeroDays.ok).toBe(true);
    expect(zeroDays.firstDate).toBe('2026-12-28');
  });

  it('supports all 7 SOQL comparison operators and inline WHERE expression parsing', () => {
    const inline = explainDateLiteral('WHERE CloseDate >= LAST_N_MONTHS:2', {
      ...baseOpts,
      fieldType: 'date',
    });
    expect(inline.ok).toBe(true);
    expect(inline.field).toBe('CloseDate');
    expect(inline.operator).toBe('>=');
    expect(inline.whereLiteralClause).toBe('WHERE CloseDate >= LAST_N_MONTHS:2');
    expect(inline.whereFixedClause).toBe('WHERE CloseDate >= 2026-10-01');

    expect(explainDateLiteral('LAST_WEEK', { ...baseOpts, operator: '>' }).whereFixedClause).toBe(
      'WHERE CreatedDate >= 2026-12-27T06:00:00Z'
    );
    expect(explainDateLiteral('LAST_WEEK', { ...baseOpts, operator: '<=' }).whereFixedClause).toBe(
      'WHERE CreatedDate < 2026-12-27T06:00:00Z'
    );
    expect(explainDateLiteral('TODAY', { ...baseOpts, operator: '<' }).whereFixedClause).toBe(
      'WHERE CreatedDate < 2026-12-28T06:00:00Z'
    );
    expect(explainDateLiteral('TODAY', { ...baseOpts, operator: '!=' }).whereFixedClause).toContain(
      'OR CreatedDate = NULL'
    );
  });
});
