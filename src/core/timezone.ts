export interface LocalDate {
  year: number;
  month: number;
  day: number;
}
export interface WallTime extends LocalDate {
  hour: number;
  minute: number;
  second: number;
}
export type DstStatus = 'normal' | 'gap' | 'overlap';
export interface ResolvedInstant {
  utcMs: number;
  offsetMinutes: number;
  offsetLabel: string;
  dstStatus: DstStatus;
  secondUtcMs?: number;
  actualWall: WallTime;
}

export const ld = (year: number, month: number, day: number): LocalDate => ({ year, month, day });
export const wt = (year: number, month: number, day: number, hour = 0, minute = 0, second = 0): WallTime => ({
  year,
  month,
  day,
  hour,
  minute,
  second,
});

const uFmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { ...o, timeZone: 'UTC' });
export const MONTH_NAMES = Array.from({ length: 12 }, (_, i) => uFmt({ month: 'long' }).format(Date.UTC(2026, i, 2)));
export const WEEKDAY_NAMES = Array.from({ length: 7 }, (_, i) => uFmt({ weekday: 'long' }).format(Date.UTC(2026, 1, 1 + i)));

const fmtCache = new Map<string, Intl.DateTimeFormat>();
const N = 'numeric' as const;
const getFmt = (timeZone: string) => {
  let f = fmtCache.get(timeZone);
  if (!f) fmtCache.set(timeZone, (f = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: N, month: N, day: N, hour: N, minute: N, second: N })));
  return f;
};

export function isValidTimeZone(tz: string): boolean {
  try {
    return !!tz && !!getFmt(tz);
  } catch {
    return false;
  }
}

export function getBrowserTimeZone(): string {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return isValidTimeZone(tz) ? tz : 'UTC';
}

export function getSupportedTimeZones(active?: string): string[] {
  const sup = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf;
  return [...new Set([...(active && isValidTimeZone(active) ? [active] : []), getBrowserTimeZone(), 'UTC', 'America/Chicago', ...(sup ? sup.call(Intl, 'timeZone') : [])])];
}

export const isLeapYear = (y: number): boolean => !(y % 4) && (!!(y % 100) || !(y % 400));
export const daysInMonth = (y: number, m: number): number => (m === 2 ? (isLeapYear(y) ? 29 : 28) : 31 - (((m - 1) % 7) % 2));
export const dayOfWeek = (y: number, m: number, d: number): number => new Date(Date.UTC(y, m - 1, d)).getUTCDay();

export function addDays(d: LocalDate, delta: number): LocalDate {
  const t = new Date(Date.UTC(d.year, d.month - 1, d.day + delta));
  return ld(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

export const addMonthsClamped = (y: number, m: number, delta: number, t = y * 12 + m - 1 + delta) => ({
  year: Math.floor(t / 12),
  month: (((t % 12) + 12) % 12) + 1,
});

export const compareLocalDate = (a: LocalDate, b: LocalDate): number => a.year - b.year || a.month - b.month || a.day - b.day;
export const diffCalendarDays = (a: LocalDate, b: LocalDate): number =>
  Math.round((Date.UTC(b.year, b.month - 1, b.day) - Date.UTC(a.year, a.month - 1, a.day)) / 864e5) + 1;

export const pad2 = (n: number): string => (n < 10 ? '0' + n : '' + n);
export const formatIsoDate = (d: LocalDate): string => `${('' + d.year).padStart(4, '0')}-${pad2(d.month)}-${pad2(d.day)}`;

export function parseIsoDate(s: string): LocalDate | null {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s.trim());
  return m && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= daysInMonth(+m[1], +m[2]) ? ld(+m[1], +m[2], +m[3]) : null;
}

export function getWallTimeInZone(ms: number, tz: string): WallTime {
  const m: Record<string, number> = {};
  for (const p of getFmt(tz).formatToParts(ms)) m[p.type] = +p.value;
  return wt(m.year, m.month, m.day, m.hour % 24, m.minute, m.second);
}

const wMs = (w: WallTime) => Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);
const offAt = (ms: number, tz: string) => Math.round((wMs(getWallTimeInZone(ms, tz)) - Math.floor(ms / 1e3) * 1e3) / 6e4);
const fmtOff = (o: number, a = Math.abs(o)) => `UTC${o < 0 ? '-' : '+'}${pad2((a / 60) | 0)}:${pad2(a % 60)}`;

export function resolveWallTime(wall: WallTime, tz: string): ResolvedInstant {
  const nom = wMs(wall), g = nom - offAt(nom, tz) * 6e4;
  const hits = [...new Set([-216e5, 0, 216e5].map((d) => nom - offAt(g + d, tz) * 6e4))]
    .filter((ms) => wMs(getWallTimeInZone(ms, tz)) === nom)
    .sort((a, b) => a - b);
  let ms = hits[0];
  if (!hits.length) {
    let lo = g - 252e5, hi = g + 252e5;
    while (hi - lo > 1e3) {
      const mid = Math.floor((lo + hi) / 2e3) * 1e3;
      if (wMs(getWallTimeInZone(mid, tz)) >= nom) hi = mid;
      else lo = mid;
    }
    ms = hi;
  }
  const o = offAt(ms, tz);
  return {
    utcMs: ms,
    secondUtcMs: hits[1],
    offsetMinutes: o,
    offsetLabel: fmtOff(o),
    dstStatus: !hits.length ? 'gap' : hits.length > 1 ? 'overlap' : 'normal',
    actualWall: hits.length ? wall : getWallTimeInZone(ms, tz),
  };
}

export const startOfLocalDay = (d: LocalDate, tz: string): ResolvedInstant => resolveWallTime(wt(d.year, d.month, d.day), tz);
export const formatUtcIso = (ms: number): string => new Date(ms).toISOString().slice(0, 19) + 'Z';
export const formatClock = (h: number, m: number, s: number, h12 = true): string =>
  h12 ? `${h % 12 || 12}:${pad2(m)}:${pad2(s)} ${h >= 12 ? 'PM' : 'AM'}` : `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
export const formatWallDateTime = (w: WallTime, h12 = true): string => `${formatIsoDate(w)} ${formatClock(w.hour, w.minute, w.second, h12)}`;
