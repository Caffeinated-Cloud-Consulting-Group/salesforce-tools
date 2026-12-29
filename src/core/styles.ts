import { el } from './dom';
import coreCss from './styles.css';
import type { ToolKey } from './types';

const add = (id: string, css: string) => {
  if (typeof document !== 'undefined' && css && !document.getElementById(id)) {
    (document.head || document.documentElement).appendChild(el('style', { id }, css));
  }
};

export const ensureToolStyles = (t: ToolKey, css: string): void => (add('sfc-styles-core', coreCss), add('sfc-styles-' + t, css));
