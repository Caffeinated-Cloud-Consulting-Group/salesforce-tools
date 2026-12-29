import { bindAriaInvalid, createAttributionFooter, createLiveAnnouncer } from '../../core/a11y';
import { copyBtn } from '../../core/clipboard';
import { btn, debounce, Disposer, div, el, fld, msgBox, put, setKids, span, uid } from '../../core/dom';
import { icCalendar, icRotate, icShare } from '../../core/icons';
import { createReferenceDrawer, type ReferenceDrawerConfig } from '../../core/reference';
import { mountTracked } from '../../core/registry';
import { ensureToolStyles } from '../../core/styles';
import {
  formatIsoDate,
  getBrowserTimeZone,
  getSupportedTimeZones,
  getWallTimeInZone,
  isValidTimeZone,
  MONTH_NAMES,
  WEEKDAY_NAMES,
} from '../../core/timezone';
import type { AttributionMode, BaseMountOptions, ToolInstance, UrlStateMode } from '../../core/types';
import { createToolUrlState } from '../../core/url-state';
import { DATE_LITERAL_SPECS, LITERAL_CATEGORIES, LITERAL_SPEC_MAP, SOQL_DATE_OPERATORS, type SoqlDateOperator } from './literals';
import { explainDateLiteral, type DateExplanationResult, type SoqlFieldType } from './range';
import datesCss from './styles.css';

export interface DatesMountOptions extends BaseMountOptions {
  defaultLiteral?: string;
  operator?: SoqlDateOperator;
  timeZone?: string;
  weekStart?: number;
  fiscalStartMonth?: number;
  field?: string;
  fieldType?: SoqlFieldType;
}
export type DatesToolInstance = ToolInstance<string, DateExplanationResult>;

const QUICK_LITERALS = ['TODAY', 'YESTERDAY', 'LAST_N_DAYS:30', 'THIS_WEEK', 'LAST_MONTH', 'THIS_QUARTER', 'THIS_FISCAL_YEAR'];

const DATES_REF: ReferenceDrawerConfig = {
  title: 'SOQL Date Literals, Formats & Timezone Reference',
  subtitle: 'At-a-glance boundary cheat sheet, common gotchas & official Salesforce docs',
  cheatTitle: 'Quick Literal Cheat Sheet',
  cheats: [
    { token: 'Time basis', meaning: 'Midnight (00:00:00) in the querying user\u2019s timezone' },
    { token: 'LAST_N_DAYS:n', meaning: 'Includes today (n + 1 calendar days total, same as LAST_90_DAYS)' },
    { token: 'NEXT_N_DAYS:n', meaning: 'Starts tomorrow (excludes today)' },
    { token: 'LAST_N_MONTHS:n', meaning: 'Excludes current month (also WEEKS, QUARTERS & YEARS)' },
    { token: 'Date format', meaning: 'YYYY-MM-DD (unquoted in SOQL WHERE)' },
    { token: 'DateTime format', meaning: 'YYYY-MM-DDThh:mm:ssZ or explicit offset -06:00 (unquoted)' },
  ],
  gotchaTitle: 'Common SOQL Gotchas',
  gotchas: [
    {
      title: 'Use >= to include the current month or quarter',
      detail: 'WHERE CloseDate = LAST_N_MONTHS:3 stops at the end of last month; use >= LAST_N_MONTHS:3 to include this month onward.',
    },
    {
      title: '> and <= compare against the whole span\u2019s edge',
      detail: 'In SOQL, > LAST_WEEK means after last week ends (start of THIS_WEEK), and <= LAST_WEEK means through the end of last week.',
    },
    {
      title: 'Wrap DateTime fields in convertTimezone() when grouping',
      detail: 'CALENDAR_MONTH(CreatedDate) and HOUR_IN_DAY(CreatedDate) bucket in UTC unless written as convertTimezone(CreatedDate).',
    },
    {
      title: 'Valid year window is 1700 through 4000',
      detail: 'SOQL rejects dates outside 1700\u20134000 (system audit fields like CreatedDate start at 1970-01-01T00:00:00Z).',
    },
  ],
  docs: [
    {
      label: 'Date Formats and Date Literals in WHERE',
      source: 'SOQL and SOSL Reference',
      href: 'https://developer.salesforce.com/docs/platform/salesforce-soql-sosl/guide/sforce-api-calls-soql-select-dateformats.html',
    },
    {
      label: 'convertTimezone() in Date Functions',
      source: 'SOQL and SOSL Reference',
      href: 'https://developer.salesforce.com/docs/platform/salesforce-soql-sosl/guide/sforce-api-calls-soql-select-convert-time-zone.html',
    },
  ],
};

const todayIso = (tz: string) => formatIsoDate(getWallTimeInZone(Date.now(), tz));

export function mountDatesTool(target: string | HTMLElement, options?: DatesMountOptions): DatesToolInstance {
  ensureToolStyles('dates', datesCss);
  const o = options || {};

  return mountTracked(target, (host) => {
    const ds = host.dataset, d = new Disposer(), [annEl, say] = createLiveAnnouncer(d);
    const tz0 = o.timeZone || ds.timeZone || '';
    const defTz = tz0 && isValidTimeZone(tz0) ? tz0 : getBrowserTimeZone();
    const defLit = o.defaultLiteral || ds.defaultLiteral || 'LAST_N_DAYS:30';
    const defOp = (o.operator || (ds.operator as SoqlDateOperator) || '=') as SoqlDateOperator;
    const defWk = '' + (o.weekStart !== undefined ? o.weekStart : +(ds.weekStart || 0));
    const defFy = '' + (o.fiscalStartMonth !== undefined ? o.fiscalStartMonth : +(ds.fiscalStartMonth || 1));
    const defFld = o.field || ds.field || 'CreatedDate';
    const defTp: SoqlFieldType = (o.fieldType || ds.fieldType) === 'date' ? 'date' : 'dateTime';
    let cRef = false;

    const mkSel = (opts: Array<[string | number, string]>, val: string, cls?: string) =>
      el('select', { class: cls }, ...opts.map(([v, t]) => el('option', { value: v, selected: '' + v === val }, t)));

    const litInp = el('input', { type: 'text', class: 'sfc-mono', value: defLit, spellcheck: false, autocomplete: 'off' });
    const pickSel = el(
      'select',
      null,
      el('option', { value: '' }, 'Custom / typed expression'),
      ...LITERAL_CATEGORIES.map((cat) =>
        el(
          'optgroup',
          { label: cat },
          ...DATE_LITERAL_SPECS.filter((s) => s.category === cat).map((s) => el('option', { value: s.name }, s.label))
        )
      )
    );
    const nInp = el('input', { type: 'number', class: 'sfc-mono', min: 1, value: 30 });
    const nWrap = fld('Parameter n (integer \u2265 1)', nInp);
    const opSel = mkSel(SOQL_DATE_OPERATORS.map((x) => [x, x]), defOp, 'sfc-mono');
    const refInp = el('input', { type: 'date', class: 'sfc-mono', value: todayIso(defTz) });
    const tzSel = mkSel(getSupportedTimeZones(defTz).map((z) => [z, z]), defTz);
    const wkSel = mkSel(WEEKDAY_NAMES.map((w, i) => [i, w]), defWk);
    const fySel = mkSel(MONTH_NAMES.map((m, i) => [i + 1, `${m} 1`]), defFy);
    const fldInp = el('input', { type: 'text', class: 'sfc-mono', value: defFld, spellcheck: false });
    const tpSel = mkSel([['dateTime', 'DateTime (UTC Z)'], ['date', 'Date (YYYY-MM-DD)']], defTp);

    const quickBar = div(
      'sfc-r',
      ...QUICK_LITERALS.map((p) => btn(p, 'sfc-p', d, () => ((litInp.value = p), render(true))))
    );
    const idE = uid('err'), errBox = el('div', { id: idE }), rightCard = div('sfc-c');

    const binds: Array<[string, HTMLInputElement | HTMLSelectElement, string, (v: string) => boolean]> = [
      ['op', opSel, defOp, (v) => SOQL_DATE_OPERATORS.includes(v as SoqlDateOperator)],
      ['week', wkSel, defWk, (v) => +v >= 0 && +v <= 6],
      ['fiscal', fySel, defFy, (v) => +v >= 1 && +v <= 12],
      ['field', fldInp, defFld, Boolean],
      ['type', tpSel, defTp, (v) => v === 'date' || v === 'dateTime'],
    ];

    const applyP = (p: Record<string, string>) => {
      if (p.literal !== undefined) litInp.value = p.literal;
      if (p.tz && isValidTimeZone(p.tz)) {
        tzSel.value = p.tz;
        if (!p.ref && !cRef) refInp.value = todayIso(p.tz);
      }
      if (p.ref) {
        refInp.value = p.ref;
        cRef = true;
      }
      for (const [k, c, , ok] of binds) if (p[k] && ok(p[k])) c.value = p[k];
    };

    const urlState = createToolUrlState(
      'dates',
      o.hashState !== undefined ? o.hashState : ds.hashState !== 'false',
      (o.urlState || (ds.urlState as UrlStateMode) || 'query') as UrlStateMode,
      (p) => (applyP(p), render(false)),
      d
    );
    applyP(urlState.read());

    const payload = () => {
      const out: Record<string, string | null> = {
        literal: last.ok ? last.normalized : litInp.value,
        ref: cRef ? refInp.value : null,
        tz: tzSel.value !== defTz ? tzSel.value : null,
      };
      for (const [k, c, def] of binds) out[k] = c.value !== def ? c.value : null;
      return out;
    };

    const calc = () =>
      explainDateLiteral(litInp.value, {
        operator: opSel.value as SoqlDateOperator,
        referenceDate: refInp.value,
        timeZone: tzSel.value,
        weekStart: +wkSel.value,
        fiscalStartMonth: +fySel.value,
        field: fldInp.value,
        fieldType: tpSel.value as SoqlFieldType,
      });
    let last = calc();

    const render = (persist: boolean) => {
      const r = (last = calc());
      if (r.ok) {
        opSel.value = r.operator;
        fldInp.value = r.field;
      }
      const normKey = r.ok ? r.normalized : litInp.value.trim().toUpperCase();
      [...quickBar.children].forEach((b, i) => b.classList.toggle('sfc-a', r.ok && r.operator === '=' && QUICK_LITERALS[i] === normKey));

      const [nm, arg] = normKey.split(':');
      const sp = LITERAL_SPEC_MAP.get(nm.trim());
      pickSel.value = sp ? sp.name : '';
      nWrap.hidden = !(sp && sp.parameterized);
      if (sp && sp.parameterized && arg && /^\d+$/.test(arg.trim())) nInp.value = arg.trim();
      if (persist) urlState.write(payload());

      const eTxt = r.error || '', bf = eTxt.includes('field'), br = eTxt.includes('reference');
      bindAriaInvalid(litInp, idE, !r.ok && !bf && !br);
      bindAriaInvalid(fldInp, idE, !r.ok && bf);
      bindAriaInvalid(refInp, idE, !r.ok && br);

      if (!r.ok) {
        setKids(errBox, msgBox('sfc-e', eTxt, r.hint && ' ' + r.hint));
        setKids(
          rightCard,
          div('sfc-h', el('h3', null, 'Resolved Query Window'), span('sfc-t sfc-e', 'Invalid Literal')),
          el('p', { class: 'sfc-m' }, 'Enter a valid SOQL date literal on the left to inspect its local and UTC boundaries.')
        );
        say(eTxt);
        return;
      }

      setKids(errBox);
      const refIso = formatIsoDate(r.referenceDate);
      const [lp, wp] =
        r.operator[0] === '<' ? [0, 50]
        : r.operator[0] === '>' ? [50, 50]
        : r.lastIncludedDate! < refIso ? [12, 34]
        : r.firstDate! > refIso ? [54, 34]
        : r.firstDate === refIso && r.lastIncludedDate === refIso ? [43, 14]
        : [20, 36];

      const codeCard = (k: string, txt: string, pri?: boolean) =>
        div(
          'sfc-code',
          div('sfc-h sfc-code-hd', span('sfc-k', k), copyBtn('Copy', k, () => txt, say, d, pri)),
          el('pre', null, txt)
        );

      setKids(
        rightCard,
        div(
          'sfc-h',
          el('h3', null, 'Resolved Query Window'),
          div(
            'sfc-r',
            r.hasDstShift && span('sfc-t sfc-w', 'DST Shift'),
            copyBtn('Copy literal', 'literal', () => r.normalized, say, d)
          )
        ),
        div(
          'sfc-hero',
          span('sfc-hero-ic', icCalendar()),
          div(
            'sfc-hero-txt',
            span('sfc-k', `${r.normalized}${r.operator !== '=' ? ` \u00B7 Operator ${r.operator}` : ''}`),
            el('b', null, r.summary)
          )
        ),
        div(
          'sfc-b',
          div(
            'sfc-h',
            span('sfc-k', 'Timeline vs. Reference Date'),
            span(
              `sfc-t ${r.operator !== '=' ? '' : r.includesReferenceDate ? 'sfc-o' : 'sfc-w'}`,
              r.operator !== '='
                ? `Operator ${r.operator}`
                : `${r.includesReferenceDate ? 'Includes ref date' : 'Excludes ref date'} (${r.dayCount}d)`
            )
          ),
          div(
            'sfc-dt-wrap',
            div('sfc-dt-ref', span('sfc-dt-tag', `Ref \u00B7 ${refIso}`)),
            el(
              'div',
              { class: 'sfc-dt-tr', 'aria-hidden': true },
              el('div', { class: 'sfc-dt-wn', style: `left:${lp}%;width:${wp}%` }),
              div('sfc-dt-pn')
            ),
            div(
              'sfc-dt-lb',
              span(undefined, `Start: ${r.firstDate}`),
              span(undefined, `Last incl.: ${r.lastIncludedDate}`)
            )
          )
        ),
        div(
          'sfc-2',
          ...[
            [`Local Start (${r.timeZone})`, r.startLocalFormatted],
            [`Local End Excl. (${r.timeZone})`, r.endLocalFormatted],
            ['UTC Start (>=)', r.startUtc],
            ['UTC End Exclusive (<)', r.endUtc],
          ].map(([k, v]) => div('sfc-b', span('sfc-k', k), span('sfc-mono', v)))
        ),
        codeCard('SOQL WHERE (Relative Literal)', r.whereLiteralClause!, true),
        codeCard(`Equivalent Fixed Boundaries (${r.fieldType})`, r.whereFixedClause!),
        ...[...r.dstNotes, ...r.warnings].map((m) => msgBox('sfc-w', m)),
        ...r.notes.map((m) => msgBox('', m))
      );
      say(r.summary);
    };

    const deb = debounce(() => render(true), 95, d);
    d.on(litInp, 'input', deb);
    d.on(fldInp, 'input', deb);
    d.on(pickSel, 'change', () => {
      const sp = LITERAL_SPEC_MAP.get(pickSel.value);
      if (sp) {
        litInp.value = sp.parameterized ? `${sp.name}:${+nInp.value >= 1 ? nInp.value : 7}` : sp.name;
        render(true);
      }
    });
    d.on(nInp, 'input', () => {
      const sp = LITERAL_SPEC_MAP.get(pickSel.value);
      if (sp && sp.parameterized) {
        litInp.value = `${sp.name}:${nInp.value.trim()}`;
        deb();
      }
    });
    d.on(refInp, 'change', () => ((cRef = true), render(true)));
    d.on(tzSel, 'change', () => {
      if (!cRef) refInp.value = todayIso(tzSel.value);
      render(true);
    });
    [opSel, wkSel, fySel, tpSel].forEach((c) => d.on(c, 'change', () => render(true)));

    const resetBtn = put(el('button', { type: 'button' }), icRotate(), span(undefined, 'Reset'));
    d.on(resetBtn, 'click', () => {
      deb.cancel();
      litInp.value = defLit; tzSel.value = defTz; refInp.value = todayIso(defTz); cRef = false;
      for (const [, c, def] of binds) c.value = def;
      urlState.clear(); render(false); say('Reset.', true);
    });

    const leftCard = div(
      'sfc-c',
      div(
        'sfc-h',
        el('h3', null, 'SOQL Date Literal'),
        div(
          'sfc-r',
          copyBtn('Share link', 'share link', () => urlState.buildShareUrl(payload()), say, d, false, icShare),
          resetBtn
        )
      ),
      fld('Date literal or inline WHERE condition', litInp),
      quickBar,
      div('sfc-2', fld('Browse all 44 literals', pickSel), fld('Operator', opSel)),
      nWrap,
      div('sfc-2', fld('Reference date ("today")', refInp), fld('Querying user timezone', tzSel)),
      div(
        'sfc-sub',
        span('sfc-k', 'Org Calendar & SOQL Field Context'),
        div('sfc-2', fld('Locale week starts on', wkSel), fld('Fiscal year starts', fySel)),
        div('sfc-2', fld('SOQL field API name', fldInp), fld('Field data type', tpSel))
      ),
      errBox
    );

    const root = el(
      'div',
      { class: 'sfc-root', 'data-sfc-widget': 'dates' },
      div('sfc-g', leftCard, rightCard),
      createReferenceDrawer(DATES_REF),
      createAttributionFooter((o.attribution || (ds.attribution as AttributionMode)) || 'compact'),
      annEl
    );
    host.appendChild(root);
    render(false);

    return {
      setValue: (v: string) => (deb.cancel(), (litInp.value = '' + (v == null ? '' : v)), render(true)),
      getValue: () => (last.ok ? last.normalized : litInp.value),
      getResult: () => last,
      destroy: () => (d.dispose(), root.remove()),
    };
  });
}
