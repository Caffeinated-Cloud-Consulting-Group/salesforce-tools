import { describe, expect, it } from 'vitest';
import {
  describeCron,
  mountCronTool,
  nextRuns,
  parseCron,
  toApex,
  toSafeRescheduleApex,
  toSubHourlyApex,
} from '../../src/tools/cron/index';

// Reference point: Mon Dec 28, 2026, 12:00:00 CST (America/Chicago = UTC-06:00 => 18:00:00Z)
const REF_FROM = new Date('2026-12-28T18:00:00Z');
const TZ = 'America/Chicago';

describe('cron/parse, validate, describe, nextRuns', () => {
  it('evaluates official Salesforce examples and calendar rules accurately', () => {
    // Daily at 1 PM
    expect(describeCron('0 0 13 * * ?')).toBe('Every day at 1:00:00 PM.');
    const rDaily = nextRuns('0 0 13 * * ?', { from: REF_FROM, timeZone: TZ, count: 2, hour12: false });
    expect(rDaily.map((r) => r.localFormatted)).toEqual([
      '2026-12-28 13:00:00',
      '2026-12-29 13:00:00',
    ]);

    // Optional year wildcard equivalence
    const rDailyWithYear = nextRuns('0 0 13 * * ? *', { from: REF_FROM, timeZone: TZ, count: 2, hour12: false });
    expect(rDailyWithYear.map((r) => r.localFormatted)).toEqual(rDaily.map((r) => r.localFormatted));

    // Hourly at :05
    expect(describeCron('0 5 * * * ?')).toBe('Every hour, at 5 minutes past the hour.');
    const rHourly = nextRuns('0 5 * * * ?', { from: REF_FROM, timeZone: TZ, count: 3, hour12: false });
    expect(rHourly.map((r) => r.localFormatted)).toEqual([
      '2026-12-28 12:05:00',
      '2026-12-28 13:05:00',
      '2026-12-28 14:05:00',
    ]);

    // Last Friday at 10 PM (Dec 25 2026 is past -> Jan 29 2027, Feb 26 2027)
    const r6L = nextRuns('0 0 22 ? * 6L', { from: REF_FROM, timeZone: TZ, count: 2, hour12: false });
    expect(r6L.map((r) => r.localFormatted)).toEqual(['2027-01-29 22:00:00', '2027-02-26 22:00:00']);

    // Weekdays at 10 AM (Dec 28 10:00 is past -> Dec 29, 30, 31, Jan 1, Jan 4)
    const rWeekdays = nextRuns('0 0 10 ? * MON-FRI', { from: REF_FROM, timeZone: TZ, count: 5, hour12: false });
    expect(rWeekdays.map((r) => r.localFormatted)).toEqual([
      '2026-12-29 10:00:00',
      '2026-12-30 10:00:00',
      '2026-12-31 10:00:00',
      '2027-01-01 10:00:00',
      '2027-01-04 10:00:00',
    ]);

    // Past year 2010: valid syntax with warning and 0 runs
    const pastYear = parseCron('0 0 20 * * ? 2010', { referenceYear: 2026 });
    expect(pastYear.ok).toBe(true);
    expect(pastYear.issues.some((i) => i.code === 'YEAR_IN_PAST')).toBe(true);
    expect(nextRuns('0 0 20 * * ? 2010', { from: REF_FROM, timeZone: TZ })).toHaveLength(0);

    // Feb 13 at 8 AM
    expect(describeCron('0 0 8 13 2 ?')).toContain('on February 13');
    expect(nextRuns('0 0 8 13 2 ?', { from: REF_FROM, timeZone: TZ, count: 1, hour12: false })[0].localFormatted).toBe(
      '2027-02-13 08:00:00'
    );

    // Last day of every month & Leap Year Feb 29 2028
    expect(
      nextRuns('0 0 0 L * ?', { from: REF_FROM, timeZone: TZ, count: 3, hour12: false }).map((r) => r.localFormatted)
    ).toEqual(['2026-12-31 00:00:00', '2027-01-31 00:00:00', '2027-02-28 00:00:00']);

    expect(
      nextRuns('0 0 0 L 2 ?', { from: REF_FROM, timeZone: TZ, count: 3, hour12: false }).map((r) => r.localFormatted)
    ).toEqual(['2027-02-28 00:00:00', '2028-02-29 00:00:00', '2029-02-28 00:00:00']);

    // LW (last weekday of month: Jan 31 2027 is Sunday -> Fri Jan 29)
    expect(
      nextRuns('0 0 18 LW * ?', { from: REF_FROM, timeZone: TZ, count: 2, hour12: false }).map((r) => r.localFormatted)
    ).toEqual(['2026-12-31 18:00:00', '2027-01-29 18:00:00']);

    // 2#1 (First Monday) and 2L (Last Monday)
    expect(
      nextRuns('0 0 9 ? * 2#1', { from: REF_FROM, timeZone: TZ, count: 2, hour12: false }).map((r) => r.localFormatted)
    ).toEqual(['2027-01-04 09:00:00', '2027-02-01 09:00:00']);
    expect(
      nextRuns('0 0 9 ? * 2L', { from: REF_FROM, timeZone: TZ, count: 1, hour12: false })[0].localFormatted
    ).toBe('2027-01-25 09:00:00');

    // Bare L (every Saturday) vs 7L (last Saturday of month)
    const bareL = nextRuns('0 0 6 ? * L', { from: REF_FROM, timeZone: TZ, count: 2, hour12: false });
    expect(bareL.map((r) => r.localFormatted)).toEqual(['2027-01-02 06:00:00', '2027-01-09 06:00:00']);
    const sevenL = nextRuns('0 0 6 ? * 7L', { from: REF_FROM, timeZone: TZ, count: 2, hour12: false });
    expect(sevenL.map((r) => r.localFormatted)).toEqual(['2027-01-30 06:00:00', '2027-02-27 06:00:00']);

    // 1W (May 1 2027 is Saturday -> Mon May 3 2027) & 20W (Feb 20 2027 is Saturday -> Fri Feb 19 2027)
    const runs1W = nextRuns('0 0 7 1W * ?', { from: new Date('2027-04-20T00:00:00Z'), timeZone: TZ, count: 1, hour12: false });
    expect(runs1W[0].localFormatted).toBe('2027-05-03 07:00:00');
    const runs20W = nextRuns('0 0 7 20W * ?', { from: new Date('2027-02-01T00:00:00Z'), timeZone: TZ, count: 1, hour12: false });
    expect(runs20W[0].localFormatted).toBe('2027-02-19 07:00:00');

    // Day 31 skips short months; Feb 30 warns and has 0 upcoming runs
    const runs31 = nextRuns('0 0 0 31 * ?', { from: REF_FROM, timeZone: TZ, count: 3, hour12: false });
    expect(runs31.map((r) => r.localFormatted)).toEqual([
      '2026-12-31 00:00:00',
      '2027-01-31 00:00:00',
      '2027-03-31 00:00:00',
    ]);
    const feb30 = parseCron('0 0 0 30 2 ?');
    expect(feb30.ok).toBe(true);
    expect(feb30.issues.some((i) => i.code === 'IMPOSSIBLE_CALENDAR_DATE')).toBe(true);
    expect(nextRuns('0 0 0 30 2 ?', { from: REF_FROM, timeZone: TZ })).toHaveLength(0);

    // Steps, lists, hour ranges, lowercase normalization, MON#1 warning
    expect(parseCron('0 0 0 1/5 * ?').ok).toBe(true);
    expect(parseCron('0 0 8 ? * MON,WED,FRI').ok).toBe(true);
    expect(parseCron('0 0 8-10 ? * *').ok).toBe(true);
    expect(parseCron('0 0 12 ? * SUN').ok).toBe(true);
    expect(parseCron('0 0 8-10,14-16 ? * MON-WED,FRI').ok).toBe(true);
    expect(parseCron('0 0 */4 * * ?').ok).toBe(true);

    const lower = parseCron('0 0 8 ? * mon-fri');
    expect(lower.ok).toBe(true);
    expect(lower.normalized).toBe('0 0 8 ? * MON-FRI');

    const monHash = parseCron('0 0 8 ? * MON#1');
    expect(monHash.ok).toBe(true);
    expect(monHash.issues.some((i) => i.code === 'NAME_BEFORE_HASH')).toBe(true);
  });

  it('rejects all invalid Salesforce cron expressions with targeted field errors and fixes', () => {
    const bothDays = parseCron('0 2 9 * * 1-5');
    expect(bothDays.ok).toBe(false);
    expect(bothDays.issues.some((i) => i.code === 'BOTH_DAY_FIELDS_SPECIFIED')).toBe(true);
    expect(bothDays.issues[0].fixExpression).toBe('0 2 9 ? * 1-5');

    const bothQ = parseCron('0 2 9 ? * ?');
    expect(bothQ.ok).toBe(false);
    expect(bothQ.issues.some((i) => i.code === 'BOTH_DAY_FIELDS_QUESTION')).toBe(true);

    const minStep = parseCron('0 0/30 * * * ?');
    expect(minStep.ok).toBe(false);
    expect(minStep.issues.some((i) => i.field === 'minutes' && i.level === 'error')).toBe(true);
    expect(minStep.issues.some((i) => i.code === 'SUB_HOUR_FREQUENCY')).toBe(true);

    for (const invalid of [
      '* 0 8 * * ?',
      '0 0 24 * * ?',
      '0 60 8 * * ?',
      '0 0 8 32 * ?',
      '0 0 8 ? 13 ?',
      '0 0 8 L-3 * ?',
      '0 0 8 1,L * ?',
      '0 0 8 1,15W * ?',
      '0 0 8 ? * 2#6',
      '0 0 8 ? * FRIL',
      '0 0 8 ? * 2#1,2#3',
      '0 0 8 * * ? 2100',
      '0 0 8 ? * 0',
      '0 0 8 ? * FRI-MON',
    ]) {
      expect(parseCron(invalid).ok).toBe(false);
    }

    // 5-field Unix cron auto-rescue
    const unix5 = parseCron('0 9 * * 1-5');
    expect(unix5.ok).toBe(false);
    expect(unix5.issues[0].fixExpression).toBe('0 0 9 ? * MON-FRI');
  });

  it('flags DST spring-forward gaps and fall-back duplicate runs in America/Chicago', () => {
    const springRuns = nextRuns('0 30 2 * * ?', {
      from: new Date('2027-03-14T05:00:00Z'),
      timeZone: TZ,
      count: 1,
    });
    expect(springRuns[0].dstStatus).toBe('gap');

    const fallRuns = nextRuns('0 30 1 * * ?', {
      from: new Date('2026-11-01T04:00:00Z'),
      timeZone: TZ,
      count: 1,
    });
    expect(fallRuns[0].dstStatus).toBe('overlap');
  });

  it('sanitizes Apex identifiers and string literals safely', () => {
    expect(toApex('0 0 8 ? * MON-FRI', "Team's Sync", '123My_Class!$')).toBe(
      "System.schedule('Team\\'s Sync', '0 0 8 ? * MON-FRI', new Job_123My_Class());"
    );
    expect(toSafeRescheduleApex('0 0 8 ? * MON-FRI', 'Nightly', 'NightlyJob')).toContain('System.abortJob');
    expect(toSubHourlyApex(15, 'Sync', 'SyncJob').split('\n')).toHaveLength(4);
    expect(toSubHourlyApex(2, 'Sync', 'SyncJob').split('\n')).toHaveLength(30);
  });

  it('synchronizes UI input, token strip, and builder cleanly', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const inst = mountCronTool(host, { defaultExpression: '0 0 8 ? * MON-FRI', hashState: false });
    expect(inst.getExpression()).toBe('0 0 8 ? * MON-FRI');
    expect(host.textContent).toContain('Monday through Friday');

    inst.setExpression('0 5 * * * ?');
    expect(inst.getResult().description).toBe('Every hour, at 5 minutes past the hour.');
    inst.destroy();
    document.body.removeChild(host);
  });
});
