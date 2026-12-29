import { afterEach, describe, expect, it } from 'vitest';
import { Disposer } from '../../src/core/dom';
import { resolveWallTime, startOfLocalDay } from '../../src/core/timezone';
import { createToolUrlState, parseHashWithAnchor, serializeHashWithAnchor } from '../../src/core/url-state';

describe('core/url-state', () => {
  afterEach(() => {
    history.replaceState(null, '', '/');
  });

  it('preserves leading Carrd section anchors and sibling tool parameters in query mode', () => {
    history.replaceState(null, '', '/?utm_source=c3g&dates.literal=TODAY#cron-section');
    const disposer = new Disposer();
    const cronState = createToolUrlState('cron', true, 'query', () => {}, disposer);

    cronState.write({ expr: '0 0 8 ? * MON-FRI', tz: 'America/Chicago' });

    expect(window.location.hash).toBe('#cron-section');
    const qs = new URLSearchParams(window.location.search);
    expect(qs.get('utm_source')).toBe('c3g');
    expect(qs.get('dates.literal')).toBe('TODAY');
    expect(qs.get('cron.expr')).toBe('0 0 8 ? * MON-FRI');
    expect(qs.get('cron.tz')).toBe('America/Chicago');

    cronState.clear();
    const afterClear = new URLSearchParams(window.location.search);
    expect(afterClear.get('cron.expr')).toBeNull();
    expect(afterClear.get('dates.literal')).toBe('TODAY');
    expect(window.location.hash).toBe('#cron-section');
    disposer.dispose();
  });

  it('reads legacy hash parameters with leading Carrd anchor as fallback', () => {
    history.replaceState(null, '', '/#contact&cron.expr=0%200%2013%20*%20*%20%3F&cron.tz=UTC');
    const disposer = new Disposer();
    const cronState = createToolUrlState('cron', true, 'query', () => {}, disposer);

    expect(cronState.read()).toEqual({
      expr: '0 0 13 * * ?',
      tz: 'UTC',
    });
    disposer.dispose();
  });

  it('binds URL state only to the first mounted instance of the same tool', () => {
    const d1 = new Disposer();
    const d2 = new Disposer();
    const first = createToolUrlState('cron', true, 'query', () => {}, d1);
    const second = createToolUrlState('cron', true, 'query', () => {}, d2);

    expect(first.active).toBe(true);
    expect(second.active).toBe(false);

    d1.dispose();
    d2.dispose();
  });

  it('round-trips hash anchors with parameters cleanly', () => {
    const parsed = parseHashWithAnchor('#tools&dates.literal=LAST_MONTH');
    expect(parsed.anchor).toBe('tools');
    expect(parsed.params.get('dates.literal')).toBe('LAST_MONTH');
    expect(serializeHashWithAnchor(parsed.anchor, parsed.params)).toBe('#tools&dates.literal=LAST_MONTH');
  });
});

describe('core/timezone DST solver', () => {
  it('detects US spring-forward DST gap in America/Chicago (Mar 14, 2027 02:30)', () => {
    const res = resolveWallTime(
      { year: 2027, month: 3, day: 14, hour: 2, minute: 30, second: 0 },
      'America/Chicago'
    );
    expect(res.dstStatus).toBe('gap');
    expect(res.actualWall.hour).toBe(3);
    expect(res.offsetLabel).toBe('UTC-05:00');
  });

  it('detects US fall-back DST duplicate hour in America/Chicago (Nov 1, 2026 01:30)', () => {
    const res = resolveWallTime(
      { year: 2026, month: 11, day: 1, hour: 1, minute: 30, second: 0 },
      'America/Chicago'
    );
    expect(res.dstStatus).toBe('overlap');
    expect(res.secondUtcMs).toBeDefined();
    expect((res.secondUtcMs! - res.utcMs) / 3_600_000).toBe(1);
  });

  it('handles skipped midnight in America/Santiago (Sep 6, 2026 00:00 -> 01:00 -03:00 / 04:00Z)', () => {
    const res = startOfLocalDay({ year: 2026, month: 9, day: 6 }, 'America/Santiago');
    expect(res.dstStatus).toBe('gap');
    expect(new Date(res.utcMs).toISOString()).toBe('2026-09-06T04:00:00.000Z');
    expect(res.actualWall.hour).toBe(1);
  });
});
