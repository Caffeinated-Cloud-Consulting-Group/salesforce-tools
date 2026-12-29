import { bindAriaInvalid, createAttributionFooter, createLiveAnnouncer } from '../../core/a11y';
import { copyBtn } from '../../core/clipboard';
import { attr, btn, debounce, Disposer, div, el, fld, msgBox, put, setKids, span, uid } from '../../core/dom';
import { icClock, icRotate, icShare } from '../../core/icons';
import { createReferenceDrawer, type ReferenceDrawerConfig } from '../../core/reference';
import { mountTracked } from '../../core/registry';
import { ensureToolStyles } from '../../core/styles';
import { getBrowserTimeZone, getSupportedTimeZones, getWallTimeInZone, isValidTimeZone } from '../../core/timezone';
import type { AttributionMode, BaseMountOptions, ToolInstance, UrlStateMode } from '../../core/types';
import { createToolUrlState } from '../../core/url-state';
import { toApex, toCronTriggerSoql, toSafeRescheduleApex, toSubHourlyApex, VALID_SUB_HOURLY_MINUTES } from './apex';
import { describeCron } from './describe';
import { nextRuns, type RunTime } from './nextrun';
import { DOW_SHORT, expandSegments, FIELD_ORDER, FL, MONTH_SHORT, parseCron, scanTokens, type FieldName, type ParseResult } from './parse';
import cronCss from './styles.css';

export interface CronMountOptions extends BaseMountOptions {
  defaultExpression?: string;
  nextRuns?: number;
  timeZone?: string;
  showBuilder?: boolean;
  showPresets?: boolean;
  hour12?: boolean;
}

export interface CronEvaluationResult {
  parse: ParseResult;
  description: string;
  runs: RunTime[];
  apex: string;
}

export interface CronToolInstance extends ToolInstance<string, CronEvaluationResult> {
  setExpression(expr: string): void;
  getExpression(): string;
}

export const CRON_PRESETS: ReadonlyArray<{ label: string; expr: string }> =
  'Daily at 12 AM|0 0 0 * * ?;Hourly at :05|0 5 * * * ?;Every 4 hours|0 0 0/4 * * ?;Weekdays 8 AM|0 0 8 ? * MON-FRI;Month-end 11 PM|0 0 23 L * ?;Last weekday (LW)|0 0 18 LW * ?;1st Monday (2#1)|0 0 9 ? * 2#1;Last Friday (6L)|0 0 22 ? * 6L'
    .split(';')
    .map((s) => {
      const [label, expr] = s.split('|');
      return { label, expr };
    });

const QK: ReadonlyArray<ReadonlyArray<[string, string]>> = [
  [['0', ':00'], ['15', ':15'], ['30', ':30'], ['45', ':45']],
  [['0', ':00'], ['5', ':05'], ['15', ':15'], ['30', ':30'], ['45', ':45']],
  [['*', 'Every (*)'], ['0/4', 'Every 4h'], ['8', '8 AM'], ['9-17', '9\u20135']],
  [['*', 'Every (*)'], ['?', 'Unused (?)'], ['1', '1st'], ['1/5', '1/5'], ['L', 'Last (L)'], ['LW', 'LW'], ['15W', '15W']],
  [['*', 'Every (*)'], ['1/3', 'Quarterly'], ['JAN-MAR', 'Q1'], ['1,7', 'Jan & Jul']],
  [['?', 'Unused (?)'], ['*', 'Every (*)'], ['MON-FRI', 'Weekdays'], ['2#1', '1st Mon'], ['6L', 'Last Fri'], ['L', 'Sat (L)']],
  [['', 'Omit year'], ['*', 'Every (*)'], ['2027', '2027'], ['2027-2030', '2027\u20132030']],
];

const FIELD_HINTS = [
  'Salesforce requires a single integer 0\u201359 (wildcards and steps like */15 are rejected).',
  'Single integer 0\u201359 only. Need a 15- or 30-minute cadence? Use the Sub-Hourly snippet tab below.',
  'Toggle hours to build a list, or use 0/4 and 9-17 for step and business-hour ranges.',
  'Choosing a Day of month automatically sets Day of week to ? per Salesforce rules.',
  'Accepts 1\u201312 or JAN\u2013DEC with lists (,), ranges (-), and steps (1/3 for quarterly).',
  'Salesforce numbers weekdays 1 = SUN through 7 = SAT (unlike Unix 0 = Sunday).',
  'Optional 7th field (1970\u20132099). Leave omitted or * for recurring annual schedules.',
];

const CRON_REF: ReferenceDrawerConfig = {
  title: 'Salesforce Apex Scheduler Reference & Limits',
  subtitle: 'At-a-glance token cheat sheet, governor limits & official Salesforce docs',
  cheatTitle: 'Quick Token Cheat Sheet',
  cheats: [
    { token: 'Field order', meaning: 'Sec  Min  Hour  Day_of_month  Month  Day_of_week  [Year]' },
    { token: 'Sec & Min', meaning: 'Single number 0\u201359 only (no *, lists, or / steps)' },
    { token: '?', meaning: 'Unused day \u2014 required on either Day of month OR Day of week' },
    { token: '1 \u2013 7', meaning: '1 = Sunday through 7 = Saturday (or SUN\u2013SAT)' },
    { token: 'L / LW', meaning: 'Last day of month / Last Mon\u2013Fri weekday of month' },
    { token: '15W', meaning: 'Nearest Mon\u2013Fri weekday to the 15th (never crosses months)' },
    { token: '6L / 2#1', meaning: 'Last Friday of month / 1st Monday of month (bare L = Sat)' },
  ],
  gotchaTitle: 'Key Limits & Admin Gotchas',
  gotchas: [
    {
      title: 'Max 100 active scheduled jobs per org',
      detail: 'Up to 100 scheduled Apex jobs can be active (WAITING or EXECUTING) at the same time, counting toward the rolling 24-hour async Apex limit.',
    },
    {
      title: 'At most 1 run per hour per cron job',
      detail: 'A single cron string cannot run every 15 or 30 minutes \u2014 use the Sub-Hourly tab above to schedule 2 to 4 staggered hourly jobs.',
    },
    {
      title: 'Evaluated in the scheduling user\u2019s timezone',
      detail: 'Fire times and Daylight Saving Time shifts follow the TimeZoneSidKey of whichever user executed System.schedule.',
    },
    {
      title: 'Not copied during sandbox refreshes',
      detail: 'Re-schedule jobs after refreshing a sandbox, and abort active jobs (or use Safe Reschedule) before deploying edits to their Apex class.',
    },
  ],
  docs: [
    {
      label: 'Apex Scheduler (System.schedule)',
      source: 'Apex Developer Guide',
      href: 'https://developer.salesforce.com/docs/platform/apex-dev/references/apex-dev/apex-scheduler.html',
    },
    {
      label: 'CronTrigger Object Reference',
      source: 'Salesforce Object Reference',
      href: 'https://developer.salesforce.com/docs/atlas.en-us.object_reference.meta/object_reference/sforce_api_objects_crontrigger.html',
    },
  ],
};

const nowDaily = (tz: string) => {
  const w = getWallTimeInZone(Date.now(), tz);
  return `0 ${w.minute} ${w.hour} * * ? *`;
};
const bOpt = (a: boolean | undefined, b: string | undefined) => (a !== undefined ? a : b !== 'false');

export function mountCronTool(target: string | HTMLElement, options?: CronMountOptions): CronToolInstance {
  ensureToolStyles('cron', cronCss);
  const o = options || {};

  return mountTracked(target, (host) => {
    const ds = host.dataset, d = new Disposer(), [annEl, say] = createLiveAnnouncer(d);
    const tz0 = o.timeZone || ds.timeZone || '';
    const defTz = tz0 && isValidTimeZone(tz0) ? tz0 : getBrowserTimeZone();
    const defRuns = Math.max(1, Math.min(20, (o.nextRuns || +(ds.nextRuns || 5) || 5) | 0));
    const showB = bOpt(o.showBuilder, ds.showBuilder), showP = bOpt(o.showPresets, ds.showPresets), h12 = bOpt(o.hour12, ds.hour12);
    const defExp = o.defaultExpression || ds.defaultExpression;

    let initTz = defTz, initExp = defExp || nowDaily(defTz);
    const urlState = createToolUrlState(
      'cron',
      bOpt(o.hashState, ds.hashState),
      (o.urlState || (ds.urlState as UrlStateMode) || 'query') as UrlStateMode,
      (p) => {
        if (p.tz && isValidTimeZone(p.tz)) tzSel.value = p.tz;
        if (p.expr !== undefined) exprInp.value = p.expr;
        evaluate(false, true);
      },
      d
    );
    const initP = urlState.read();
    if (initP.tz && isValidTimeZone(initP.tz)) initTz = initP.tz;
    if (initP.expr !== undefined) initExp = initP.expr;
    else if (!defExp) initExp = nowDaily(initTz);

    let fi = 2, tab = 0, subIv = 15, subCustom = false, soqlPrefix = false;
    let last: CronEvaluationResult = { parse: parseCron(initExp), description: '', runs: [], apex: '' };
    const baseYr = new Date().getFullYear();

    const idEr = uid('err');
    const exprInp = el('input', { type: 'text', class: 'sfc-mono sfc-ce-in', value: initExp, spellcheck: false, autocomplete: 'off' });
    const tzSel = el('select', null, ...getSupportedTimeZones(initTz).map((z) => el('option', { value: z, selected: z === initTz }, z)));
    const runsSel = el('select', null, ...[...new Set([defRuns, 5, 10, 20])].sort((a, b) => a - b).map((c) => el('option', { value: c, selected: c === defRuns }, `Next ${c} runs`)));
    const jobInp = el('input', { type: 'text', value: 'Scheduled Job', spellcheck: false });
    const clsInp = el('input', { type: 'text', class: 'sfc-mono', value: 'MyScheduledClass', spellcheck: false });
    const presetsRow = div(
      'sfc-r',
      ...CRON_PRESETS.map((p) => btn(p.label, 'sfc-p', d, () => ((exprInp.value = p.expr), evaluate(true, true))))
    );
    const tokenStrip = el('div', { class: 'sfc-ct', role: 'group', 'aria-label': 'Cron fields' });
    const errDiv = el('div', { id: idEr });
    const builderHead = div('sfc-cb-hd'), builderPanel = div('sfc-bp');
    const summaryBox = div('sfc-s'), runsBox = div(), apexPre = el('pre', { tabindex: 0, role: 'region', 'aria-label': 'Generated snippet' });

    const curExpr = () => (last.parse.ok ? last.parse.normalized : exprInp.value.trim());
    const payload = () => ({ expr: curExpr(), tz: tzSel.value !== defTz ? tzSel.value : null });

    const mutTokens = (): string[] => {
      const t = scanTokens(exprInp.value).map((x) => x.raw.toUpperCase());
      return t.length === 6 || t.length === 7 ? t : '0 0 8 * * ?'.split(' ');
    };

    const setField = (idx: number, val: string, rebuild?: boolean) => {
      const t = mutTokens();
      if (idx === 6) {
        if (!val) t.length = 6;
        else t[6] = val;
      } else {
        t[idx] = val || '*';
        if (idx === 3) t[5] = t[3] !== '?' ? '?' : t[5] === '?' ? '*' : t[5];
        else if (idx === 5) t[3] = t[5] !== '?' ? '?' : t[3] === '?' ? '*' : t[3];
      }
      exprInp.value = t.join(' ');
      evaluate(true, !!rebuild);
    };

    const renderBuilder = () => {
      if (!showB) return;
      const raw = (mutTokens()[fi] || '').toUpperCase(), full = FL[fi][1], isInt = fi < 2;
      const fInp = el('input', {
        type: isInt ? 'number' : 'text',
        class: 'sfc-mono',
        min: isInt ? 0 : null,
        max: isInt ? 59 : null,
        placeholder: fi === 6 ? 'Omitted' : '',
        value: isInt ? (/^\d+$/.test(raw) && +raw <= 59 ? raw : '0') : raw,
        spellcheck: false,
      });
      d.on(fInp, 'input', () => setField(fi, isInt ? '' + Math.max(0, Math.min(59, (+fInp.value || 0) | 0)) : fInp.value.trim()));

      setKids(
        builderHead,
        div('sfc-r', el('h3', null, 'Interactive Field Builder'), span('sfc-t', `${full} \u00B7 ${fi + 1}/7`)),
        el('label', { class: 'sfc-cb-in' }, span(undefined, 'Token'), span('sfc-sr', ` (${full})`), fInp)
      );

      const quickRow = div(
        'sfc-cq',
        ...QK[fi].map(([v, lbl]) => btn(lbl, `sfc-p${v === raw ? ' sfc-a' : ''}`, d, () => setField(fi, v, true)))
      );

      let grid: HTMLElement;
      if (isInt) {
        grid = el('div', { class: 'sfc-cg', role: 'group', 'aria-label': `${full} 5-unit values` });
        const curNum = /^\d+$/.test(raw) ? +raw : -1;
        for (let v = 0; v < 60; v += 5) {
          const pad = v < 10 ? `0${v}` : '' + v;
          grid.appendChild(
            btn(fi === 1 ? `:${pad}` : pad, 'sfc-cb', d, () => setField(fi, '' + v, true), {
              'aria-pressed': curNum === v,
            })
          );
        }
      } else if (fi < 6) {
        const minB = fi === 2 ? 0 : 1, maxB = [23, 31, 12, 7][fi - 2];
        const names = fi === 4 ? MONTH_SHORT : fi === 5 ? DOW_SHORT : null;
        const tokOf = (v: number) => (names ? names[v] : '' + v);
        const lblOf = (v: number) => (fi === 5 ? `${v} ${DOW_SHORT[v]}` : fi === 2 && v < 10 ? `0${v}` : tokOf(v));
        const a = last.parse.ast, fa = a && [a[2], a[3], a[4], a[5]][fi - 2];
        const sel = new Set<number>(fa && fa[0] === 's' ? expandSegments(fa[1], minB, maxB) : []);
        grid = el(
          'div',
          { class: `sfc-cg${fi === 3 || fi === 5 ? ' sfc-cg7' : ''}`, role: 'group', 'aria-label': `${full} values` },
          ...Array.from({ length: maxB - minB + 1 }, (_, k) => {
            const v = minB + k;
            return btn(
              lblOf(v),
              'sfc-cb',
              d,
              () => {
                const nx = new Set(sel);
                if (nx.has(v) && nx.size > 1) nx.delete(v);
                else nx.add(v);
                setField(fi, [...nx].sort((x, y) => x - y).map(tokOf).join(','), true);
              },
              { 'aria-pressed': sel.has(v) }
            );
          })
        );
      } else {
        const yrs: Array<[string, string]> = [
          ['', 'Omit'],
          ['*', 'Every (*)'],
          ...Array.from({ length: 6 }, (_, k): [string, string] => {
            const y = '' + (baseYr + k);
            return [y, y];
          }),
        ];
        grid = el(
          'div',
          { class: 'sfc-cg sfc-cg4', role: 'group', 'aria-label': 'Year values' },
          ...yrs.map(([v, lbl]) =>
            btn(lbl, 'sfc-cb', d, () => setField(6, v, true), { 'aria-pressed': raw === v })
          )
        );
      }

      setKids(builderPanel, quickRow, grid, el('p', { class: 'sfc-m sfc-ch' }, FIELD_HINTS[fi]));
    };

    const getCode = () => {
      const e = curExpr(), j = jobInp.value, c = clsInp.value;
      return !tab
        ? toApex(e, j, c)
        : tab === 1
        ? toSafeRescheduleApex(e, j, c)
        : tab === 2
        ? toSubHourlyApex(subIv, j, c)
        : toCronTriggerSoql(j, soqlPrefix);
    };

    const TAB_META: ReadonlyArray<[string, string, () => string]> = [
      [
        'System.schedule',
        'Schedules one job with your cron expression above (throws an exception if a job with this name is already scheduled).',
        () => 'Anonymous Apex \u00B7 System.schedule',
      ],
      [
        'Safe Reschedule',
        'Aborts any existing CronTrigger matching this Job Name before calling System.schedule \u2014 safe to re-run during deployments.',
        () => 'Anonymous Apex \u00B7 Abort Existing + Reschedule',
      ],
      [
        'Sub-Hourly',
        'Bypasses Salesforce\u2019s 1-run-per-hour cron limit by scheduling staggered hourly jobs across the hour for your Job Name and Apex Class.',
        () => `Anonymous Apex \u00B7 Staggered Every ${subIv}m`,
      ],
      [
        'CronTrigger SOQL',
        'Queries CronTrigger and CronJobDetail to inspect live job state, TimeZoneSidKey, NextFireTime, and trigger count.',
        () => 'SOQL Query \u00B7 CronTrigger Status & NextFireTime',
      ],
    ];

    const panelId = uid('tabpanel');
    const tabIds = [uid('tab0'), uid('tab1'), uid('tab2'), uid('tab3')];
    const tabDesc = el('p', { class: 'sfc-m sfc-tab-desc' });
    const codeKicker = span('sfc-k');

    const selectTab = (next: number, focusTab?: boolean) => {
      tab = (next + 4) % 4;
      renderCode();
      if (focusTab) (apexTabs.children[tab] as HTMLElement).focus();
    };

    const apexTabs = el(
      'div',
      { class: 'sfc-tabs', role: 'tablist', 'aria-label': 'Apex and CronTrigger snippet tabs' },
      ...TAB_META.map(([lbl], i) =>
        btn(lbl, 'sfc-tab', d, () => selectTab(i), {
          id: tabIds[i],
          role: 'tab',
          'aria-selected': !i,
          'aria-controls': panelId,
          tabindex: !i ? 0 : -1,
        })
      )
    );
    d.on(apexTabs, 'keydown', (ev) => {
      const k = (ev as KeyboardEvent).key;
      if (k === 'ArrowRight' || k === 'ArrowLeft' || k === 'Home' || k === 'End') {
        ev.preventDefault();
        selectTab(k === 'Home' ? 0 : k === 'End' ? 3 : tab + (k === 'ArrowRight' ? 1 : -1), true);
      }
    });

    const bSub15 = btn('Every 15m', 'sfc-p', d, () => ((subCustom = false), (subIv = 15), (customMinSel.value = ''), renderCode()));
    const bSub30 = btn('Every 30m', 'sfc-p', d, () => ((subCustom = false), (subIv = 30), (customMinSel.value = ''), renderCode()));
    const customMinSel = el(
      'select',
      { class: 'sfc-sub-sel', 'aria-label': 'Custom sub-hourly minute interval' },
      el('option', { value: '', disabled: true, hidden: true, selected: true }, 'Every #m'),
      ...VALID_SUB_HOURLY_MINUTES.map((m) => el('option', { value: m }, `Every ${m}m`))
    );
    d.on(customMinSel, 'change', () => {
      const picked = +customMinSel.value;
      if (picked > 0) {
        subCustom = true;
        subIv = picked;
        renderCode();
      }
    });

    const subRow = div('sfc-r', span('sfc-m', 'Cadence:'), bSub15, bSub30, customMinSel);

    const soqlMatchSel = el(
      'select',
      null,
      el('option', { value: 'exact', selected: true }, 'Exact job name (=)'),
      el('option', { value: 'prefix' }, 'Sub-hourly group (LIKE :%)')
    );
    d.on(soqlMatchSel, 'change', () => ((soqlPrefix = soqlMatchSel.value === 'prefix'), renderCode()));

    const clsField = fld('Schedulable Apex class', clsInp);
    const matchField = fld('Job name filter', soqlMatchSel);

    const tabPanel = el(
      'div',
      { id: panelId, class: 'sfc-tabpanel', role: 'tabpanel', 'aria-labelledby': tabIds[0] },
      tabDesc,
      div('sfc-2', fld('Job name', jobInp), clsField, matchField),
      subRow,
      div(
        'sfc-code',
        div('sfc-h sfc-code-hd', codeKicker, copyBtn('Copy snippet', 'snippet', getCode, say, d, true)),
        apexPre
      )
    );

    const renderCode = () => {
      [...apexTabs.children].forEach((b, i) => {
        attr(b as HTMLElement, 'aria-selected', i === tab);
        attr(b as HTMLElement, 'tabindex', i === tab ? 0 : -1);
      });
      attr(tabPanel, 'aria-labelledby', tabIds[tab]);
      tabDesc.textContent = TAB_META[tab][1];
      codeKicker.textContent = TAB_META[tab][2]();
      bSub15.classList.toggle('sfc-a', !subCustom && subIv === 15);
      bSub30.classList.toggle('sfc-a', !subCustom && subIv === 30);
      customMinSel.classList.toggle('sfc-a', subCustom);
      clsField.hidden = tab === 3;
      matchField.hidden = tab !== 3;
      subRow.hidden = tab !== 2;
      apexPre.textContent = getCode();
    };

    const renderTokens = () => {
      const errF = new Set<FieldName | 'expression'>(last.parse.issues.filter((i) => i.level === 'error').map((i) => i.field));
      setKids(
        tokenStrip,
        ...FIELD_ORDER.map((f, i) => {
          const v = last.parse.fields[f] || '\u2014', [sh, fl] = FL[i];
          return put(
            btn('', `sfc-ck${errF.has(f) ? ' sfc-e' : ''}`, d, () => showB && ((fi = i), renderTokens(), renderBuilder()), {
              'aria-pressed': showB ? fi === i : null,
            }),
            span('sfc-cv', v),
            ' ',
            span('sfc-cn', sh),
            sh !== fl && span('sfc-sr', ` (${fl})`)
          );
        })
      );
    };

    const evaluate = (persist: boolean, rebuild: boolean) => {
      const parsed = parseCron(exprInp.value);
      const desc = parsed.ok ? describeCron(parsed.normalized, { hour12: h12 }) : '';
      const runs = parsed.ok ? nextRuns(parsed.normalized, { count: +runsSel.value, timeZone: tzSel.value, hour12: h12 }) : [];
      last = { parse: parsed, description: desc, runs, apex: toApex(parsed.ok ? parsed.normalized : exprInp.value, jobInp.value, clsInp.value) };
      if (persist) urlState.write(payload());

      const norm6 = parsed.ok ? parsed.normalized.replace(/ \*$/, '') : '';
      [...presetsRow.children].forEach((b, i) => b.classList.toggle('sfc-a', CRON_PRESETS[i].expr === norm6));

      renderTokens();
      if (rebuild) renderBuilder();

      const errs = parsed.issues.filter((i) => i.level === 'error');
      bindAriaInvalid(exprInp, idEr, errs.length > 0);
      setKids(
        errDiv,
        ...parsed.issues.map((iss) =>
          msgBox(
            iss.level === 'error' ? 'sfc-e' : 'sfc-w',
            div(
              'sfc-h',
              span(undefined, iss.message),
              iss.fixExpression && btn(`Apply fix: ${iss.fixExpression}`, 'sfc-p sfc-a', d, () => ((exprInp.value = iss.fixExpression!), evaluate(true, true)))
            )
          )
        )
      );

      setKids(
        summaryBox,
        div(
          'sfc-h',
          el('h3', null, 'Schedule Summary'),
          span(`sfc-t ${parsed.ok ? 'sfc-o' : 'sfc-e'}`, parsed.ok ? 'Valid Apex Cron' : 'Invalid Expression')
        ),
        parsed.ok
          ? div(
              'sfc-hero',
              span('sfc-hero-ic', icClock()),
              div('sfc-hero-txt', span('sfc-k', 'Human-Readable Schedule'), el('b', null, desc))
            )
          : el('p', { class: 'sfc-m' }, 'Resolve the highlighted field error on the left to preview upcoming fire times.')
      );
      say(parsed.ok ? desc : errs[0] && errs[0].message);

      setKids(
        runsBox,
        !parsed.ok
          ? el('p', { class: 'sfc-m' }, 'Next fire times appear once the cron expression is valid.')
          : !runs.length
          ? msgBox('sfc-w', '0 upcoming runs before December 31, 2099.')
          : el(
              'ul',
              { class: 'sfc-cl', tabindex: runs.length > 5 ? 0 : null, 'aria-label': runs.length > 5 ? 'Upcoming fire times' : null },
              ...runs.map((r, idx) =>
                el(
                  'li',
                  { class: 'sfc-ci sfc-h' },
                  div('sfc-r', span('sfc-cidx', `#${idx + 1}`), span('sfc-mono', r.localFormatted)),
                  div('sfc-r', span('sfc-m', r.weekday), span('sfc-t', r.offsetLabel), r.dstNote && span('sfc-t sfc-w', r.dstNote))
                )
              )
            )
      );
      renderCode();
    };

    const deb = debounce(() => evaluate(true, true), 95, d);
    d.on(exprInp, 'input', deb);
    d.on(tzSel, 'change', () => evaluate(true, false));
    d.on(runsSel, 'change', () => evaluate(false, false));
    d.on(jobInp, 'input', renderCode);
    d.on(clsInp, 'input', renderCode);

    const resetBtn = put(el('button', { type: 'button' }), icRotate(), span(undefined, 'Reset'));
    d.on(resetBtn, 'click', () => {
      deb.cancel();
      tzSel.value = defTz; runsSel.value = '' + defRuns; exprInp.value = defExp || nowDaily(defTz);
      jobInp.value = 'Scheduled Job'; clsInp.value = 'MyScheduledClass'; tab = 0; subIv = 15; subCustom = false; customMinSel.value = ''; soqlPrefix = false; soqlMatchSel.value = 'exact';
      urlState.clear(); evaluate(false, true); say('Reset.', true);
    });

    // Row 1: Full-width Quick-Start Presets bar
    const presetsCard =
      showP &&
      div(
        'sfc-c sfc-cp-bar',
        div('sfc-h', el('h3', null, 'Common Salesforce Presets'), span('sfc-m', 'Pick a template, then fine-tune any field below')),
        presetsRow
      );

    // Row 2 Left: Unified Cron Expression + directly attached Interactive Field Builder
    const leftCard = div(
      'sfc-c sfc-cron-left',
      div(
        'sfc-h',
        el('h3', null, 'Apex Cron Expression'),
        div(
          'sfc-r',
          copyBtn('Copy cron', 'cron expression', curExpr, say, d),
          copyBtn('Share link', 'share link', () => urlState.buildShareUrl(payload()), say, d, false, icShare),
          resetBtn
        )
      ),
      fld('6- or 7-field System.schedule expression', exprInp),
      tokenStrip,
      errDiv,
      showB && div('sfc-sub', builderHead, builderPanel)
    );

    // Row 2 Right: Unified Schedule Summary + Upcoming Fire Times (matches Left Card height)
    const rightCard = div(
      'sfc-c sfc-cron-right',
      summaryBox,
      div(
        'sfc-sub',
        el('h3', null, 'Upcoming Fire Times'),
        div('sfc-2', fld('Scheduling user timezone', tzSel), fld('Preview count', runsSel)),
        runsBox
      )
    );

    // Row 3: Full-width 4-Tab Apex & CronTrigger Snippets card
    const snippetsCard = div(
      'sfc-c sfc-cron-snippets',
      el('h3', null, 'Apex & CronTrigger Snippets'),
      apexTabs,
      tabPanel
    );

    const root = el(
      'div',
      { class: 'sfc-root', 'data-sfc-widget': 'cron' },
      presetsCard,
      div('sfc-g', leftCard, rightCard),
      snippetsCard,
      createReferenceDrawer(CRON_REF),
      createAttributionFooter((o.attribution || (ds.attribution as AttributionMode)) || 'compact'),
      annEl
    );
    host.appendChild(root);
    evaluate(false, true);

    const setExpression = (e: string) => (deb.cancel(), (exprInp.value = '' + (e == null ? '' : e)), evaluate(true, true));
    return {
      setExpression,
      getExpression: curExpr,
      setValue: setExpression,
      getValue: curExpr,
      getResult: () => last,
      destroy: () => (d.dispose(), root.remove()),
    };
  });
}
