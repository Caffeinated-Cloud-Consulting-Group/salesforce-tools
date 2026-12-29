import { pad2 } from '../../core/timezone';
import { parseCron } from './parse';

export const sanitizeApexStringLiteral = (raw: string, fb = 'Scheduled Job'): string =>
  (raw.replace(/[\r\n\t]+/g, ' ').trim() || fb).replace(/\\/g, '\\\\').replace(/'/g, "\\'");

export function sanitizeApexClassName(raw: string, fb = 'MyScheduledClass'): string {
  const s = raw.replace(/\W/g, '');
  return !s ? fb : /^[A-Za-z]/.test(s) ? s : 'Job_' + s;
}

export function toApex(expr: string, job = 'Scheduled Job', cls = 'MyScheduledClass'): string {
  const p = parseCron(expr);
  return `System.schedule('${sanitizeApexStringLiteral(job)}', '${sanitizeApexStringLiteral(p.ok ? p.normalized : expr.trim(), '0 0 8 ? * MON-FRI')}', new ${sanitizeApexClassName(cls)}());`;
}

export const toSafeRescheduleApex = (expr: string, job = 'Scheduled Job', cls = 'MyScheduledClass'): string =>
  `for (CronTrigger ct : [SELECT Id FROM CronTrigger WHERE CronJobDetail.Name = '${sanitizeApexStringLiteral(job)}']) {\n    System.abortJob(ct.Id);\n}\n${toApex(expr, job, cls)}`;

export const VALID_SUB_HOURLY_MINUTES = [1, 2, 3, 4, 5, 6, 10, 12, 15, 20, 30] as const;
export type SubHourlyInterval = (typeof VALID_SUB_HOURLY_MINUTES)[number];

export function toSubHourlyApex(iv: number, job = 'Scheduled Job', cls = 'MyScheduledClass'): string {
  const step = iv >= 1 && iv < 60 && 60 % iv === 0 ? iv : 15;
  const j = sanitizeApexStringLiteral(job), c = sanitizeApexClassName(cls), out: string[] = [];
  for (let m = 0; m < 60; m += step) out.push(`System.schedule('${j} :${pad2(m)}', '0 ${m} * * * ?', new ${c}());`);
  return out.join('\n');
}

export const toCronTriggerSoql = (job = 'Scheduled Job', subHourly = false): string => {
  const j = sanitizeApexStringLiteral(job);
  return `SELECT Id, CronJobDetail.Name, CronExpression, TimeZoneSidKey, State, NextFireTime, PreviousFireTime, TimesTriggered\nFROM CronTrigger\nWHERE CronJobDetail.Name ${subHourly ? `LIKE '${j} :%'` : `= '${j}'`}`;
};
