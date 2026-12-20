/**
 * Quotes, which staff write for customers and for people who may become
 * customers. One that is accepted becomes an invoice, once.
 */
import { and, eq, isNull } from "drizzle-orm";
import { Array, DateTime, Effect, Predicate, Struct } from "effect";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import { NotFound } from "#domain/Errors";
import type { CustomerId, QuoteId } from "#domain/Ids";
import type { Currency } from "#domain/Money";
import { pageOf, size } from "#domain/Page";
import {
  amountOf,
  type Prospect,
  type QuoteEntry,
  type QuoteFilter,
  type QuoteInput,
  type QuoteLine,
  type QuoteView,
  type StaffQuoteEntry,
  type StaffQuoteFilter,
  type StaffQuoteView,
  usualDays,
} from "#domain/Quotes";
import type { CustomerName } from "#domain/Reference";
import * as Tax from "#domain/Tax";
import { QuoteStage } from "#domain/Vocabulary";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after, given, matching } from "./database/Search.ts";
import * as Invoices from "./Invoices.ts";
import { mail, mailCustomer } from "./Jobs.ts";
import * as Ledger from "./Ledger.ts";
import { Account, accountWording, asked, audit, first, known, Office, withAccount } from "./Operation.ts";
import { ofCustomer } from "./Reference.ts";
import * as Tokens from "./security/Tokens.ts";
import * as Taxes from "./Taxes.ts";
import { wordingFor } from "./Wording.ts";

const { quotes, quoteItems } = tables;

type Quote = typeof quotes.$inferSelect;

const ownerOf = Effect.fnUntraced(function* (id: QuoteId) {
  const writer = yield* Writer;
  const found = yield* asked(writer.query.quotes.findFirst({ where: { id }, columns: { customerId: true } }));
  return found.customerId;
});

/** A quote that is for the given account or for none, and that nobody else changes meanwhile. */
const locked = Effect.fnUntraced(function* (id: QuoteId, customerId: CustomerId | null) {
  const writer = yield* Writer;
  const isFor = Predicate.isNull(customerId) ? isNull(quotes.customerId) : eq(quotes.customerId, customerId);
  return yield* asked(
    first(
      writer
        .select()
        .from(quotes)
        .where(and(eq(quotes.id, id), isFor))
        .for("update"),
    ),
  );
});

/** Does something with a quote. The account that it is for is locked first, as in every other operation. */
const withQuote = Effect.fnUntraced(function* <A, E, R>(id: QuoteId, effect: (quote: Quote) => Effect.Effect<A, E, R>) {
  const customerId = yield* ownerOf(id);
  const work = Effect.flatMap(locked(id, customerId), effect);
  return yield* Predicate.isNull(customerId) ? work : withAccount(customerId)(work);
});

/** Nothing changes any more about a quote that has become an invoice. */
const unlessAccepted = ({ stage }: Quote) => (stage === "accepted" ? Ledger.refuse("quote_accepted") : Effect.void);

const nameOf = ({ id, number }: Pick<Quote, "id" | "number">) => ({ quoteId: id, quote: number });

const addLines = Effect.fnUntraced(function* (quoteId: QuoteId, lines: ReadonlyArray<QuoteLine>) {
  const writer = yield* Writer;
  yield* writer.insert(quoteItems).values(Array.map(lines, (line) => ({ ...line, quoteId })));
});

const valuesOf = ({ notes, recipient, subject, validUntil }: QuoteInput) => ({
  subject,
  validUntil,
  notes,
  ...(recipient._tag === "Customer"
    ? { customerId: recipient.id, prospect: null, currency: null }
    : { customerId: null, prospect: recipient.prospect, currency: recipient.currency }),
});

const insert = Effect.fnUntraced(function* (
  values: Omit<typeof quotes.$inferInsert, "number">,
  lines: ReadonlyArray<QuoteLine>,
) {
  const writer = yield* Writer;
  const number = yield* Tokens.text(10, "0123456789");
  const { id } = yield* known(
    first(
      writer
        .insert(quotes)
        .values({ ...values, number })
        .returning({ id: quotes.id }),
    ),
  );
  yield* addLines(id, lines);
  yield* audit({ _tag: "RecordSaved", record: "quote", name: number }, values.customerId);
  return id;
});

/** Writes a quote, which only staff see until it is sent. */
export const create = Effect.fn("Quotes.create")((input: QuoteInput) => insert(valuesOf(input), input.lines));

/** Changes a quote. One that was sent already changes for its reader too. */
export const edit = Effect.fn("Quotes.edit")((id: QuoteId, input: QuoteInput) =>
  withQuote(
    id,
    Effect.fnUntraced(function* (quote) {
      yield* unlessAccepted(quote);
      const writer = yield* Writer;
      const values = valuesOf(input);
      yield* writer.update(quotes).set(values).where(eq(quotes.id, id));
      yield* writer.delete(quoteItems).where(eq(quoteItems.quoteId, id));
      yield* addLines(id, input.lines);
      yield* audit({ _tag: "RecordSaved", record: "quote", name: quote.number }, values.customerId);
    }),
  ),
);

/** Writes the same quote once more, for the same reader, as a draft of its own. */
export const duplicate = Effect.fn("Quotes.duplicate")(function* (id: QuoteId) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const { items, ...quote } = yield* asked(
    read.query.quotes.findFirst({
      where: { id },
      columns: { customerId: true, prospect: true, currency: true, subject: true, notes: true },
      with: { items: { columns: { id: false, quoteId: false }, orderBy: { id: "asc" } } },
    }),
  );
  return yield* insert({ ...quote, validUntil: CalendarDate.addDays(today, usualDays) }, items);
});

export const remove = Effect.fn("Quotes.remove")((id: QuoteId) =>
  withQuote(
    id,
    Effect.fnUntraced(function* (quote) {
      yield* unlessAccepted(quote);
      const writer = yield* Writer;
      yield* writer.delete(quotes).where(eq(quotes.id, id));
      yield* audit({ _tag: "RecordDeleted", record: "quote", name: quote.number }, quote.customerId);
    }),
  ),
);

/** Shows a quote to whom it is for, and tells them. One that was declined can be offered again. */
export const send = Effect.fn("Quotes.send")((id: QuoteId) =>
  withQuote(
    id,
    Effect.fnUntraced(function* (quote) {
      yield* unlessAccepted(quote);
      const { today } = yield* Office;
      if (CalendarDate.isBefore(quote.validUntil, today)) return yield* Ledger.refuse("quote_expired");
      const writer = yield* Writer;
      yield* writer.update(quotes).set({ stage: "delivered" }).where(eq(quotes.id, id));
      const message = { _tag: "QuoteDelivered", quoteId: id } as const;
      yield* Predicate.isNull(quote.customerId)
        ? mail({ _tag: "Prospect", quoteId: id }, message)
        : mailCustomer(quote.customerId, message);
      return yield* audit({ _tag: "QuoteDelivered", ...nameOf(quote) }, quote.customerId);
    }),
  ),
);

/** Raises the invoice for a quote of the account. */
const fulfil = Effect.fnUntraced(function* (quote: Quote) {
  const writer = yield* Writer;
  const { today } = yield* Office;
  const { format, messages } = yield* accountWording;
  const lines = yield* writer.query.quoteItems.findMany({ where: { quoteId: quote.id }, orderBy: { id: "asc" } });
  const invoice = yield* Invoices.raise({
    lines: Array.map(lines, ({ description, quantity, taxable, ...price }) => ({
      kind: "manual" as const,
      description: quantity === 1 ? description : messages.invoice.times(format.number(quantity), description),
      amount: amountOf({ ...price, quantity }),
      taxable,
    })),
    due: today,
    notes: messages.invoice.quote(quote.number, quote.subject),
    announce: true,
  });
  yield* writer.update(quotes).set({ stage: "accepted", invoiceId: invoice.id }).where(eq(quotes.id, quote.id));
  yield* audit({ _tag: "QuoteAccepted", ...nameOf(quote), ...Ledger.reference(invoice) }, quote.customerId);
  return invoice.id;
});

const turnDown = Effect.fnUntraced(function* (quote: Quote) {
  const writer = yield* Writer;
  yield* writer.update(quotes).set({ stage: "lost" }).where(eq(quotes.id, quote.id));
  yield* audit({ _tag: "QuoteDeclined", ...nameOf(quote) }, quote.customerId);
});

/** Accepts a quote for its customer, such as after a call. Staff may do that also with one that has expired. */
export const acceptFor = Effect.fn("Quotes.acceptFor")(function* (id: QuoteId) {
  const customerId = yield* ownerOf(id);
  if (Predicate.isNull(customerId)) return yield* Ledger.refuse("quote_without_account");
  return yield* withAccount(customerId)(
    Effect.gen(function* () {
      const quote = yield* locked(id, customerId);
      yield* unlessAccepted(quote);
      return yield* fulfil(quote);
    }),
  );
});

/** Notes that nothing came of a quote. */
export const giveUp = Effect.fn("Quotes.giveUp")((id: QuoteId) =>
  withQuote(id, (quote) => Effect.andThen(unlessAccepted(quote), turnDown(quote))),
);

/** A quote that the account has received and not answered yet. */
const open = Effect.fnUntraced(function* (id: QuoteId) {
  const { customer } = yield* Account;
  const quote = yield* locked(id, customer.id);
  if (quote.stage === "draft") return yield* new NotFound();
  return quote.stage === "delivered" ? quote : yield* Ledger.refuse("quote_not_open");
});

/** Accepts a quote of the account, which makes an invoice of it. Answers the ID of the invoice. */
export const accept = Effect.fn("Quotes.accept")(function* (id: QuoteId) {
  const { today } = yield* Office;
  const quote = yield* open(id);
  return CalendarDate.isBefore(quote.validUntil, today) ? yield* Ledger.refuse("quote_expired") : yield* fulfil(quote);
});

export const decline = Effect.fn("Quotes.decline")(function* (id: QuoteId) {
  yield* turnDown(yield* open(id));
});

const ofMoney = { columns: { code: true, decimals: true } } as const;

/** Whom a quote is for, and the currency of its amounts. */
type Side<Owner> =
  | { readonly _tag: "Customer"; readonly customer: Owner; readonly currency: Currency }
  | { readonly _tag: "Prospect"; readonly prospect: Prospect; readonly currency: Currency };

/** The customer or the prospect. The database makes sure that there is one of them. */
const sideOf = <Owner extends { readonly money: Currency }>({
  customer,
  money,
  prospect,
}: {
  readonly customer: Owner | null;
  readonly money: Currency | null;
  readonly prospect: Prospect | null;
}): Effect.Effect<Side<Owner>> =>
  Predicate.isNotNull(customer)
    ? Effect.succeed({ _tag: "Customer", customer, currency: customer.money })
    : Predicate.isNotNull(prospect) && Predicate.isNotNull(money)
      ? Effect.succeed({ _tag: "Prospect", prospect, currency: money })
      : Effect.die("This quote is for nobody.");

const recipientOf = (side: Side<typeof CustomerName.Type>): StaffQuoteEntry["recipient"] =>
  side._tag === "Customer"
    ? { _tag: side._tag, ...Struct.pick(side.customer, ["id", "name", "group"]) }
    : { _tag: side._tag, prospect: side.prospect };

const sumOf = (lines: ReadonlyArray<Parameters<typeof amountOf>[0]>) => Amount.sumAll(Array.map(lines, amountOf));

const select = Effect.fnUntraced(function* (
  { before, customerId, search, stage }: StaffQuoteFilter,
  stages: ReadonlyArray<QuoteStage>,
) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const found = yield* read.query.quotes.findMany({
    where: {
      id: after(before),
      customerId: given(customerId),
      stage: { in: Array.filter(stages, (one) => stage === undefined || stage === one) },
      RAW: ({ number, subject }) => given(matching(search, [number, subject])),
    },
    columns: { id: true, number: true, subject: true, stage: true, validUntil: true, prospect: true },
    with: {
      customer: ofCustomer,
      money: ofMoney,
      items: { columns: { quantity: true, unitPrice: true, discount: true } },
    },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  return yield* Effect.forEach(found, ({ customer, items, money, prospect, ...quote }) =>
    Effect.map(sideOf({ customer, money, prospect }), (side) => ({
      ...quote,
      isExpired: CalendarDate.isBefore(quote.validUntil, today),
      sum: { amount: sumOf(items), currency: side.currency },
      recipient: recipientOf(side),
    })),
  );
});

/** The quotes that match, the newest first. */
export const staffList = Effect.fn("Quotes.staffList")(function* (filter: StaffQuoteFilter) {
  return pageOf<StaffQuoteEntry>(yield* select(filter, QuoteStage.literals));
});

/** Customers do not see what is not sent yet. */
const sent = QuoteStage.pick(["accepted", "delivered", "lost"]).literals;

/** The quotes that the account has received, the newest first. */
export const list = Effect.fn("Quotes.list")(function* (filter: QuoteFilter) {
  const { customer } = yield* Account;
  const found = yield* select({ ...filter, customerId: customer.id }, sent);
  return pageOf<QuoteEntry>(Array.map(found, Struct.omit(["recipient", "sum"])));
});

/**
 * A quote with what it costs, and how to speak to its reader. The taxes of
 * one that was accepted are those of its invoice, and else those of today.
 */
export const find = Effect.fn("Quotes.find")(function* (id: QuoteId, customerId?: CustomerId) {
  const { read } = yield* Database;
  const { settings, today } = yield* Office;
  const { createdAt, customer, invoice, items, money, prospect, ...quote } = yield* asked(
    read.query.quotes.findFirst({
      where: { id, customerId: given(customerId), ...(customerId === undefined ? {} : { stage: { in: [...sent] } }) },
      with: {
        customer: {
          columns: {
            id: true,
            name: true,
            company: true,
            address: true,
            taxId: true,
            payerId: true,
            confirmedTaxId: true,
            taxExempt: true,
            language: true,
            timeZone: true,
          },
          with: ofCustomer.with,
        },
        money: ofMoney,
        invoice: true,
        items: { columns: { id: false, quoteId: false }, orderBy: { id: "asc" } },
      },
    }),
  );
  const side = yield* sideOf({ customer, money, prospect });
  const buyer =
    side._tag === "Customer"
      ? side.customer
      : { ...side.prospect, confirmedTaxId: null, taxExempt: false, timeZone: null };
  const wording = wordingFor({ ...buyer, region: buyer.address?.country ?? null }, settings);
  const policy = Predicate.isNull(invoice)
    ? (yield* side._tag === "Customer" ? Invoices.taxesOf(side.customer) : Taxes.of(buyer)).taxes
    : Invoices.policyOf(invoice);
  const lines = Array.map(items, (line) => ({ ...line, amount: amountOf(line) }));
  const { subtotal, total } = Tax.compute(policy, lines);
  const own: QuoteView = {
    id,
    number: quote.number,
    subject: quote.subject,
    stage: quote.stage,
    validUntil: quote.validUntil,
    isExpired: CalendarDate.isBefore(quote.validUntil, today),
    createdOn: CalendarDate.ofInstant(DateTime.setZone(createdAt, settings.timeZone)),
    notes: quote.notes,
    currency: side.currency,
    lines,
    subtotal,
    taxes: Tax.charges(policy, lines, wording.translate),
    taxInclusive: policy.inclusive,
    total,
    invoice: Predicate.isNull(invoice) ? null : Struct.pick(invoice, ["id", "number", "status"]),
  };
  return { own, side, buyer, wording };
});

/** A quote of the account as its customer sees it. */
export const view = Effect.fn("Quotes.view")(function* (id: QuoteId) {
  const { customer } = yield* Account;
  return (yield* find(id, customer.id)).own;
});

/** A quote as staff see it. */
export const staffView = Effect.fn("Quotes.staffView")(function* (id: QuoteId) {
  const { own, side } = yield* find(id);
  return { ...own, recipient: recipientOf(side) } satisfies StaffQuoteView;
});
