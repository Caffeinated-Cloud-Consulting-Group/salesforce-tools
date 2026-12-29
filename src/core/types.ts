declare global {
  interface Window {
    C3GTools?: C3GToolsGlobal;
  }
}

export type ToolKey = 'id' | 'dates' | 'cron';
export type AttributionMode = 'compact' | 'cta' | 'none';
export type UrlStateMode = 'query' | 'hash' | 'none';

export interface BaseMountOptions {
  /** Enable/disable URL state synchronization (default: true for cron and dates; ignored by id). */
  hashState?: boolean;
  /** Storage location in URL when hashState is enabled (default: 'query' for Carrd section safety). */
  urlState?: UrlStateMode;
  /** Optional C3G footer mode (default: 'compact'). */
  attribution?: AttributionMode;
}

export interface ToolInstance<TValue = string, TResult = unknown> {
  setValue(value: TValue): void;
  getValue(): TValue;
  getResult(): TResult;
  destroy(): void;
}

export interface RegisteredTool<TOptions = BaseMountOptions, TInstance = ToolInstance> {
  key: ToolKey;
  mount(target: string | HTMLElement, options?: TOptions): TInstance;
  parseDataOptions?(el: HTMLElement): TOptions;
}

export interface C3GToolsGlobal {
  version: string;
  mountAll(root?: ParentNode): void;
  id?: Record<string, unknown> & RegisteredTool;
  dates?: Record<string, unknown> & RegisteredTool;
  cron?: Record<string, unknown> & RegisteredTool;
  _tools?: Map<ToolKey, RegisteredTool>;
}
