/**
 * The books as the ledger holds them: what customers were charged, what they
 * paid and got back, and what they were given, each at its moment. Statements
 * of account are written from here, so that they say what the ledger says.
 *
 * An invoice charges its total from the day it is issued, without what it
 * sells of credit, which is paid in advance and not owed. A cancelled one
 * charges nothing from the moment it was cancelled. Money that goes back for a
 * paid invoice lowers what it charges; money that goes back before it is paid
 * only leaves it less paid. Credit that moves between the customer and an
 * invoice changes nothing of what they owe, as their credit is part of that.
 */
import { type AnyColumn, type SQL, sql } from "drizzle-orm";
import { Array, DateTime, Effect, Schema, Stream } from "effect";

import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import type { CustomerId } from "#domain/Ids";
import { type Span, type SpanFilter, spanOf } from "#domain/Spans";
import { Change, type Statement, type StatementLine } from "#domain/Statements";

import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { mailCustomer } from "./Jobs.ts";
import { Account, auditAccount, Office } from "./Operation.ts";

const { activities, creditEntries, invoiceItems, invoices, transactions } = tables;

/** Whose books are read: those of one customer, or of everyone. */
type Whose = CustomerId | null;

const whoseAre = (column: AnyColumn, whose: Whose) => (whose === null ? sql`true` : sql`${column} = ${whose}`);

/** Each invoice with what it charges once it is issued. */
const bills = (whose: Whose) => sql`bills as (
  select ${invoices.id} as id, ${invoices.customerId} as customer_id, ${invoices.number} as number,
    ${invoices.status} as status, ${invoices.issuedOn} as issued_on, ${invoices.paidAt} as paid_at,
    ${invoices.total} - coalesce((
      select sum(${invoiceItems.amount}) from ${invoiceItems}
      where ${invoiceItems.invoiceId} = ${invoices.id} and ${invoiceItems.kind} = 'funds'
    ), 0) as charge
  from ${invoices}
  where ${whoseAre(invoices.customerId, whose)}
)`;

/** What changed what a customer owes, with a positive amount for more, in the order in which it happened. */
const changes = (whose: Whose, zone: string) => sql`changes as (
  select 'Invoiced' as kind, 0 as rank, id as invoice_id, number, customer_id, null::jsonb as reason,
    issued_on::timestamp at time zone ${zone} as at, charge as amount
  from bills where number is not null and status <> 'draft'
  union all
  select 'Cancelled', 4, id, number, customer_id, null,
    coalesce((
      select min(${activities.createdAt}) from ${activities}
      where ${activities.customerId} = bills.customer_id
        and ${activities.activity} ->> '_tag' in ('InvoiceCancelled', 'InvoiceWaived')
        and ${activities.activity} ->> 'invoiceId' = bills.id::text
    ), issued_on::timestamp at time zone ${zone}),
    -charge
  from bills where number is not null and status = 'cancelled'
  union all
  select case when ${transactions.amount} > 0 then 'Paid' else 'PaidBack' end,
    case when ${transactions.amount} > 0 then 1 else 3 end,
    bills.id, bills.number, bills.customer_id, null, ${transactions.createdAt}, -${transactions.amount}
  from ${transactions} join bills on bills.id = ${transactions.invoiceId}
  union all
  -- What went back beyond what the invoice held was taken from credit, and lowers no charge.
  select 'Reduced', 2, bills.id, bills.number, bills.customer_id, null, ${transactions.createdAt},
    ${transactions.amount} - coalesce((
      select sum(${creditEntries.amount}) from ${creditEntries}
      where ${creditEntries.invoiceId} = bills.id
        and ${creditEntries.reason} ->> '_tag' = 'RefundTaken'
        and ${creditEntries.reason} ->> 'refund' = ${transactions.reference}
    ), 0)
  from ${transactions} join bills on bills.id = ${transactions.invoiceId}
  where ${transactions.amount} < 0 and ${transactions.createdAt} >= bills.paid_at
  union all
  select 'Reduced', 2, bills.id, bills.number, bills.customer_id, null, ${creditEntries.createdAt},
    -${creditEntries.amount}
  from ${creditEntries} join bills on bills.id = ${creditEntries.invoiceId}
  where ${creditEntries.reason} ->> '_tag' = 'PaymentCredited' and ${creditEntries.createdAt} >= bills.paid_at
  union all
  select 'Granted', 5, null, null, ${creditEntries.customerId}, ${creditEntries.reason}, ${creditEntries.createdAt},
    -${creditEntries.amount}
  from ${creditEntries}
  where ${creditEntries.invoiceId} is null and ${whoseAre(creditEntries.customerId, whose)}
)`;

const Row = Schema.Struct({ entry: Schema.Struct({ day: CalendarDate, change: Change, amount: Amount.Amount }) });

const decodeRow = Schema.decodeUnknownEffect(Row);

/** The changes of what someone owes until a day, in their order. Those that change nothing are left out. */
const changesUntil = Effect.fnUntraced(function* (whose: Whose, until: CalendarDate) {
  const { stream } = yield* Database;
  const { settings } = yield* Office;
  const zone = DateTime.zoneToString(settings.timeZone);
  const query: SQL = sql`with ${bills(whose)}, ${changes(whose, zone)}
    select jsonb_build_object(
      'day', (at at time zone ${zone})::date::text,
      'change', case when kind = 'Granted'
        then jsonb_build_object('_tag', kind, 'reason', reason)
        else jsonb_build_object('_tag', kind, 'invoiceId', invoice_id, 'invoice', number) end,
      'amount', amount
    ) as entry
    from changes
    where amount <> 0 and (at at time zone ${zone})::date <= ${until}::date
    order by at, rank, number`;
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

/** Mails the statement of some days to the customer, with its document. */
export const send = Effect.fn("Books.send")(function* (span: Span) {
  const { customer } = yield* Account;
  yield* mailCustomer(customer.id, { _tag: "Statement", customerId: customer.id, span });
  yield* auditAccount({ _tag: "StatementSent", span });
});
