import type { Disposer } from './dom';
import type { ToolKey, UrlStateMode } from './types';

const claimed = new Set<string>();
const usp = (s?: string) => new URLSearchParams(s);

export function parseHashWithAnchor(raw: string): { anchor: string; params: URLSearchParams } {
  const s = raw.replace(/^#/, '');
  if (!s) return { anchor: '', params: usp() };
  const p = s.split('&'), a = !p[0].includes('=');
  return { anchor: a ? p[0] : '', params: usp((a ? p.slice(1) : p).join('&')) };
}

export const serializeHashWithAnchor = (a: string, p: URLSearchParams, q = p.toString()): string =>
  a && q ? `#${a}&${q}` : a || q ? '#' + (a || q) : '';

export interface ToolUrlState {
  readonly active: boolean;
  read(): Record<string, string>;
  write(values: Record<string, string | null | undefined>): void;
  clear(): void;
  buildShareUrl(values: Record<string, string | null | undefined>): string;
}

export function createToolUrlState(
  tool: Exclude<ToolKey, 'id'>,
  enabled: boolean,
  mode: UrlStateMode,
  onChange: (params: Record<string, string>) => void,
  d: Disposer
): ToolUrlState {
  const pfx = tool + '.', isH = mode === 'hash';
  const put = (p: URLSearchParams, vals: Record<string, string | null | undefined>) => {
    [...p.keys()].forEach((k) => k.startsWith(pfx) && p.delete(k));
    for (const k in vals) if (vals[k]) p.set(pfx + k, vals[k]!);
    return p;
  };
  const fmt = (s: string, h0: string, v: Record<string, string | null | undefined>, clean?: boolean) => {
    const h = parseHashWithAnchor(h0);
    if (isH) return s + serializeHashWithAnchor(h.anchor, put(clean ? usp() : h.params, v));
    const q = put(usp(s), v).toString();
    return (q ? '?' + q : '') + (clean ? (h.anchor ? '#' + h.anchor : '') : h0);
  };
  const buildShareUrl = (v: Record<string, string | null | undefined>) =>
    location.origin + location.pathname + fmt('', location.hash, v, true);

  if (!enabled || mode === 'none' || typeof window === 'undefined' || claimed.has(pfx)) {
    return { active: false, read: () => ({}), write: () => {}, clear: () => {}, buildShareUrl };
  }
  claimed.add(pfx);
  d.add(() => claimed.delete(pfx));

  const read = (): Record<string, string> => {
    const out: Record<string, string> = {};
    let hit = 0;
    const scan = (p: URLSearchParams) => p.forEach((v, k) => k.startsWith(pfx) && ((out[k.slice(pfx.length)] = v), (hit = 1)));
    scan(usp(location.search));
    if (!hit) scan(parseHashWithAnchor(location.hash).params);
    return out;
  };
  const write = (v: Record<string, string | null | undefined>) => {
    try {
      history.replaceState(null, '', location.pathname + fmt(location.search, location.hash, v));
    } catch {
      /* Ignore SecurityError under restricted file:// or sandboxed webview origins */
    }
  };
  const nav = () => onChange(read());
  d.on(window, 'popstate', nav);
  d.on(window, 'hashchange', nav);
  return { active: true, read, write, clear: () => write({}), buildShareUrl };
}
