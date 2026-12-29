export type Child = Node | string | number | boolean | null | undefined;
export type Attrs = Record<string, unknown>;

let seq = 0;
export const uid = (prefix = 'e'): string => `sfc-${prefix}${++seq}`;

export const attr = (n: HTMLElement, k: string, v: unknown): void => {
  if (v == null || (v === '' && k !== 'value') || (v === false && k[4] !== '-' && k !== 'spellcheck')) n.removeAttribute(k);
  else if (k === 'value') (n as unknown as HTMLInputElement).value = '' + v;
  else n.setAttribute(k, v === true && k[4] !== '-' ? '' : '' + v);
};

export function put(n: HTMLElement, ...kids: Child[]): HTMLElement {
  for (const c of kids) if (c != null && c !== false && c !== true) n.appendChild(typeof c === 'object' ? c : document.createTextNode('' + c));
  return n;
}

export const setKids = (n: HTMLElement, ...kids: Child[]): HTMLElement => ((n.textContent = ''), put(n, ...kids));

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs?: Attrs | null, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  if (attrs) for (const k in attrs) attr(n, k, attrs[k]);
  return put(n, ...kids) as HTMLElementTagNameMap[K];
}

export const div = (cls?: string, ...kids: Child[]) => el('div', cls ? { class: cls } : null, ...kids);
export const span = (cls?: string, ...kids: Child[]) => el('span', cls ? { class: cls } : null, ...kids);
export const fld = (lbl: string, ctrl: HTMLElement) => el('label', { class: 'sfc-f' }, span(undefined, lbl), ctrl);
export const msgBox = (cls: string, ...kids: Child[]) =>
  el('div', { class: cls ? 'sfc-n ' + cls : 'sfc-n', role: cls === 'sfc-e' ? 'alert' : null }, ...kids);

export class Disposer {
  private f: Array<() => void> = [];
  on(t: EventTarget, e: string, fn: (ev: Event) => void): void {
    t.addEventListener(e, fn);
    this.f.push(() => t.removeEventListener(e, fn));
  }
  add(fn: () => void): void {
    this.f.push(fn);
  }
  dispose(): void {
    while (this.f.length) this.f.pop()!();
  }
}

export const btn = (txt: string, cls: string, d?: Disposer, onClick?: () => void, attrs?: Attrs): HTMLButtonElement => {
  const b = el('button', { type: 'button', class: cls, ...attrs }, txt);
  if (d && onClick) d.on(b, 'click', onClick);
  return b;
};

export interface Debounced<T extends unknown[]> {
  (...args: T): void;
  cancel(): void;
}

export function debounce<T extends unknown[]>(fn: (...args: T) => void, ms: number, d?: Disposer): Debounced<T> {
  let t: ReturnType<typeof setTimeout> | undefined;
  const cancel = () => clearTimeout(t);
  const run = (...a: T) => (cancel(), (t = setTimeout(() => fn(...a), ms)));
  run.cancel = cancel;
  if (d) d.add(cancel);
  return run;
}
