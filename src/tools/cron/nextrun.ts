import {
  addDays,
  dayOfWeek,
  daysInMonth,
  formatUtcIso,
  formatWallDateTime,
  getBrowserTimeZone,
  getWallTimeInZone,
  isValidTimeZone,
  ld,
  resolveWallTime,
  WEEKDAY_NAMES,
  wt,
  type DstStatus,
} from '../../core/timezone';
import { expandSegments, expandStandardField, parseCron, type DayOfMonthAst, type DayOfWeekAst } from './parse';

export interface NextRunsOptions {
  count?: number;
  from?: Date;
  timeZone?: string;
  hour12?: boolean;
}

export interface RunTime {
  date: Date;
  utcIso: string;
  localFormatted: string;
  weekday: string;
  offsetLabel: string;
  dstStatus: DstStatus;
  dstNote?: string;
}

function matchDay(dom: DayOfMonthAst, dow: DayOfWeekAst, y: number, m: number, d: number): boolean {
  const dim = daysInMonth(y, m);
  if (d > dim) return false;
  const dmOk =
    dom[0] === '?' || dom[0] === '*'
      ? true
      : dom[0] === 'L'
      ? d === dim
      : dom[0] === 'LW'
      ? d === [dim - 2, dim, dim, dim, dim, dim, dim - 1][dayOfWeek(y, m, dim)]
      : dom[0] === 'W'
      ? dom[1] <= dim &&
        (() => {
          const w = dayOfWeek(y, m, dom[1]);
          return d === (w === 6 ? (dom[1] === 1 ? 3 : dom[1] - 1) : !w ? (dom[1] === dim ? dom[1] - 2 : dom[1] + 1) : dom[1]);
        })()
      : expandSegments(dom[1], 1, dim).includes(d);
  if (!dmOk) return false;
  const wd = dayOfWeek(y, m, d) + 1;
  return dow[0] === '?' || dow[0] === '*'
    ? true
    : dow[0] === 'bL'
    ? wd === 7
    : dow[0] === 'dL'
    ? wd === dow[1] && d + 7 > dim
    : dow[0] === '#'
    ? wd === dow[1] && (((d - 1) / 7) | 0) + 1 === dow[2]
    : expandSegments(dow[1], 1, 7).includes(wd);
}

export function nextRuns(expr: string, options?: NextRunsOptions): RunTime[] {
  const o = options || {};
  const count = Math.max(1, Math.min(20, (o.count || 5) | 0));
  const fromMs = +(o.from || new Date());
  const tz = o.timeZone || getBrowserTimeZone();
  const p = !Number.isNaN(fromMs) && isValidTimeZone(tz) ? parseCron(expr) : null;
  if (!p || !p.ok || !p.ast) return [];

  const [sec, min, hr, dom, mo, dow, yr] = p.ast, h12 = o.hour12 !== false;
  const months = new Set(expandStandardField(mo, 1, 12));
  const hours = expandStandardField(hr, 0, 23);
  const years = yr ? new Set(expandStandardField(yr, 1970, 2099)) : null;
  if (!months.size || !hours.length || (years && !years.size)) return [];

  const maxYr = years ? Math.max(...years) : 2099;
  const sw = getWallTimeInZone(fromMs + 1e3, tz);
  let cur = sw.year < 1970 ? ld(1970, 1, 1) : ld(sw.year, sw.month, sw.day);
  const out: RunTime[] = [];
  let idle = 0;

  while (out.length < count && cur.year <= maxYr && cur.year <= 2099) {
    if (years && !years.has(cur.year)) {
      cur = ld(cur.year + 1, 1, 1);
      continue;
    }
    if (!months.has(cur.month)) {
      cur = cur.month === 12 ? ld(cur.year + 1, 1, 1) : ld(cur.year, cur.month + 1, 1);
      continue;
    }
    if (matchDay(dom, dow, cur.year, cur.month, cur.day)) {
      for (const h of hours) {
        const tw = wt(cur.year, cur.month, cur.day, h, min, sec);
        const res = resolveWallTime(tw, tz);
        let ms = res.utcMs;
        if (ms <= fromMs && res.dstStatus === 'overlap' && res.secondUtcMs && res.secondUtcMs > fromMs) ms = res.secondUtcMs;
        if (ms > fromMs && (!out.length || +out[out.length - 1].date !== ms)) {
          idle = 0;
          const dw = res.dstStatus === 'gap' ? res.actualWall : tw;
          out.push({
            date: new Date(ms),
            utcIso: formatUtcIso(ms),
            localFormatted: formatWallDateTime(dw, h12),
            weekday: WEEKDAY_NAMES[dayOfWeek(dw.year, dw.month, dw.day)],
            offsetLabel: res.offsetLabel,
            dstStatus: res.dstStatus,
            dstNote: res.dstStatus === 'gap' ? 'DST gap' : res.dstStatus === 'overlap' ? '2\u00D7 DST' : undefined,
          });
          if (out.length >= count) break;
        }
      }
    } else if (++idle > 3294 && !years) break;
    cur = addDays(cur, 1);
  }
  return out;
}
