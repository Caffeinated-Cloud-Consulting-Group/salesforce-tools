import { div, el, span } from './dom';
import { icBook, icChevron, icExternal } from './icons';

export interface CheatRow {
  token: string;
  meaning: string;
}

export interface GotchaItem {
  title: string;
  detail: string;
}

export interface ReferenceDocLink {
  label: string;
  source: string;
  href: string;
}

export interface ReferenceDrawerConfig {
  title: string;
  subtitle: string;
  cheatTitle: string;
  cheats: CheatRow[];
  gotchaTitle: string;
  gotchas: GotchaItem[];
  docs: ReferenceDocLink[];
}

export function createReferenceDrawer(cfg: ReferenceDrawerConfig): HTMLElement {
  return el(
    'details',
    { class: 'sfc-ref' },
    el(
      'summary',
      { class: 'sfc-ref-sum' },
      div(
        'sfc-ref-hd',
        span('sfc-ref-ic', icBook()),
        div('sfc-ref-titles', span('sfc-ref-title', cfg.title), span('sfc-ref-sub', cfg.subtitle))
      ),
      div('sfc-ref-cta', span('sfc-t', 'Reference & Official Docs'), icChevron())
    ),
    div(
      'sfc-ref-body',
      div(
        'sfc-ref-2col',
        div(
          'sfc-ref-card',
          span('sfc-k', cfg.cheatTitle),
          el(
            'table',
            { class: 'sfc-cheat-tbl' },
            el(
              'tbody',
              null,
              ...cfg.cheats.map((row) =>
                el(
                  'tr',
                  null,
                  el('th', { scope: 'row' }, el('code', { class: 'sfc-cd' }, row.token)),
                  el('td', null, row.meaning)
                )
              )
            )
          )
        ),
        div(
          'sfc-ref-card',
          span('sfc-k', cfg.gotchaTitle),
          div(
            'sfc-gotchas',
            ...cfg.gotchas.map((g) =>
              div(
                'sfc-gotcha',
                el('strong', { class: 'sfc-gotcha-t' }, g.title),
                el('p', { class: 'sfc-m' }, g.detail)
              )
            )
          )
        )
      ),
      div(
        'sfc-ref-docs',
        span('sfc-k', 'Official Salesforce Documentation'),
        div(
          'sfc-ref-links',
          ...cfg.docs.map((doc) =>
            el(
              'a',
              {
                class: 'sfc-doc-link',
                href: doc.href,
                target: '_blank',
                rel: 'noopener noreferrer',
              },
              div('sfc-doc-txt', span('sfc-doc-lbl', doc.label), span('sfc-doc-src', doc.source)),
              icExternal()
            )
          )
        )
      )
    )
  );
}
