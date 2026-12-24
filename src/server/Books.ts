/**
 * The books as the ledger holds them: the invoices that have numbers of the
 * books, the notes that correct them, money that moved, and credit that was
 * given. Statements of account are written from here, so that they say what
 * the ledger says.
 *
 * An invoice adds what it charges on the day it is issued, without what it
 * sells of credit, which is paid in advance and not owed. A credit note takes
 * back and a debit note adds on its own day. Money counts on the day that it
 * moved, as far as invoices got it or it became credit; what staff only noted
 * is nobody's. Credit that moves between the customer and an invoice changes
 * nothing of what they owe, as their credit is part of that. Drafts and
 * proformas are in no books.
 *
 * What was taken over from an earlier system is in the books of its time. A
 * customer reads it in their statement, and the books of the operator here
 * begin after it.
 */
import { type AnyColumn, type SQL, sql } from "drizzle-orm";
import { Array, DateTime, Effect, Schema, Stream } from "effect";

import type { CustomerSession } from "#domain/Access";
import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import type { CustomerId } from "#domain/Ids";
import { type Span, type SpanFilter, spanOf } from "#domain/Spans";
import { Change, type Statement, type StatementLine } from "#domain/Statements";

import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { mailCustomer } from "./Jobs.ts";
import { Account, auditAccount, Office } from "./Operation.ts";
import * as OwnFiles from "./OwnFiles.ts";

const { allocations, corrections, creditedItems, creditEntries, currencies, invoiceItems, invoices, transactions } =
  tables;

/** Whose books are read: those of one customer, or of everyone. */
export type Whose = CustomerId | null;

const whoseAre = (column: AnyColumn, whose: Whose) => (whose === null ? sql`true` : sql`${column} = ${whose}`);

/**
 * The invoices that are read. What an earlier system has cancelled or paid back is in no statement, as the notes that
 * took it back are only there.
 */
const invoicesRead = (whose: Whose) =>
  whose === null
    ? sql`${invoices.past} is null`
    : sql`(${invoices.past} is distinct from 'settled' or ${invoices.status} = 'paid')`;

/** Of some lines, what buys credit, and what is sold without taxes. */
const linesOf = (amount: AnyColumn) => sql`
  coalesce(sum(${amount}) filter (where ${invoiceItems.kind} = 'funds'), 0) as funds,
  coalesce(sum(${amount}) filter (where ${invoiceItems.kind} <> 'funds' and not ${invoiceItems.taxable}), 0) as untaxed`;

/**
 * The invoices of the books and the notes that correct them, each with what it
 * adds on its day, which is negative for a credit note: its total, its taxes,
 * what of it buys credit, and what is sold without taxes.
 */
export const documents = (whose: Whose) => sql`documents as (
  select ${invoices.id} as id, ${invoices.id} as invoice_id, ${invoices.customerId} as customer_id,
    'Invoiced' as kind, ${invoices.number} as invoice, null::text as note, ${invoices.issuedOn} as day,
    ${invoices.total} as total, ${invoices.tax1} as tax1, ${invoices.tax2} as tax2, lines.funds, lines.untaxed
  from ${invoices}
  cross join lateral (
    select ${linesOf(invoiceItems.amount)} from ${invoiceItems}
    where ${invoiceItems.invoiceId} = ${invoices.id} and ${invoiceItems.correctionId} is null
  ) as lines
  where ${invoices.isFinal} and ${invoicesRead(whose)} and ${whoseAre(invoices.customerId, whose)}
  union all
  select ${corrections.id}, ${invoices.id}, ${invoices.customerId}, 'Debited', ${invoices.number}, ${corrections.number},
    ${corrections.issuedOn}, ${corrections.total}, ${corrections.tax1}, ${corrections.tax2}, lines.funds, lines.untaxed
  from ${corrections}
  join ${invoices} on ${invoices.id} = ${corrections.invoiceId}
  cross join lateral (
    select ${linesOf(invoiceItems.amount)} from ${invoiceItems} where ${invoiceItems.correctionId} = ${corrections.id}
  ) as lines
  where ${corrections.kind} = 'debit_note' and ${whoseAre(invoices.customerId, whose)}
  union all
  select ${corrections.id}, ${invoices.id}, ${invoices.customerId}, 'Credited', ${invoices.number}, ${corrections.number},
    ${corrections.issuedOn}, -${corrections.total}, -${corrections.tax1}, -${corrections.tax2}, -lines.funds, -lines.untaxed
  from ${corrections}
  join ${invoices} on ${invoices.id} = ${corrections.invoiceId}
  cross join lateral (
    select ${linesOf(creditedItems.amount)} from ${creditedItems}
    join ${invoiceItems} on ${invoiceItems.id} = ${creditedItems.itemId}
    where ${creditedItems.correctionId} = ${corrections.id}
  ) as lines
  where ${corrections.kind} = 'credit_note' and ${whoseAre(invoices.customerId, whose)}
)`;

/**
 * Money that moved, on its day: what invoices got of it or gave back, and what
 * became credit or was taken from it. The rest was only noted.
 */
export const movements = (whose: Whose) => sql`movements as (
  select ${transactions.id} as id, ${transactions.customerId} as customer_id, ${transactions.paidOn} as day,
    case when ${transactions.strikeOf} is not null then 'Struck'
      when ${transactions.amount} > 0 then 'Paid' else 'PaidBack' end as kind,
    ${transactions.gateway} as gateway, ${transactions.reference} as reference, ${transactions.amount} as amount,
    ${transactions.fee} as fee,
    case when ${transactions.takenAmount} is not null then jsonb_build_object(
      'amount', jsonb_build_object('amount', ${transactions.takenAmount}, 'currency', jsonb_build_object(
        'code', ${transactions.takenCurrency},
        'decimals', (select ${currencies.decimals} from ${currencies} where ${currencies.code} = ${transactions.takenCurrency})
      )),
      'rate', ${transactions.rate}
    ) end as taken,
    coalesce(shares.allocated, 0) as allocated, coalesce(shares.invoices, '[]'::jsonb) as invoices,
    coalesce((
      select sum(${creditEntries.amount}) from ${creditEntries} where ${creditEntries.transactionId} = ${transactions.id}
    ), 0) as credited
  from ${transactions}
  cross join lateral (
    select sum(${allocations.amount}) as allocated,
      jsonb_agg(jsonb_build_object('invoiceId', ${invoices.id}, 'invoice', ${invoices.number}) order by ${invoices.number})
        as invoices
    from ${allocations} join ${invoices} on ${invoices.id} = ${allocations.invoiceId}
    where ${allocations.transactionId} = ${transactions.id}
  ) as shares
  where ${whose === null ? sql`not ${transactions.isPast}` : whoseAre(transactions.customerId, whose)}
)`;

/** Credit given or taken for no invoice and no money. */
export const grants = (whose: Whose) =>
  sql`${creditEntries.invoiceId} is null and ${creditEntries.transactionId} is null
    and ${whoseAre(creditEntries.customerId, whose)}`;

/** Whether credit was given or used here, and not in another system before. */
export const isOwnCredit = sql`${creditEntries.reason} ->> '_tag' <> 'Imported'`;

/** The day of a moment, as the operator counts days. */
export const dayIn = (moment: AnyColumn, zone: string) => sql`(${moment} at time zone ${zone})::date`;

const Row = Schema.Struct({ entry: Schema.Struct({ day: CalendarDate, change: Change, amount: Amount.Amount }) });

const decodeRow = Schema.decodeUnknownEffect(Row);

/** The changes of what someone owes until a day, in their order. Those that change nothing are left out. */
const changesUntil = Effect.fnUntraced(function* (whose: CustomerId, until: CalendarDate) {
  const { stream } = yield* Database;
  const { settings } = yield* Office;
  const zone = DateTime.zoneToString(settings.timeZone);
  const query: SQL = sql`with ${documents(whose)}, ${movements(whose)}
    select jsonb_build_object('day', day::text, 'change', change, 'amount', amount) as entry
    from (
      select day, id,
        jsonb_strip_nulls(jsonb_build_object('_tag', kind, 'invoiceId', invoice_id, 'invoice', invoice, 'note', note))
          as change,
        total - funds as amount
      from documents
      union all
      select day, id, jsonb_strip_nulls(jsonb_build_object('_tag', kind, 'invoices', invoices, 'taken', taken)),
        -(allocated + credited)
      from movements
      union all
      select ${dayIn(creditEntries.createdAt, zone)}, ${creditEntries.id},
        jsonb_build_object('_tag', 'Granted', 'reason', ${creditEntries.reason}), -${creditEntries.amount}
      from ${creditEntries}
      where ${grants(whose)}
    ) as changes
    where amount <> 0 and day <= ${until}::date
    -- What has the same day is in the order in which it was written, as IDs grow with time.
    order by day, id`;
  const rows = yield* Stream.runCollect(stream(query));
  return yield* Effect.forEach(rows, (row) => Effect.map(Effect.orDie(decodeRow(row)), ({ entry }) => entry));
});

/** The statement of the account for the days that were asked for, in its currency. */
export const statement = Effect.fn("Books.statement")(function* (filter: SpanFilter) {
  const { customer, currency } = yield* Account;
  const { today } = yield* Office;
  const span = spanOf(filter, today);
  const all = yield* changesUntil(customer.id, span.until);
  const money = (amount: Amount.Amount) => ({ amount, currency: { code: currency.code, decimals: currency.decimals } });
  const [before, within] = Array.span(all, ({ day }) => day < span.from);
  const opening = Amount.sumAll(Array.map(before, ({ amount }) => amount));
  const lines = Array.mapAccum(within, opening, (balance, entry): [Amount.Amount, StatementLine] => {
    const after = Amount.sum(balance, entry.amount);
    return [after, { ...entry, amount: money(entry.amount), balance: money(after) }];
  });
  const [closing, written] = lines;
  return { span, opening: money(opening), lines: written, closing: money(closing) } satisfies Statement;
});

/** The statement for a spreadsheet. */
export const file = Effect.fn("Books.file")(function* (session: CustomerSession, filter: SpanFilter) {
  const { lines } = yield* statement(filter);
  return yield* OwnFiles.table(session, "statement", ["day", "description", "amount", "balance"], (words) =>
    Array.map(lines, ({ amount, balance, change, day }) => ({
      day: { _tag: "Day", value: day },
      description: { _tag: "Text", value: Change.match(change, words.messages.statement.change(words.format)) },
      amount: { _tag: "Money", value: amount },
      balance: { _tag: "Money", value: balance },
    })),
  );
});

/** Mails the statement of some days to the customer, with its document. */
export const send = Effect.fn("Books.send")(function* (span: Span) {
  const { customer } = yield* Account;
  yield* mailCustomer(customer.id, { _tag: "Statement", customerId: customer.id, span });
  yield* auditAccount({ _tag: "StatementSent", span });
});
