import type { AttributionMode } from './types';
import { attr, debounce, div, el, span, type Disposer } from './dom';
import { icShield } from './icons';

export type SayFn = (m?: string, imm?: boolean) => void;

export function createLiveAnnouncer(d: Disposer): [HTMLElement, SayFn] {
  const n = el('div', { class: 'sfc-sr', role: 'status', 'aria-live': 'polite', 'aria-atomic': true });
  let last = '';
  const set = (m?: string) => {
    if (m) n.textContent = last = m === last ? m + '\u00A0' : m;
  };
  const deb = debounce(set, 260, d);
  return [n, (m, imm) => (imm ? (deb.cancel(), set(m)) : deb(m))];
}

export const bindAriaInvalid = (ctrl: HTMLElement, errId: string, bad: boolean): void => (
  attr(ctrl, 'aria-invalid', bad ? true : null),
  attr(ctrl, 'aria-describedby', bad ? errId : null)
);

export const createAttributionFooter = (
  m: AttributionMode = 'compact',
  note = '100% client-side \u2014 zero network calls.'
): HTMLElement | null =>
  m === 'none'
    ? null
    : div(
        'sfc-h sfc-m sfc-foot',
        span('sfc-r', icShield(), span(undefined, note)),
        el(
          'a',
          { href: 'https://caffeinatedcloudconsultinggroup.com', target: '_blank', rel: 'noopener noreferrer' },
          m === 'cta' ? 'Need Salesforce architecture help? Talk to C3G \u2192' : 'Built by C3G'
        )
      );
