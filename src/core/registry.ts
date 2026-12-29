import type { BaseMountOptions, C3GToolsGlobal, RegisteredTool, ToolInstance, ToolKey } from './types';

const mounted = new WeakMap<Element, ToolInstance>();
const VER = typeof __SFC_VERSION__ !== 'undefined' ? __SFC_VERSION__ : '0.1.0';

export function mountTracked<T extends ToolInstance>(target: string | HTMLElement, create: (host: HTMLElement) => T): T {
  const host = typeof target === 'string' ? document.querySelector<HTMLElement>(target) : target;
  if (!(host instanceof HTMLElement)) throw new Error('Bad target');
  let inst = mounted.get(host) as T | undefined;
  if (!inst) {
    inst = create(host);
    const orig = inst.destroy;
    inst.destroy = () => (mounted.delete(host), orig());
    mounted.set(host, inst);
  }
  return inst;
}

const autoMount = (k: ToolKey, t: RegisteredTool, root: ParentNode) =>
  root.querySelectorAll<HTMLElement>(`[data-sfc-tool="${k}"]`).forEach((n) => !mounted.has(n) && t.mount(n));

export function registerTool<TOptions extends BaseMountOptions, TInstance extends ToolInstance, TApi extends Record<string, unknown>>(
  key: ToolKey,
  api: TApi & { mount(t: string | HTMLElement, o?: TOptions): TInstance }
): void {
  if (typeof window === 'undefined') return;
  const tools = (window.C3GTools && window.C3GTools._tools) || new Map<ToolKey, RegisteredTool>();
  const g: C3GToolsGlobal =
    window.C3GTools ||
    (window.C3GTools = {
      version: VER,
      _tools: tools,
      mountAll: (r: ParentNode = document) => tools.forEach((t, k) => autoMount(k, t, r)),
    });
  g._tools = tools;
  if (g.version !== VER) console.warn('C3GTools ' + VER);
  const reg = { key, ...api } as unknown as RegisteredTool;
  tools.set(key, reg);
  (g as unknown as Record<string, unknown>)[key] = reg;
  const boot = () => autoMount(key, reg, document);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
}
