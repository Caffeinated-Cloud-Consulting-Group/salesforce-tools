# Salesforce Platform Behavior & Org Verification Guide

This document records verified Salesforce runtime rules for `System.schedule`, `System.Id`, and SOQL relative date literals, along with disposable Developer Edition anonymous Apex and SOQL verification scripts.

> **Public Repository Hygiene:** Never paste customer record IDs, org domains, usernames, or session tokens into this file. Use `example.my.salesforce.com` / `example.lightning.force.com` for any sample URLs.

---

## 1. Apex `System.schedule` Cron Rules

| Case | Sample Expression | Verified Salesforce Behavior | Library Behavior |
|---|---|---|---|
| Non-integer `Seconds` or `Minutes` | `0 0/30 * * * ?` | Throws `System.StringException: Seconds and minutes must be specified as integers` | Error + hint explaining 1-hour limit and Sub-Hourly Multi-Job snippet tab |
| Both day fields specified | `0 2 9 * * 1-5` | Throws `System.StringException: Support for specifying both a day-of-week AND a day-of-month parameter is not implemented.` | Error + 1-click fix (`?` in one day field) + Sunday = 1 reminder |
| Both day fields `?` | `0 2 9 ? * ?` | Throws `System.StringException: '?' can only be specified for Day-of-Month -OR- Day-of-Week.` | Error + 1-click fix (`0 2 9 * * ?`) |
| `L` or `LW` combined with lists/ranges | `0 0 8 1,15,L * ?` | Throws `System.StringException: Support for specifying 'L' and 'LW' with other days of the month is not implemented.` | Error (prevents runtime crash) |
| Bare `L` vs `7L` in `Day_of_week` | `0 0 6 ? * L` vs `0 0 6 ? * 7L` | Bare `L` = `7` (`SAT`, every Saturday); `7L` = last Saturday of the month | Distinct AST nodes & descriptions |
| Weekday name before `#` | `0 0 8 ? * MON#1` | Accepted by Quartz parser; official docs show numeric `2#1` | Accepted (`ok: true`) with warning & 1-click normalize chip (`2#1`) |
| Weekday name before `L` | `0 0 8 ? * FRIL` | Rejected (`System.StringException`); requires numeric `6L` | Error + 1-click fix (`6L`) |
| Multiple `#` in comma list | `0 0 8 ? * 6#2,6#4` | Throws `Support for specifying multiple "nth" days is not implemented.` | Error + multi-job hint |
| `L-n` offset in `Day_of_month` | `0 0 8 L-3 * ?` | Undocumented / unsupported in Salesforce Quartz 1.x subset | Error + `Date.daysInMonth()` Apex `execute()` tip |
| Wildcard step `*/n` | `0 0 */4 * * ?` | Equivalent to `<min>/n` (`0/4` in Hours, `1/5` in Day_of_month) | Supported across all 5 `/` fields |

### Anonymous Apex Verification Script (Developer Edition Org)

Run in Developer Console (**Debug → Open Execute Anonymous Window**) inside a disposable Developer Edition or scratch org (rolled back via `Database.setSavepoint()` so zero scheduled jobs persist):

```apex
public class NoopVerifySchedulable implements Schedulable {
    public void execute(SchedulableContext sc) {}
}
```

```apex
Savepoint sp = Database.setSavepoint();
List<String> cases = new List<String>{
    '0 0 13 * * ?',
    '0 0 8 ? * MON-FRI',
    '0 0 22 ? * 6L',
    '0 0 6 ? * 7L',
    '0 0 6 ? * L',
    '0 0 18 LW * ?',
    '0 0 9 ? * 2#1',
    '0 0 9 ? * MON#1',
    '0 0 */4 * * ?',
    '0 0/30 * * * ?',
    '0 2 9 * * 1-5',
    '0 2 9 ? * ?',
    '0 0 8 1,L * ?',
    '0 0 8 L-3 * ?',
    '0 0 8 ? * FRIL'
};

Integer i = 0;
for (String expr : cases) {
    i++;
    try {
        Id jobId = System.schedule('C3G_Verify_' + i, expr, new NoopVerifySchedulable());
        CronTrigger ct = [SELECT CronExpression, NextFireTime, TimeZoneSidKey FROM CronTrigger WHERE Id = :jobId];
        System.debug('ACCEPTED [' + expr + '] -> NextFireTime=' + ct.NextFireTime + ' TZ=' + ct.TimeZoneSidKey);
    } catch (Exception e) {
        System.debug('REJECTED [' + expr + '] -> ' + e.getTypeName() + ': ' + e.getMessage());
    }
}
Database.rollback(sp);
```

---

## 2. SOQL Date Literals & Comparison Operators

| Item | Verified Salesforce Behavior | Library Behavior |
|---|---|---|
| Documented literal count | **44** relative literals (`FISCAL_WEEK` / `FISCAL_MONTH` / `HOUR` do not exist in SOQL) | All 44 literals supported and verified by unit test |
| Comparison operators (`=`, `!=`, `<>`, `<`, `<=`, `>`, `>=`) | `=` matches `[start, end)`; `<` matches `< start`; `<=` matches `< end`; `>` matches `>= end`; `>=` matches `>= start` | Full support via operator dropdown and inline condition parsing |
| `LAST_N_DAYS:n` & `LAST_90_DAYS` upper bound | Evaluates through local midnight at the end of today (`< tomorrow 00:00`), matching records later on the current day despite prose saying "current second" | Full today window + warning note explaining doc vs. runtime behavior |
| `LAST_N_YEARS:n` start bound | Matches `n` complete preceding calendar years (`LAST_N_YEARS:1` = `LAST_YEAR`), despite doc table prose saying "n+1 years ago" | `n` preceding calendar years + warning note on doc prose |
| `*_FISCAL_*` literals with Standard Fiscal Years | Work natively in Standard Fiscal Year orgs (shifted by Setup Fiscal Year Start Month); fail only if Custom Fiscal Years are enabled without a defined period covering the target date | Calculates Standard Fiscal Year quarters/years + Custom Fiscal Year note |
| System audit field lower bound | Global Salesforce dates run `1700-01-01T00:00:00Z` to `4000-12-31T00:00:00Z`, while audit fields (`CreatedDate`, `LastModifiedDate`, `SystemModstamp`) start at `1970-01-01T00:00:00Z` | Enforces `1700`–`4000` global bounds + audit-field warning pre-`1970` |

### Anonymous SOQL Smoke Script

```apex
System.debug('TODAY count: ' + [SELECT COUNT() FROM User WHERE CreatedDate = TODAY]);
System.debug('LAST_N_DAYS:30 count: ' + [SELECT COUNT() FROM User WHERE CreatedDate = LAST_N_DAYS:30]);
System.debug('>= LAST_N_MONTHS:3 count: ' + [SELECT COUNT() FROM User WHERE CreatedDate >= LAST_N_MONTHS:3]);
System.debug('THIS_FISCAL_YEAR count: ' + [SELECT COUNT() FROM User WHERE CreatedDate = THIS_FISCAL_YEAR]);
```
