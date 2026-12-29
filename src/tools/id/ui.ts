import { bindAriaInvalid, createAttributionFooter, createLiveAnnouncer } from '../../core/a11y';
import { copyBtn } from '../../core/clipboard';
import { attr, btn, debounce, Disposer, div, el, fld, msgBox, put, setKids, span, uid } from '../../core/dom';
import { icDownload, icHash, icRotate, icSparkles } from '../../core/icons';
import { createReferenceDrawer, type ReferenceDrawerConfig } from '../../core/reference';
import { mountTracked } from '../../core/registry';
import { ensureToolStyles } from '../../core/styles';
import type { AttributionMode, BaseMountOptions, ToolInstance } from '../../core/types';
import { convertBulk, convertId, type BulkConversionResult, type IdConversionResult } from './convert';
import idCss from './styles.css';

export type IdToolMode = 'single' | 'bulk';
export interface IdMountOptions extends BaseMountOptions {
  mode?: IdToolMode;
}
export interface IdToolInstance extends ToolInstance<string, IdConversionResult | BulkConversionResult | null> {
  setMode(mode: IdToolMode): void;
  getMode(): IdToolMode;
}

const S1 = '001Ab00000XyZ12';
const S_LOWER = '001ab00000xyz12iaf';
const S_URL = 'https://example.lightning.force.com/lightning/r/Account/001Ab00000XyZ12IAF/view';
const SN = `${S1}\n${S_LOWER}\n'00300000003T2PG',\nhttps://example.my.salesforce.com/001xa000003DIlo`;

const ID_REF: ReferenceDrawerConfig = {
  title: 'Salesforce Record ID & CASESAFEID Reference',
  subtitle: 'At-a-glance 15 vs. 18 cheat sheet, checksum rules & official Salesforce docs',
  cheatTitle: 'Quick ID Cheat Sheet',
  cheats: [
    { token: '15-char ID', meaning: 'Case-sensitive \u00B7 Standard reports, Classic URLs & formulas' },
    { token: '18-char ID', meaning: 'Case-safe (CASESAFEID) \u00B7 Flows, SOQL, APIs & spreadsheets' },
    { token: 'Chars 1\u20133', meaning: 'Object prefix (001 Account, 003 Contact, 006 Opp, 500 Case)' },
    { token: 'Chars 16\u201318', meaning: '3 base-32 chars encoding uppercase A\u2013Z positions in 5-char chunks' },
    { token: 'A\u2013Z, 0\u20135', meaning: 'Valid checksum suffix characters (0 \u2192 A, 25 \u2192 Z, 26 \u2192 0, 31 \u2192 5)' },
  ],
  gotchaTitle: 'Admin Tips & Privacy Guarantees',
  gotchas: [
    {
      title: 'Always use 18-char IDs in Excel & BI joins',
      detail: 'VLOOKUP, XLOOKUP, PivotTables, and most warehouses ignore letter case and can match the wrong record on 15-character IDs.',
    },
    {
      title: 'Repairs lowercased or uppercased 18-char IDs',
      detail: 'If an external tool flattens letter casing on an 18-char ID, its 3-character suffix restores the original casing (Apex Id.valueOf).',
    },
    {
      title: 'Validates structure, not org existence',
      detail: 'Checksum verification catches typos and impossible digit bits offline without connecting to your Salesforce org.',
    },
    {
      title: '100% local \u2014 never touches the URL or network',
      detail: 'Pasted record IDs and URLs stay strictly in browser memory and are never written to URL query parameters.',
    },
  ],
  docs: [
    {
      label: 'System.Id Class (to15, valueOf)',
      source: 'Apex Reference Guide',
      href: 'https://developer.salesforce.com/docs/platform/apex-ref/references/apex-ref/apex-methods-system-id.html',
    },
    {
      label: 'Convert a 15-Char ID to 18-Char',
      source: 'Salesforce Help',
      href: 'https://help.salesforce.com/s/articleView?id=000385066&language=en_US&type=1',
    },
    {
      label: 'CASESAFEID Formula Field Guide',
      source: 'Salesforce Help',
      href: 'https://help.salesforce.com/s/articleView?id=000385585&language=en_US&type=1',
    },
  ],
};

function renderGroupedId(id15: string, suffix?: string): HTMLElement {
  // Contiguous spans with CSS spacing (no whitespace text nodes) so textContent equals the exact ID string.
  return div(
    'sfc-id-v',
    span('sfc-id-g', id15.slice(0, 5)),
    span('sfc-id-g', id15.slice(5, 10)),
    span('sfc-id-g', id15.slice(10, 15)),
    suffix && span('sfc-id-s', suffix)
  );
}

function renderChunkChars(chunk: string): HTMLElement {
  return span(
    'sfc-mono sfc-id-ch',
    ...[...chunk].map((ch) => span(ch >= 'A' && ch <= 'Z' ? 'sfc-id-up' : undefined, ch))
  );
}

export function mountIdTool(target: string | HTMLElement, options?: IdMountOptions): IdToolInstance {
  ensureToolStyles('id', idCss);
  const o = options || {};

  return mountTracked(target, (host) => {
    const ds = host.dataset, d = new Disposer(), [annEl, say] = createLiveAnnouncer(d);
    let mode: IdToolMode = (o.mode || ds.mode) === 'bulk' ? 'bulk' : 'single';
    let val = '', last: IdConversionResult | BulkConversionResult | null = null;

    const b1 = btn('Single ID', '', d, () => ((mode = 'single'), sync()));
    const bN = btn('Bulk (up to 1,000)', '', d, () => ((mode = 'bulk'), sync()));
    const eId = uid('err');
    const sInp = el('input', {
      type: 'text',
      class: 'sfc-mono',
      placeholder: `e.g. ${S1} or Lightning record URL`,
      spellcheck: false,
      autocomplete: 'off',
    });
    const mInp = el('textarea', {
      class: 'sfc-mono',
      rows: 5,
      placeholder: 'Paste one 15/18-char ID, quoted SOQL list item, or Salesforce URL per line\u2026',
      spellcheck: false,
    });
    const sWrap = fld('Salesforce record ID, quoted SOQL token, or record URL', sInp);
    const mWrap = fld('Record IDs or URLs (one per line, up to 1,000)', mInp);
    const quickRow = div('sfc-r');
    const errBox = el('div', { id: eId }), outCard = div('sfc-c');

    const loadVal = (v: string) => {
      deb.cancel();
      val = v;
      sync();
    };

    const run = () => {
      setKids(errBox);
      const is1 = mode === 'single';
      if (!val.replace(/[\s\u00A0]+/g, '')) {
        last = null;
        bindAriaInvalid(is1 ? sInp : mInp, eId, false);
        setKids(
          outCard,
          div('sfc-h', el('h3', null, is1 ? 'Converted Record ID' : 'Bulk Conversion Results'), span('sfc-t', 'Waiting for input')),
          div(
            'sfc-hero',
            span('sfc-hero-ic', icHash()),
            div(
              'sfc-hero-txt',
              span('sfc-k', 'Instant Local Conversion'),
              el('b', null, is1 ? 'Paste a 15- or 18-character ID or Salesforce URL to inspect & convert.' : 'Paste up to 1,000 IDs, SOQL IN (...) items, or URLs to batch-convert.'),
              el('p', { class: 'sfc-m' }, 'Automatically strips quotes/commas, extracts record IDs from Lightning & Classic URLs, and repairs corrupted letter casing.')
            )
          )
        );
        return;
      }

      if (is1) {
        const r = (last = convertId(val));
        bindAriaInvalid(sInp, eId, !r.ok);
        if (!r.ok || !r.id15 || !r.id18) {
          setKids(errBox, msgBox('sfc-e', r.error));
          setKids(
            outCard,
            div('sfc-h', el('h3', null, 'Converted Record ID'), span('sfc-t sfc-e', 'Check Input')),
            el('p', { class: 'sfc-m' }, 'Correct the highlighted input on the left to compute canonical 15- and 18-character IDs.')
          );
          say(r.error);
          return;
        }
        const { id15, id18 } = r;
        if (r.warning) setKids(errBox, msgBox('sfc-w', r.warning));

        const idBox = (k: string, fullTxt: string, sfx?: string) =>
          div(
            `sfc-b sfc-id-box${sfx ? ' sfc-id-pri' : ''}`,
            div('sfc-h', span('sfc-k', k), copyBtn('Copy', k, () => fullTxt, say, d, !!sfx)),
            renderGroupedId(id15, sfx)
          );

        const breakdownRows = [0, 5, 10].map((k, g) => {
          const slice = id15.slice(k, k + 5);
          const revBits = [4, 3, 2, 1, 0].map((i) => +(id15[k + i] >= 'A' && id15[k + i] <= 'Z')).join('');
          const val5 = parseInt(revBits, 2);
          return el(
            'tr',
            null,
            el('td', { class: 'sfc-m' }, `Chars ${k + 1}\u2013${k + 5}`),
            el('td', null, renderChunkChars(slice)),
            el('td', { class: 'sfc-mono' }, `${revBits} (${val5})`),
            el('td', { class: 'sfc-mono' }, span('sfc-id-s', id18[15 + g]))
          );
        });

        setKids(
          outCard,
          div(
            'sfc-h',
            el('h3', null, 'Converted Record ID'),
            div(
              'sfc-r',
              span('sfc-t sfc-o', r.inputLength === 15 ? '15 \u2192 18' : '18 \u2192 15'),
              r.extractedFromUrl && span('sfc-t', 'Extracted from URL'),
              r.caseRestored && span('sfc-t sfc-w', 'Case restored')
            )
          ),
          idBox('18-Character Case-Safe ID (CASESAFEID)', id18, id18.slice(15)),
          idBox('15-Character Case-Sensitive ID', id15),
          div(
            'sfc-sub',
            div('sfc-h', span('sfc-k', '5-Bit Base-32 Checksum Breakdown'), span('sfc-m', 'Uppercase A\u2013Z highlighted')),
            div(
              'sfc-tw',
              el(
                'table',
                { class: 'sfc-id-tbl' },
                el('thead', null, el('tr', null, ...['Chunk', '5-Char Slice', 'Bits (Rev)', 'Suffix'].map((c) => el('th', { scope: 'col' }, c)))),
                el('tbody', null, ...breakdownRows)
              )
            )
          )
        );
        say(`Converted to ${id18}`);
        return;
      }

      const b = (last = convertBulk(val));
      bindAriaInvalid(mInp, eId, b.overLimit || b.invalidCount > 0);
      if (b.overLimit) {
        setKids(errBox, msgBox('sfc-e', b.error));
        setKids(outCard);
        return;
      }
      const ok = b.rows.filter((r) => r.ok);
      const dlBtn = put(el('button', { type: 'button' }), icDownload(), span(undefined, 'Download CSV'));
      d.on(dlBtn, 'click', () => {
        const u = URL.createObjectURL(
          new Blob([['line,id15,id18,status', ...ok.map((r) => `${r.line},${r.id15},${r.id18},${r.status}`)].join('\n') + '\n'], { type: 'text/csv' })
        );
        el('a', { href: u, download: 'salesforce-ids.csv' }).click();
        setTimeout(() => URL.revokeObjectURL(u), 500);
      });

      setKids(
        outCard,
        div(
          'sfc-h',
          el('h3', null, 'Bulk Results'),
          div(
            'sfc-r',
            span('sfc-t sfc-o', `${b.validCount} converted`),
            b.restoredCount > 0 && span('sfc-t sfc-w', `${b.restoredCount} case restored`),
            b.invalidCount > 0 && span('sfc-t sfc-e', `${b.invalidCount} invalid`)
          )
        ),
        ok.length > 0 &&
          div(
            'sfc-r',
            copyBtn('Copy TSV (15 + 18)', 'all rows', () => ok.map((r) => `${r.id15}\t${r.id18}`).join('\n'), say, d, true),
            copyBtn('Copy 18-char', '18-char IDs', () => ok.map((r) => r.id18).join('\n'), say, d),
            copyBtn('Copy 15-char', '15-char IDs', () => ok.map((r) => r.id15).join('\n'), say, d),
            dlBtn
          ),
        div(
          'sfc-tw',
          el(
            'table',
            { class: 'sfc-id-tbl' },
            el('thead', null, el('tr', null, ...['Line', '15-Char', '18-Char', 'Status'].map((c) => el('th', { scope: 'col' }, c)))),
            el(
              'tbody',
              null,
              ...b.rows.map((r) =>
                el(
                  'tr',
                  null,
                  ...[
                    r.line,
                    r.id15 || '\u2014',
                    r.id18 || r.raw.trim(),
                    span(`sfc-t ${!r.ok ? 'sfc-e' : r.caseRestored ? 'sfc-w' : 'sfc-o'}`, !r.ok ? r.message : r.caseRestored ? 'Case restored' : 'OK'),
                  ].map((v, i) => el('td', i < 3 ? { class: 'sfc-mono' } : null, v))
                )
              )
            )
          )
        )
      );
      say(`${b.validCount} converted`);
    };

    const sync = () => {
      const is1 = mode === 'single';
      attr(b1, 'aria-pressed', is1);
      attr(bN, 'aria-pressed', !is1);
      sWrap.hidden = !is1;
      mWrap.hidden = is1;
      setKids(
        quickRow,
        span('sfc-m', 'Quick examples:'),
        ...(is1
          ? [
              btn('15-char ID', 'sfc-p', d, () => loadVal(S1)),
              btn('Lowercased 18-char', 'sfc-p', d, () => loadVal(S_LOWER)),
              btn('Lightning URL', 'sfc-p', d, () => loadVal(S_URL)),
            ]
          : [btn('Mixed 4-row batch (IDs + SOQL + URL)', 'sfc-p', d, () => loadVal(SN))])
      );
      if (is1) sInp.value = val = val.split(/\r\n|\r|\n/).map((l) => l.trim()).find(Boolean) || '';
      else mInp.value = val;
      run();
    };

    const deb = debounce(run, 90, d);
    [sInp, mInp].forEach((c) => d.on(c, 'input', () => ((val = c.value), deb())));

    const sampleBtn = put(el('button', { type: 'button', class: 'sfc-p' }), icSparkles(), span(undefined, 'Try sample'));
    d.on(sampleBtn, 'click', () => loadVal(mode === 'single' ? S1 : SN));

    const resetBtn = put(el('button', { type: 'button' }), icRotate(), span(undefined, 'Reset'));
    d.on(resetBtn, 'click', () => (deb.cancel(), (val = ''), sync(), say('Reset.', true)));

    const inCard = div(
      'sfc-c',
      div(
        'sfc-h',
        el('div', { class: 'sfc-seg', role: 'group', 'aria-label': 'Conversion mode' }, b1, bN),
        div('sfc-r', sampleBtn, resetBtn)
      ),
      sWrap,
      mWrap,
      quickRow,
      errBox
    );

    const root = el(
      'div',
      { class: 'sfc-root', 'data-sfc-widget': 'id' },
      div('sfc-g', inCard, outCard),
      createReferenceDrawer(ID_REF),
      createAttributionFooter(
        (o.attribution || (ds.attribution as AttributionMode)) || 'compact',
        '100% client-side \u2014 record IDs never enter the URL.'
      ),
      annEl
    );
    host.appendChild(root);
    sync();

    return {
      setValue(v: string) {
        deb.cancel();
        val = '' + (v == null ? '' : v);
        if (mode === 'single' && /\r|\n/.test(val)) mode = 'bulk';
        sync();
      },
      getValue: () => val,
      getResult: () => last,
      setMode: (m: IdToolMode) => (m === 'single' || m === 'bulk') && ((mode = m), sync()),
      getMode: () => mode,
      destroy: () => (d.dispose(), root.remove()),
    };
  });
}
