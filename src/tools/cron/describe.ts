import { formatClock, MONTH_NAMES, pad2, WEEKDAY_NAMES } from '../../core/timezone';
import { expandStandardField, parseCron, type SegmentNode } from './parse';

const ORD = ' first second third fourth fifth'.split(' ');
const ordD = (n: number) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const join = (a: string[]) => (a.length < 2 ? a[0] || '' : a.length === 2 ? `${a[0]} and ${a[1]}` : `${a.slice(0, -1).join(', ')}, and ${a[a.length - 1]}`);
const fmtS = (segs: SegmentNode[], fn: (v: number) => string, u: string) =>
  join(segs.map(([t, a, b, st, w]) => (!t ? fn(a) : t === 1 ? `${fn(a)} through ${fn(b)}` : `every ${st} ${u}${w ? '' : ' starting ' + fn(a)}`)));

export function describeCron(expr: string, options?: { hour12?: boolean }): string {
  const p = parseCron(expr);
  if (!p.ok || !p.ast) return '';
  const h12 = !options || options.hour12 !== false;
  const [sec, min, hr, dom, mo, dow, yr] = p.ast;

  const time =
    hr[0] === '*'
      ? `Every hour, ${!sec && !min ? 'on the hour' : `at ${min}${sec ? `m ${sec}s` : min === 1 ? ' minute' : ' minutes'} past the hour`}`
      : hr[1].length === 1 && hr[1][0][0] === 2
      ? `Every ${hr[1][0][3]} hours, at :${pad2(min)}`
      : 'At ' + join(expandStandardField(hr, 0, 23).map((h) => formatClock(h, min, sec, h12)));

  const anyM = mo[0] === '*', oneM = mo[0] === 's' && mo[1].length === 1 && !mo[1][0][0] ? mo[1][0][1] : 0;
  const evDay = (dom[0] === '*' && dow[0] === '?') || (dom[0] === '?' && dow[0] === '*');
  const yrP = !yr ? '' : yr[0] === '*' ? ', every year' : ', in ' + fmtS(yr[1], String, 'years');

  if (evDay && anyM) {
    return hr[0] === '*' ? time + yrP + '.' : hr[1].length === 1 && !hr[1][0][0] && !yrP ? `Every day ${time.toLowerCase().replace(/(am|pm)/, (m) => m.toUpperCase())}.` : `${time}, every day${yrP}.`;
  }
  if (oneM && dom[0] === 's' && dom[1].length === 1 && !dom[1][0][0]) return `${time}, on ${MONTH_NAMES[oneM - 1]} ${dom[1][0][1]}${yrP}.`;

  const moP = anyM ? 'of every month' : oneM ? 'of ' + MONTH_NAMES[oneM - 1] : 'in ' + fmtS(mo[0] === 's' ? mo[1] : [], (m) => MONTH_NAMES[m - 1], 'months');
  if (evDay) return `${time}, every day ${moP}${yrP}.`;

  const dayP =
    dom[0] !== '?'
      ? `on ${dom[0] === 'L' ? 'the last day' : dom[0] === 'LW' ? 'the last weekday' : dom[0] === 'W' ? 'the nearest weekday to the ' + ordD(dom[1]) : 'the ' + fmtS(dom[0] === 's' ? dom[1] : [], ordD, 'days')} ${moP}`
      : dow[0] === 'dL'
      ? `on the last ${WEEKDAY_NAMES[dow[1] - 1]} ${moP}`
      : dow[0] === '#'
      ? `on the ${ORD[dow[2]]} ${WEEKDAY_NAMES[dow[1] - 1]} ${moP}`
      : (dow[0] === 'bL'
          ? 'every Saturday'
          : dow[0] === 's' && dow[1].length === 1 && dow[1][0][0] === 1
          ? `${WEEKDAY_NAMES[dow[1][0][1] - 1]} through ${WEEKDAY_NAMES[dow[1][0][2] - 1]}`
          : 'on ' + fmtS(dow[0] === 's' ? dow[1] : [], (d) => WEEKDAY_NAMES[d - 1], 'days')) + (anyM ? '' : ', ' + moP);
  return `${time}, ${dayP}${yrP}.`;
}
