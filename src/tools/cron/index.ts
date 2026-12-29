import { registerTool } from '../../core/registry';
import {
  sanitizeApexClassName,
  sanitizeApexStringLiteral,
  toApex,
  toCronTriggerSoql,
  toSafeRescheduleApex,
  toSubHourlyApex,
} from './apex';
import { describeCron } from './describe';
import { nextRuns, type NextRunsOptions, type RunTime } from './nextrun';
import {
  DOW_SHORT,
  expandSegments,
  expandStandardField,
  FIELD_ORDER,
  MONTH_SHORT,
  parseCron,
  tryConvertUnixCron,
  validateCron,
  type CronAst,
  type CronToken,
  type DayOfMonthAst,
  type DayOfWeekAst,
  type FieldName,
  type Issue,
  type ParseResult,
  type SegmentNode,
  type StandardFieldAst,
} from './parse';
import { FIELD_LABELS, tokenizeCron, type TokenizeResult } from './tokenize';
import { CRON_PRESETS, mountCronTool, type CronEvaluationResult, type CronMountOptions, type CronToolInstance } from './ui';

export const cronTool = {
  mount: mountCronTool,
  parse: parseCron,
  describe: describeCron,
  nextRuns,
  toApex,
};

registerTool<CronMountOptions, CronToolInstance, typeof cronTool>('cron', cronTool);

export {
  CRON_PRESETS,
  describeCron,
  DOW_SHORT,
  expandSegments,
  expandStandardField,
  FIELD_LABELS,
  FIELD_ORDER,
  MONTH_SHORT,
  mountCronTool,
  nextRuns,
  parseCron,
  sanitizeApexClassName,
  sanitizeApexStringLiteral,
  toApex,
  toCronTriggerSoql,
  tokenizeCron,
  toSafeRescheduleApex,
  toSubHourlyApex,
  tryConvertUnixCron,
  validateCron,
  type CronAst,
  type CronEvaluationResult,
  type CronMountOptions,
  type CronToken,
  type CronToolInstance,
  type DayOfMonthAst,
  type DayOfWeekAst,
  type FieldName,
  type Issue,
  type NextRunsOptions,
  type ParseResult,
  type RunTime,
  type SegmentNode,
  type StandardFieldAst,
  type TokenizeResult,
};
