import { FIELD_ORDER, FL, scanTokens, tryConvertUnixCron, type CronToken, type FieldName } from './parse';

export interface TokenizeResult {
  trimmed: string;
  collapsed: string;
  tokens: CronToken[];
  hasSpaceAroundComma: boolean;
}

export const FIELD_LABELS = Object.fromEntries(
  FL.map(([short, full], i) => [FIELD_ORDER[i], { short, full, position: i + 1 }])
) as Record<FieldName, { short: string; full: string; position: number }>;

export function tokenizeCron(input: string): TokenizeResult {
  const tokens = scanTokens(input);
  return {
    trimmed: input.trim(),
    collapsed: tokens.map((t) => t.raw).join(' '),
    tokens,
    hasSpaceAroundComma: tokens.some((t, i) => (t.raw.endsWith(',') && i + 1 < tokens.length) || (t.raw[0] === ',' && i > 0)),
  };
}

export { FIELD_ORDER, tryConvertUnixCron, type CronToken, type FieldName };
