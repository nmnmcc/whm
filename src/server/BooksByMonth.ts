/**
 * The books month by month, and what of them the accountant has. What was
 * handed over once is known entry by entry: a payment of November that is
 * entered in December is an entry of November that the accountant does not
 * have, and gets into a file of its own. An entry never changes, as the ledger
 * only grows, so that whoever has it once has it for good.
 */
import { count, eq, inArray, sql } from "drizzle-orm";
import { Array, DateTime, Effect, Option, pipe, Record, Schema, Stream, String, Struct } from "effect";

import * as Amount from "#domain/Amount";
import type {
  BooksEntry,
  BooksEntryFilter,
  BooksHandover,
  BooksMonth,
  BooksMonthView,
  BooksYear,
  BooksYearFilter,
} from "#domain/Books";
import { CalendarDate, Month, monthOf } from "#domain/CalendarDate";
import { BookedId, BooksHandoverId, CustomerId, type InvoiceId, TransactionId } from "#domain/Ids";
import { pageOf, size } from "#domain/Page";
import { Rate } from "#domain/Rate";
import { type BookAccounts, companyCountry } from "#domain/Settings";
import { type Span, spanOfMonth } from "#domain/Spans";
import { CountryCode } from "#domain/Text";

import { actingAdmin } from "./Actor.ts";
import { dayIn, isOwnCredit } from "./Books.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { accountsOf, Booked, bookings, postingsIn, postingsOf, revenueAt } from "./Journal.ts";
import { refuse } from "./Ledger.ts";
import { asked, audit, first, known, Office, officeWording } from "./Operation.ts";
import { type Reads, wordingFor } from "./Wording.ts";

const { booksHanded, booksHandovers, creditEntries, customers, invoices, transactions } = tables;

/** The rate by which revenue finds its account, and nothing for what has one in any case. */
const rate = sql`case when what ->> '_tag' in ('Invoiced', 'Debited', 'Credited') and not (what ->> 'reverseCharge')::boolean
  then nullif((what ->> 'rate')::int, 0) end`;

const Tally = Schema.Struct({
  tally: Schema.Struct({
    month: Month,
    rate: Schema.NullOr(Rate),
    country: Schema.NullOr(CountryCode),
    entries: Schema.Int,
    open: Schema.Int,
  }),
});
const decodeTally = Schema.decodeUnknownEffect(Tally);

const isPlaced = (accounts: BookAccounts | null, ofRate: Rate | null, country: CountryCode | null) =>
  accounts === null || ofRate === null || Option.isSome(revenueAt(accounts, ofRate, country));

/** What was handed over of some months, the newest first. */
const handoversOf = Effect.fnUntraced(function* (months: ReadonlyArray<Month>) {
  const { read } = yield* Database;
  return yield* read.query.booksHandovers.findMany({
    where: { month: { in: [...months] } },
    with: { admin: { columns: { name: true } } },
    orderBy: { id: "desc" },
  });
});

/** The months of some days in which anything was booked, the newest first. */
const monthsIn = Effect.fnUntraced(function* (span: Span) {
  const { settings } = yield* Office;
  const { stream } = yield* Database;
  const rows = yield* Stream.runCollect(
    stream(sql`with ${yield* bookings(span)}
      select jsonb_build_object('month', month, 'rate', rate, 'country', country,
        'entries', count(*), 'open', count(*) filter (where handover_id is null)) as tally
      from (
        select to_char(day, 'YYYY-MM') as month, handover_id, ${rate} as rate,
          case when ${rate} is not null then what ->> 'country' end as country
        from bookings
      ) as booked
      group by month, rate, country
      order by month desc, rate, country`),
  );
  const tallies = yield* Effect.forEach(rows, (row) => Effect.map(Effect.orDie(decodeTally(row)), Struct.get("tally")));
  const months = Array.dedupe(Array.map(tallies, Struct.get("month")));
  const handovers = yield* handoversOf(months);
  return Array.map(months, (month): BooksMonth => {
    const own = Array.filter(tallies, (tally) => tally.month === month);
    return {
      month,
      entries: Array.reduce(own, 0, (sum, { entries: some }) => sum + some),
      open: Array.reduce(own, 0, (sum, { open }) => sum + open),
      unplaced: Array.flatMap(own, ({ country, open, rate: ofRate }) =>
        open === 0 || ofRate === null || isPlaced(settings.bookAccounts, ofRate, country)
          ? []
          : [{ rate: ofRate, country, entries: open }],
      ),
      handedAt: pipe(
        Array.findFirst(handovers, (handover) => handover.month === month),
        Option.match({ onNone: () => null, onSome: Struct.get("handedAt") }),
      ),
    };
  });
});

const Beginning = Schema.Struct({ first: Schema.NullOr(CalendarDate) });
const decodeBeginning = Schema.decodeUnknownEffect(Beginning);

/** The day on which the books begin, as they have it in the tables that they are made from. */
const beginning = Effect.gen(function* () {
  const { settings } = yield* Office;
  const { stream } = yield* Database;
  const zone = DateTime.zoneToString(settings.timeZone);
  const [row] = yield* Stream.runCollect(
    stream(sql`select least(
      (select min(${invoices.issuedOn}) from ${invoices} where ${invoices.isFinal} and ${invoices.past} is null),
      (select min(${transactions.paidOn}) from ${transactions} where not ${transactions.isPast}),
      (select min(${dayIn(creditEntries.createdAt, zone)}) from ${creditEntries} where ${isOwnCredit})
    )::text as first`),
  );
  return (yield* Effect.orDie(decodeBeginning(row))).first;
});

const yearIn = (day: CalendarDate) => String.slice(0, 4)(day);

export const year = Effect.fn("BooksByMonth.year")(function* ({ year: wanted }: typeof BooksYearFilter.Type) {
  const { settings, today } = yield* Office;
  const chosen = wanted ?? yearIn(today);
  const began = yield* beginning;
  return {
    isSetUp: settings.bookAccounts !== null,
    year: chosen,
    first: began === null ? null : yearIn(began),
    months: yield* monthsIn({
      from: CalendarDate.make(`${chosen}-01-01`),
      until: CalendarDate.make(`${chosen}-12-31`),
    }),
  } satisfies BooksYear;
});

const Moved = Schema.Struct({
  money: Schema.Struct({
    currency: Booked.fields.currency,
    received: Amount.Amount,
    refunded: Amount.Amount,
    fees: Amount.Amount,
  }),
});
const decodeMoved = Schema.decodeUnknownEffect(Moved);

/** What came in, went back and was kept on some days. A payment that is struck out never came. */
const moneyIn = Effect.fnUntraced(function* (span: Span) {
  const { stream } = yield* Database;
  const amount = sql`(what ->> 'amount')::numeric`;
  const rows = yield* Stream.runCollect(
    stream(sql`with ${yield* bookings(span)}
      select jsonb_build_object('currency', currency,
        'received', coalesce(sum(${amount}) filter (where what ->> '_tag' in ('Paid', 'Struck')), 0),
        'refunded', coalesce(-sum(${amount}) filter (where what ->> '_tag' = 'PaidBack'), 0),
        'fees', sum((what ->> 'fee')::numeric)) as money
      from bookings where what ->> '_tag' in ('Paid', 'PaidBack', 'Struck')
      group by currency order by currency ->> 'code'`),
  );
  return yield* Effect.forEach(rows, (row) =>
    Effect.map(Effect.orDie(decodeMoved(row)), ({ money: { currency, fees, received, refunded } }) => ({
      received: { amount: received, currency },
      refunded: { amount: refunded, currency },
      fees: { amount: fees, currency },
    })),
  );
});

/** A month, also one in which nothing was booked. */
export const view = Effect.fn("BooksByMonth.view")(function* (month: Month) {
  const { read } = yield* Database;
  const span = spanOfMonth(month);
  const [found] = yield* monthsIn(span);
  const handovers = yield* handoversOf([month]);
  const counts = yield* read
    .select({ id: booksHanded.handoverId, entries: count() })
    .from(booksHanded)
    .where(inArray(booksHanded.handoverId, Array.map(handovers, Struct.get("id"))))
    .groupBy(booksHanded.handoverId);
  const sizes = Record.fromEntries(Array.map(counts, ({ entries: many, id }) => [id, many]));
  return {
    ...(found ?? { month, entries: 0, open: 0, unplaced: [], handedAt: null }),
    money: yield* moneyIn(span),
    handovers: Array.map(handovers, ({ admin, handedAt, id }): BooksHandover => ({
      id,
      handedAt,
      admin: admin?.name ?? null,
      entries: sizes[id] ?? 0,
    })),
  } satisfies BooksMonthView;
});

const Listed = Schema.Struct({
  listed: Schema.Struct({
    id: BookedId,
    handoverId: Schema.NullOr(BooksHandoverId),
    customer: Schema.Struct({ id: CustomerId, name: Schema.String }),
    booked: Booked,
  }),
});
const decodeListed = Schema.decodeUnknownEffect(Listed);

type Subject = Pick<BooksEntry, "about" | "document">;

const ofInvoice = (document: string, id: InvoiceId): Subject => ({ document, about: { _tag: "Invoice", id } });

/** What an entry is called, and what it is about. */
const subjectOf = (id: BookedId, { what }: Booked) => {
  const ofMoney = ({ reference }: { readonly reference: string }): Subject => ({
    document: reference,
    about: { _tag: "Payment", id: TransactionId.make(id) },
  });
  return Booked.fields.what.match(what, {
    Invoiced: ({ invoice, invoiceId }) => ofInvoice(invoice, invoiceId),
    Debited: ({ invoiceId, note }) => ofInvoice(note, invoiceId),
    Credited: ({ invoiceId, note }) => ofInvoice(note, invoiceId),
    Paid: ofMoney,
    PaidBack: ofMoney,
    Struck: ofMoney,
    Granted: (): Subject => ({ document: "", about: null }),
    Moved: ({ invoice }): Subject => ({ document: invoice, about: null }),
  });
};

/** What was booked in a month with its postings, on the accounts that it was handed over with or that hold now. */
export const entries = Effect.fn("BooksByMonth.entries")(function* (
  month: Month,
  { before, only }: BooksEntryFilter,
  { language, timeZone }: Omit<Reads, "region">,
) {
  const { settings } = yield* Office;
  const { stream } = yield* Database;
  const wording = wordingFor({ language, timeZone, region: companyCountry(settings) }, settings);
  const rows = yield* Stream.runCollect(
    stream(sql`with ${yield* bookings({ ...spanOfMonth(month), part: only })}
      select jsonb_build_object('id', bookings.id, 'handoverId', bookings.handover_id,
        'customer', jsonb_build_object('id', ${customers.id}, 'name', ${customers.name}),
        'booked', jsonb_build_object('day', bookings.day::text, 'what', bookings.what, 'currency', bookings.currency,
          'omission', bookings.omission)) as listed
      from bookings join ${customers} on ${customers.id} = bookings.customer_id
      ${before === undefined ? sql`` : sql`where (bookings.day, bookings.id) < (select day, id from bookings where id = ${before})`}
      order by bookings.day desc, bookings.id desc limit ${size + 1}`),
  );
  const { entries: listed, isLast } = pageOf(
    yield* Effect.forEach(rows, (row) => Effect.map(Effect.orDie(decodeListed(row)), Struct.get("listed"))),
  );
  const handovers = yield* handoversOf([month]);
  const found = yield* Effect.forEach(
    listed,
    Effect.fnUntraced(function* ({ booked, customer, handoverId, id }) {
      const { currency, day, what } = booked;
      const accounts = Option.match(
        Array.findFirst(handovers, (handover) => handover.id === handoverId),
        { onNone: () => settings.bookAccounts, onSome: Struct.get("accounts") },
      );
      const charged = "rate" in what && !what.reverseCharge && what.rate !== 0 ? what : null;
      const country = charged?.country ?? null;
      const isWritten = accounts !== null && isPlaced(accounts, charged?.rate ?? null, country);
      const postings = isWritten ? yield* postingsOf(accounts, false, wording)(booked) : [];
      return {
        id,
        day,
        ...subjectOf(id, booked),
        customer,
        isHanded: handoverId !== null,
        postings: Array.map(postings, ({ amount, credit, debit, text }) => ({
          text,
          debit,
          credit,
          amount: { amount, currency },
        })),
        unplaced:
          charged === null || isWritten
            ? null
            : { rate: charged.rate, country, amount: { amount: charged.total, currency } },
      } satisfies BooksEntry;
    }),
  );
  return { entries: found, isLast };
});

/** Notes that the accountant has all of a month now, on the accounts that hold today. */
export const handOver = Effect.fn("BooksByMonth.handOver")(function* (month: Month) {
  const writer = yield* Writer;
  const { now, today } = yield* Office;
  if (month >= monthOf(today)) return yield* refuse("books_month_running");
  const accounts = yield* accountsOf;
  const { id } = yield* known(
    first(
      writer
        .insert(booksHandovers)
        .values({ month, accounts, adminId: yield* actingAdmin, handedAt: now })
        .returning({ id: booksHandovers.id }),
    ),
  );
  const span = spanOfMonth(month);
  const { stream } = yield* Database;
  // Of two who say so at once, the second one finds nothing left.
  const handed = yield* Stream.runCollect(
    stream(sql`with ${yield* bookings({ ...span, part: "open" })}
      insert into ${booksHanded} (${sql.identifier(booksHanded.entryId.name)}, ${sql.identifier(booksHanded.handoverId.name)})
      select id, ${id}::uuid from bookings
      on conflict do nothing returning ${sql.identifier(booksHanded.entryId.name)} as id`),
  );
  if (Array.isReadonlyArrayEmpty(handed)) return yield* refuse("books_nothing_open");
  // What cannot be written into a file cannot have been handed over.
  yield* postingsIn({ ...span, part: id }, false, yield* officeWording);
  yield* audit({ _tag: "BooksHandedOver", handoverId: id, month: span.from, entries: handed.length });
  return id;
});

export const takeBack = Effect.fn("BooksByMonth.takeBack")(function* (id: BooksHandoverId) {
  const writer = yield* Writer;
  const { month } = yield* asked(
    first(writer.delete(booksHandovers).where(eq(booksHandovers.id, id)).returning({ month: booksHandovers.month })),
  );
  yield* audit({ _tag: "BooksTakenBack", month: spanOfMonth(month).from });
});
