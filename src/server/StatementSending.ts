/** The statements that customers have sent to themselves for each month or quarter, as soon as it is over. */
import { and, eq, inArray, lt, or } from "drizzle-orm";
import { Array, Effect } from "effect";

import { addMonths } from "#domain/CalendarDate";
import { monthsOf } from "#domain/Cycle";
import { lastOver } from "#domain/Spans";
import { type OwnStatementSending, StatementRhythm, type StatementSending } from "#domain/Statements";
import { OpenCustomerStatus } from "#domain/Vocabulary";

import * as Books from "./Books.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { Account, auditAccount, Office } from "./Operation.ts";

const { customers } = tables;

/** The month or quarter for which there is a statement by now. */
const overIn = (every: StatementRhythm) => Effect.map(Office, ({ today }) => lastOver(monthsOf(every), today));

export const view = Effect.gen(function* () {
  const { statementEvery: every } = (yield* Account).customer;
  if (every === null) return { every, nextOn: null } satisfies OwnStatementSending;
  const { from } = yield* overIn(every);
  return { every, nextOn: addMonths(from, 2 * monthsOf(every), 1) } satisfies OwnStatementSending;
}).pipe(Effect.withSpan("StatementSending.view"));

/** Has them sent from now on, or not any more. What was over before somebody wanted them is not sent afterwards. */
export const choose = Effect.fn("StatementSending.choose")(function* ({ every }: StatementSending) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  if (every === customer.statementEvery) return;
  yield* writer
    .update(customers)
    .set({ statementEvery: every, statementUntil: every === null ? null : (yield* overIn(every)).until })
    .where(eq(customers.id, customer.id));
  yield* auditAccount({ _tag: "StatementSendingChosen", every });
});

/** The customers for whom a month or quarter is over since the last one. */
export const waiting = Effect.gen(function* () {
  const { read } = yield* Database;
  const isOver = yield* Effect.forEach(StatementRhythm.literals, (every) =>
    Effect.map(overIn(every), ({ until }) =>
      and(eq(customers.statementEvery, every), lt(customers.statementUntil, until)),
    ),
  );
  return yield* read
    .select({ id: customers.id })
    .from(customers)
    .where(and(inArray(customers.status, OpenCustomerStatus.literals), or(...isOver)))
    .orderBy(customers.id);
}).pipe(Effect.withSpan("StatementSending.waiting"));

/** Sends the account the one that it waits for, and says whether it did: one on which nothing happened and nothing is owed is left out. */
export const sendNext = Effect.gen(function* () {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  if (customer.statementEvery === null) return false;
  const span = yield* overIn(customer.statementEvery);
  yield* writer.update(customers).set({ statementUntil: span.until }).where(eq(customers.id, customer.id));
  const { lines, opening } = yield* Books.statement(span);
  if (Array.isReadonlyArrayEmpty(lines) && opening.amount === 0) return false;
  yield* Books.send(span);
  return true;
}).pipe(Effect.withSpan("StatementSending.sendNext"));
