/**
 * Figures as they were at the end of each month: what customers pay again and
 * again, what was overdue, and what was expected of the month to come. A price
 * that changed since or an invoice that was paid leaves no trace of them.
 */
import { type SQL, sql } from "drizzle-orm";
import { Effect } from "effect";

import { addMonths } from "#domain/CalendarDate";

import { Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { Office, operation } from "./Operation.ts";
import { lateBy, outstanding, queries } from "./ReportQueries.ts";
import { questionOf } from "./Reports.ts";

const { currencies, customers, invoices, monthlyFigures } = tables;

/** Writes down how they are now, for this month and the next one. */
export const keep = operation(
  Effect.gen(function* () {
    const writer = yield* Writer;
    const { today } = yield* Office;
    const question = yield* questionOf("recurring", {});
    const { given: lines } = queries.recurring(question);
    const { given: renewals } = queries.forecast(question);
    const thisMonth = addMonths(today, 0, 1);
    const nextMonth = addMonths(today, 1, 1);
    const sumOf = (rows: SQL) =>
      sql`coalesce((select round(sum(amount)) from ${rows} and currency = ${currencies.code}), 0)`;
    const { currency, expected, month, overdue, recurring } = monthlyFigures;
    // A currency of which nothing is left is written down as long as it once had something.
    yield* writer
      .insert(monthlyFigures)
      .select(
        sql`with ${lines}, ${renewals},
          overdue as (
            select ${customers.currency} as currency, ${outstanding} as amount
            from ${invoices}
            join ${customers} on ${customers.id} = ${invoices.customerId}
            where ${invoices.status} = 'unpaid' and ${lateBy(today)} > 0
          ),
          found (month, currency, recurring, overdue, expected) as (
            select ${thisMonth}::date, ${currencies.code}, ${sumOf(sql`lines where true`)},
              ${sumOf(sql`overdue where true`)}, null::bigint
            from ${currencies}
            union all
            select ${nextMonth}::date, ${currencies.code}, null, null, ${sumOf(sql`renewals where month = ${nextMonth}`)}
            from ${currencies}
          )
        select found.* from found
        where coalesce(found.recurring, 0) <> 0 or coalesce(found.overdue, 0) <> 0 or coalesce(found.expected, 0) <> 0
          or exists (select from ${monthlyFigures} where ${currency} = found.currency)`,
      )
      .onConflictDoUpdate({
        target: [month, currency],
        set: {
          recurring: sql`coalesce(excluded.recurring, ${recurring})`,
          overdue: sql`coalesce(excluded.overdue, ${overdue})`,
          expected: sql`coalesce(excluded.expected, ${expected})`,
        },
      });
  }),
).pipe(Effect.withSpan("MonthlyFigures.keep"));
