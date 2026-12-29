import type { SayFn } from './a11y';
import { el, setKids, span, type Disposer } from './dom';
import { icCheck, icCopy } from './icons';

export async function copyText(t: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(t);
    return true;
  } catch {
    try {
      const a = el('textarea', { value: t, readonly: true, style: 'position:fixed;top:-999px' });
      document.body.appendChild(a);
      a.select();
      const ok = document.execCommand('copy');
      a.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

export function copyBtn(
  lbl: string,
  what: string,
  get: () => string,
  say: SayFn,
  d: Disposer,
  pri?: boolean,
  mkIcon: () => SVGSVGElement = icCopy
): HTMLButtonElement {
  let t: ReturnType<typeof setTimeout> | undefined;
  const srSuffix = lbl === 'Copy' ? ` ${what}` : '';
  const b = el('button', { type: 'button', class: pri ? 'sfc-a' : '' });
  const resetKids = () => setKids(b, mkIcon(), span(undefined, lbl), srSuffix && span('sfc-sr', srSuffix));
  resetKids();

  d.on(b, 'click', () => {
    const v = get();
    if (v) {
      void copyText(v).then((ok) => {
        if (ok) {
          setKids(b, icCheck(), span(undefined, 'Copied'), srSuffix && span('sfc-sr', srSuffix));
          say(`${what} copied to clipboard.`, true);
          clearTimeout(t);
          t = setTimeout(resetKids, 1200);
        }
      });
    }
  });
  return b;
}
