/** Which records are old enough to go, and how many there are of each kind. */
import { and, eq, inArray, isNotNull, isNull, lt, ne, type SQL, sql } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { Array, DateTime, Duration, Effect, Number, type Record } from "effect";

import * as CalendarDate from "#domain/CalendarDate";
import { KeepingRule, type Kept, type Retention } from "#domain/Retention";

import * as DailyHistory from "./DailyHistory.ts";
import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Erasure from "./Erasure.ts";
import { holding, type Times } from "./Keeping.ts";
import { Office } from "./Operation.ts";
import * as Settings from "./Settings.ts";

/** The rows of a table for which something is true. */
export type Rows = readonly [table: PgTable, condition: SQL];

/** What the daily work deletes by its age. Accounts are erased instead, one by one. */
type Aged = Exclude<KeepingRule, "eraseAccountsAfter">;

/** Of a kind of records all, and those that are older than a number of days. */
interface Kind {
  readonly all: ReadonlyArray<Rows>;
  readonly older: (than: DateTime.Utc, day: CalendarDate.CalendarDate) => ReadonlyArray<Rows>;
}

const kinds = Effect.map(Database, ({ read }): Readonly<Record<Aged, Kind>> => {
  const { activities, attachments, connectionTests, dailyRuns, emailLogs, failures, hookDeliveries } = tables;
  const { incomingMails, mailAccountDays, moduleLogs, ticketReplies, tickets } = tables;
  const every = sql`true`;
  const closed = eq(tickets.status, "closed");
  const quiet = (than: DateTime.Utc) =>
    read
      .select({ id: tickets.id })
      .from(tickets)
      .where(and(closed, lt(tickets.lastReplyAt, than)));
  return {
    deleteActivitiesAfter: {
      all: [[activities, every]],
      older: (than) => [[activities, lt(activities.createdAt, than)]],
    },
    deleteMailsAfter: {
      all: [[emailLogs, every]],
      older: (than) => [[emailLogs, lt(emailLogs.createdAt, than)]],
    },
    keepIncomingMails: {
      all: [[incomingMails, every]],
      // What waits in a ticket stays until someone has decided about it.
      older: (than) => [
        [incomingMails, sql`${lt(incomingMails.createdAt, than)} and ${ne(incomingMails.outcome, "held")}`],
      ],
    },
    keepModuleLogs: {
      all: [
        [moduleLogs, every],
        [hookDeliveries, every],
      ],
      older: (than, day) => [
        [moduleLogs, lt(moduleLogs.createdAt, than)],
        [hookDeliveries, lt(hookDeliveries.createdAt, than)],
        [connectionTests, lt(connectionTests.createdAt, than)],
        [mailAccountDays, lt(mailAccountDays.day, day)],
        // Money that has moved and is not booked waits for a decision, however long that takes.
        [failures, sql`${lt(failures.createdAt, than)} and ${isNull(failures.moved)}`],
        [dailyRuns, lt(dailyRuns.day, day)],
      ],
    },
    deleteAttachmentsAfter: {
      all: [[attachments, every]],
      // Files that nothing names any more are removed from their store afterwards.
      older: (than) => [
        [
          attachments,
          inArray(
            attachments.replyId,
            read
              .select({ id: ticketReplies.id })
              .from(ticketReplies)
              .where(inArray(ticketReplies.ticketId, quiet(than))),
          ),
        ],
      ],
    },
    deleteTicketsAfter: {
      all: [[tickets, closed]],
      older: (than) => [[tickets, inArray(tickets.id, quiet(than))]],
    },
  };
});

/** The records of a kind that are too old if they are kept for some days. */
const olderThan = Effect.fnUntraced(function* (rule: Aged, days: number | null) {
  if (days === null) return [];
  const { now, today } = yield* Office;
  const { older } = (yield* kinds)[rule];
  return older(DateTime.subtractDuration(now, Duration.days(days)), CalendarDate.addDays(today, -days));
});

const isAged = (rule: KeepingRule): rule is Aged => rule !== "eraseAccountsAfter";

/** All records that the rules have deleted today. */
export const outdated = Effect.gen(function* () {
  const times = yield* holding;
  return Array.flatten(
    yield* Effect.forEach(Array.filter(KeepingRule.literals, isAged), (rule) => olderThan(rule, times[rule])),
  );
});

const counted = Effect.fnUntraced(function* (rows: ReadonlyArray<Rows>) {
  const { read } = yield* Database;
  return Number.sumAll(yield* Effect.forEach(rows, ([table, condition]) => read.$count(table, condition)));
});

/** How many records would go if the daily work began now. */
const dueAfter = (rule: KeepingRule, time: Times[KeepingRule]) =>
  isAged(rule) ? Effect.flatMap(olderThan(rule, time), counted) : Effect.map(Erasure.forgettable(time), Array.length);

export const view = Effect.gen(function* () {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const proposed = yield* Settings.proposed;
  const times = yield* holding;
  const all = yield* kinds;
  const { corrections, customers, invoices, transactions } = tables;
  const [next] = yield* DailyHistory.times(1);
  const last = yield* read.query.dailyResults.findFirst({
    columns: { counted: true },
    where: { task: "delete" },
    orderBy: { runId: "desc" },
  });
  return {
    nextAt: next.now,
    deleted: last?.counted ?? null,
    kept: yield* Effect.forEach(
      KeepingRule.literals,
      Effect.fnUntraced(function* (rule) {
        return {
          rule,
          count: yield* isAged(rule)
            ? counted(all[rule].all)
            : read.$count(customers, inArray(customers.status, ["inactive", "closed"])),
          due: yield* dueAfter(rule, times[rule]),
          drafted: proposed[rule] === settings[rule] ? null : yield* dueAfter(rule, proposed[rule]),
        } satisfies Kept;
      }),
    ),
    booked: Number.sumAll([
      yield* read.$count(invoices, isNotNull(invoices.number)),
      yield* read.$count(corrections),
      yield* read.$count(transactions),
    ]),
  } satisfies Retention;
}).pipe(Effect.withSpan("Retention.view"));
