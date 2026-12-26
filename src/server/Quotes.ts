/**
 * Quotes, which staff write for customers and for people who may become
 * customers, and which customers make of their cart. One that is accepted
 * becomes an invoice, once.
 */
import { and, between, eq, isNotNull, isNull, ne, or } from "drizzle-orm";
import { Array, DateTime, Effect, pipe, Predicate, Struct } from "effect";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import { NotFound, Refused } from "#domain/Errors";
import type { CustomerId, QuoteId } from "#domain/Ids";
import type { Currency } from "#domain/Money";
import type { OrderToQuote } from "#domain/Orders";
import { pageOf, size } from "#domain/Page";
import {
  amountOf,
  type Deposit,
  type OwnQuoteAcceptance,
  type OwnQuoteEntry,
  type OwnQuoteFilter,
  type OwnQuoteState,
  type OwnQuoteSummary,
  type Prospect,
  type QuoteAcceptance,
  type QuotedChange,
  type QuoteInput,
  type QuoteLine,
  type QuoteMessageView,
  type QuoteRead,
  type QuoteSetback,
  type QuoteView,
  type StaffQuoteEntry,
  type StaffQuoteFilter,
  type StaffQuoteView,
  usualDays,
} from "#domain/Quotes";
import * as Rate from "#domain/Rate";
import type { CustomerName } from "#domain/Reference";
import type { Settings } from "#domain/Settings";
import * as Tax from "#domain/Tax";
import { QuoteStage } from "#domain/Vocabulary";
import { counted } from "#localization/Counted";

import { actingAdmin } from "./Actor.ts";
import * as Authors from "./Authors.ts";
import * as Consequences from "./Consequences.ts";
import * as Corrections from "./Corrections.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after, given, matching, searchable } from "./database/Search.ts";
import * as HeldOrders from "./HeldOrders.ts";
import * as Invoices from "./Invoices.ts";
import * as Issuing from "./Issuing.ts";
import { mail, mailCustomer, mailStaff } from "./Jobs.ts";
import * as Ledger from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import { requireProvenActor } from "./Logins.ts";
import {
  Account,
  accountWording,
  asked,
  audit,
  auditAccount,
  first,
  known,
  Office,
  operation,
  withAccount,
} from "./Operation.ts";
import { verifyArea } from "./Places.ts";
import { ofCustomer, ofService, serviceName } from "./Reference.ts";
import * as Tokens from "./security/Tokens.ts";
import * as Services from "./Services.ts";
import * as Taxes from "./Taxes.ts";
import * as Upgrades from "./Upgrades.ts";
import { wordingFor } from "./Wording.ts";
import { newestYear, yearOf } from "./Years.ts";

const { quoteChanges, quoteOrders, quotes, quoteItems } = tables;

export type Quote = typeof quotes.$inferSelect;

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
export const withQuote = Effect.fnUntraced(function* <A, E, R>(
  id: QuoteId,
  effect: (quote: Quote) => Effect.Effect<A, E, R>,
) {
  const customerId = yield* ownerOf(id);
  const work = Effect.flatMap(locked(id, customerId), effect);
  return yield* Predicate.isNull(customerId) ? work : withAccount(customerId)(work);
});

/** Nobody accepts what they have not read. */
export const unlessChanged = ({ version }: Quote, read: QuoteRead) =>
  version === read.version ? Effect.void : Ledger.refuse("quote_changed");

/** Nothing changes any more about a quote that has become an invoice. */
export const unlessAccepted = ({ stage }: Quote) =>
  stage === "accepted" ? Ledger.refuse("quote_accepted") : Effect.void;

export const nameOf = ({ id, number }: Pick<Quote, "id" | "number">) => ({ quoteId: id, quote: number });

type Line = Omit<typeof quoteItems.$inferInsert, "id" | "quoteId">;

const addLines = Effect.fnUntraced(function* (quoteId: QuoteId, lines: ReadonlyArray<Line>) {
  const writer = yield* Writer;
  yield* writer.insert(quoteItems).values(Array.map(lines, (line) => ({ ...line, quoteId })));
});

/** What a quote keeps. The address of whoever has no account yet decides about the taxes. */
const valuesOf = Effect.fnUntraced(function* ({
  deposit,
  introduction,
  notes,
  recipient,
  staffNotes,
  steps,
  subject,
  validUntil,
}: QuoteInput) {
  return {
    subject,
    validUntil,
    introduction,
    notes,
    staffNotes,
    steps,
    depositShare: deposit?.share ?? null,
    restAfter: deposit?.restAfter ?? null,
    ...(recipient._tag === "Customer"
      ? { customerId: recipient.id, prospect: null, currency: null }
      : {
          customerId: null,
          prospect: { ...recipient.prospect, address: yield* verifyArea(recipient.prospect.address) },
          currency: recipient.currency,
        }),
  };
});

type Values = Omit<typeof quotes.$inferInsert, "number">;

const add = Effect.fnUntraced(function* (values: Values, lines: ReadonlyArray<Line>) {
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
  return { id, number };
});

/** Writes a quote for staff, who send it later. */
const insert = Effect.fnUntraced(function* (values: Values, lines: ReadonlyArray<QuoteLine>) {
  const { id, number } = yield* add(values, lines);
  yield* audit({ _tag: "RecordSaved", record: "quote", name: number }, values.customerId);
  return id;
});

type Change = typeof quoteChanges.$inferSelect;
type Order = typeof quoteOrders.$inferSelect;

/** What a quote changes about a service, if it does. */
const changeOf = Effect.fnUntraced(function* (quoteId: QuoteId) {
  const writer = yield* Writer;
  return yield* writer.query.quoteChanges.findFirst({ where: { quoteId } });
});

/** What a customer orders with a quote that they have made of their cart, if it is one. */
const orderOf = Effect.fnUntraced(function* (quoteId: QuoteId) {
  const writer = yield* Writer;
  return yield* writer.query.quoteOrders.findFirst({ where: { quoteId } });
});

/** Whether something is ordered as soon as the quote is accepted. */
const isOrder = (id: QuoteId) => Effect.map(orderOf(id), Predicate.isNotUndefined);

/** Nobody but its customer says what an order is. Whoever wants another one makes another quote. */
export const unlessOrder = (id: QuoteId) =>
  Effect.flatMap(isOrder(id), (is) => (is ? Ledger.refuse("quote_of_order") : Effect.void));

const wrong = (part: keyof QuoteInput) => new Refused({ rule: "quote_of_change", part });

/**
 * A quote that changes a service stays with its customer, is paid at once, and ends before the service is due again, as
 * the price is another one then.
 */
const requireFitting = (
  { deposit, lines, recipient, validUntil }: QuoteInput,
  customerId: CustomerId | null,
  change: Pick<Change, "previousDue"> | undefined,
) => {
  const changes = Array.filter(lines, ({ isChange }) => isChange === true);
  if (changes.length !== (change === undefined ? 0 : 1)) return Effect.fail(wrong("lines"));
  if (change === undefined) return Effect.void;
  if (recipient._tag === "Prospect" || recipient.id !== customerId) return Effect.fail(wrong("recipient"));
  if (deposit !== null) return Effect.fail(wrong("deposit"));
  const { previousDue } = change;
  return Predicate.isNull(previousDue) || CalendarDate.isBefore(validUntil, previousDue)
    ? Effect.void
    : Effect.fail(wrong("validUntil"));
};

/** Writes a quote, which only staff see until it is sent. */
export const create = Effect.fn("Quotes.create")(function* (input: QuoteInput) {
  yield* requireFitting(input, null, undefined);
  return yield* insert(yield* valuesOf(input), input.lines);
});

/** Writes a quote for a change of a service. What the change costs today holds for as long as the quote. */
export const offerChange = Effect.fn("Quotes.offerChange")(({ serviceId, ...wanted }: QuotedChange) =>
  Services.withOwnerOf(serviceId)(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const { customer } = yield* Account;
      const { today } = yield* Office;
      const { format, messages } = yield* accountWording;
      const { change, due, name, recurring, taxable } = yield* Upgrades.offer(serviceId, wanted);
      const { previousDue } = change;
      const usual = CalendarDate.addDays(today, usualDays);
      const last = Predicate.isNull(previousDue) ? usual : CalendarDate.addDays(previousDue, -1);
      const line = {
        description: name,
        details: messages.invoice.priceThen(format.money(recurring), messages.vocabulary.cycle[change.cycle]),
        quantity: 1,
        unitPrice: due,
        discount: Rate.zero,
        taxable,
        isChange: true,
      };
      const values = { customerId: customer.id, subject: name, validUntil: CalendarDate.min(usual, last) };
      const quoteId = yield* insert(values, [line]);
      yield* writer.insert(quoteChanges).values({ ...change, quoteId });
      return quoteId;
    }),
  ),
);

/** Changes a quote. One that was sent already changes for its reader too. */
export const edit = Effect.fn("Quotes.edit")((id: QuoteId, input: QuoteInput) =>
  withQuote(
    id,
    Effect.fnUntraced(function* (quote) {
      yield* unlessAccepted(quote);
      yield* unlessOrder(id);
      yield* requireFitting(input, quote.customerId, yield* changeOf(id));
      const writer = yield* Writer;
      const values = yield* valuesOf(input);
      yield* writer
        .update(quotes)
        .set({ ...values, version: quote.version + 1 })
        .where(eq(quotes.id, id));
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
  const { change, items, order, ...quote } = yield* asked(
    read.query.quotes.findFirst({
      where: { id },
      columns: {
        customerId: true,
        prospect: true,
        currency: true,
        subject: true,
        introduction: true,
        notes: true,
        staffNotes: true,
        depositShare: true,
        restAfter: true,
        steps: true,
      },
      with: {
        change: true,
        order: { columns: { quoteId: true } },
        items: { columns: { id: false, quoteId: false }, orderBy: { id: "asc" } },
      },
    }),
  );
  if (order !== null) return yield* Ledger.refuse("quote_of_order");
  // It costs something else by now, so it is offered anew on the page of the service.
  if (change !== null) return yield* Ledger.refuse("quote_of_change");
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

const tellReader = ({ customerId, id }: Quote, _tag: "QuoteDelivered" | "QuoteEnding") =>
  Predicate.isNull(customerId)
    ? mail({ _tag: "Prospect", quoteId: id }, { _tag, quoteId: id })
    : mailCustomer(customerId, { _tag, quoteId: id });

/** The day until which quotes end so soon that their readers are reminded of them, or nothing if they never are. */
const reminding = Effect.map(Office, ({ settings, today }) =>
  Predicate.isNull(settings.remindQuotes) ? null : CalendarDate.addDays(today, settings.remindQuotes),
);

/** Whether a quote can be accepted for so few more days that its reader is reminded of it. */
const isEnding = Effect.fnUntraced(function* ({ validUntil }: Pick<Quote, "validUntil">) {
  const { today } = yield* Office;
  const until = yield* reminding;
  return until !== null && validUntil >= today && validUntil <= until;
});

/** The quotes of which their readers are to be reminded. */
export const unreminded = Effect.gen(function* () {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const until = yield* reminding;
  if (until === null) return [];
  return yield* read
    .select({ id: quotes.id })
    .from(quotes)
    .where(
      and(
        eq(quotes.stage, "delivered"),
        between(quotes.validUntil, today, until),
        or(isNull(quotes.remindedOf), ne(quotes.remindedOf, quotes.validUntil)),
      ),
    )
    .orderBy(quotes.id);
}).pipe(Effect.withSpan("Quotes.unreminded"));

/** Reminds the reader of a quote that it ends soon, unless it was answered or changed meanwhile. */
export const remind = Effect.fn("Quotes.remind")((id: QuoteId) =>
  withQuote(
    id,
    Effect.fnUntraced(function* (quote) {
      const isDue = quote.stage === "delivered" && quote.remindedOf !== quote.validUntil && (yield* isEnding(quote));
      if (!isDue) return;
      const writer = yield* Writer;
      yield* writer.update(quotes).set({ remindedOf: quote.validUntil }).where(eq(quotes.id, id));
      yield* tellReader(quote, "QuoteEnding");
    }),
  ),
);

/** Whatever the customer has written about a quote no longer waits for the staff. */
const answered = { askedAt: null };

/** Shows a quote to whom it is for, and tells them. One that was declined can be offered again. */
export const send = Effect.fn("Quotes.send")((id: QuoteId) =>
  withQuote(
    id,
    Effect.fnUntraced(function* (quote) {
      yield* unlessAccepted(quote);
      const { now, today } = yield* Office;
      if (CalendarDate.isBefore(quote.validUntil, today)) return yield* Ledger.refuse("quote_expired");
      const writer = yield* Writer;
      // Whoever has a few days only reads that now.
      const remindedOf = (yield* isEnding(quote)) ? quote.validUntil : null;
      const sent = { sentAt: now, senderId: yield* actingAdmin, ...answered };
      yield* writer
        .update(quotes)
        .set({ stage: "delivered", remindedOf, ...sent })
        .where(eq(quotes.id, id));
      yield* tellReader(quote, "QuoteDelivered");
      return yield* audit({ _tag: "QuoteDelivered", ...nameOf(quote) }, quote.customerId);
    }),
  ),
);

/** Writes a quote of what a customer would order, and sends it to whoever decides about that. */
const offerOrder = Effect.fnUntraced(function* ({ days, language, note, recipient, ...wanted }: OrderToQuote) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { now, today } = yield* Office;
  // Otherwise wsctl would write to anybody, for somebody who has come with any address.
  if (Predicate.isNotNull(recipient)) yield* requireProvenActor;
  // Each can send words of the customer to any address, so there are fewer of them than of anything else.
  yield* Limits.allow(["quote", customer.id], { limit: 20, window: "1 day" });
  const { lines, name, order, registers } = yield* HeldOrders.hold(wanted);
  const validUntil = CalendarDate.addDays(today, days);
  const { id, number } = yield* add(
    {
      customerId: customer.id,
      subject: name,
      stage: "delivered",
      sentAt: now,
      validUntil,
      remindedOf: (yield* isEnding({ validUntil })) ? validUntil : null,
      notes: note,
    },
    lines,
  );
  yield* writer.insert(quoteOrders).values({ quoteId: id, held: yield* HeldOrders.seal(order), registers });
  yield* mail(
    Predicate.isNull(recipient)
      ? { _tag: "Owner", customerId: customer.id }
      : { _tag: "Payer", customerId: customer.id, language, to: recipient },
    { _tag: "QuoteShared", quoteId: id },
  );
  yield* auditAccount({ _tag: "QuoteMade", quoteId: id, quote: number, recipient, until: validUntil });
  return id;
});

/**
 * Quotes what a customer would order. It is ordered first and that is taken back, so that nobody accepts what cannot be
 * ordered as it is.
 */
export const quoteOrder = Effect.fn("Quotes.quoteOrder")(function* (customerId: CustomerId, wanted: OrderToQuote) {
  yield* Consequences.foreseen(
    [customerId],
    withAccount(customerId)(Effect.flatMap(HeldOrders.hold(wanted), ({ order }) => HeldOrders.place(order, {}))),
  );
  return yield* operation(withAccount(customerId)(offerOrder(wanted)));
});

/** The deposit that a quote asks for, if any. */
const depositOf = ({ depositShare: share, restAfter }: Pick<Quote, "depositShare" | "restAfter">): Deposit | null =>
  Predicate.isNull(share) || Predicate.isNull(restAfter) ? null : { share, restAfter };

/** Divides each line, so that the deposit and the rest are together what it costs. */
const divided = <One extends Pick<Tax.Line, "amount">>(lines: ReadonlyArray<One>, { share }: Deposit) => ({
  now: Array.map(lines, (line) => ({ ...line, amount: Rate.of(line.amount, share) })),
  rest: Array.map(lines, (line) => ({
    ...line,
    amount: Amount.subtract(line.amount, Rate.of(line.amount, share)),
  })),
});

/** Raises what a quote of the account becomes: one invoice, or one for the deposit and one for the rest. */
const fulfil = Effect.fnUntraced(function* (quote: Quote, { notify, purchaseOrder }: Omit<QuoteAcceptance, "version">) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { today } = yield* Office;
  const wording = yield* accountWording;
  const { format, messages } = wording;
  const items = yield* writer.query.quoteItems.findMany({ where: { quoteId: quote.id }, orderBy: { id: "asc" } });
  const contents = Array.map(items, ({ description, isChange, quantity, taxable, ...price }) => ({
    isChange,
    line: { description: counted(wording, description, quantity), amount: amountOf({ ...price, quantity }), taxable },
  }));
  // Once its invoice is paid, the service is changed.
  const [change] = yield* Effect.forEach(Array.filter(contents, Struct.get("isChange")), ({ line }) =>
    Effect.flatMap(known(changeOf(quote.id)), (offered) => Upgrades.accepted(offered, line)),
  );
  const lines = Array.map(contents, ({ isChange, line }): Invoices.Line =>
    isChange && change !== undefined ? change.line : { ...line, kind: "manual" },
  );
  const raise = (part: ReadonlyArray<Invoices.Line>, due: CalendarDate.CalendarDate) =>
    Invoices.raise({
      ...Struct.pick(change ?? { orderId: undefined, gateway: undefined }, ["orderId", "gateway"]),
      lines: part,
      due,
      notes,
      purchaseOrder,
      announce: notify,
    });
  const notes = messages.invoice.quote(quote.number, quote.subject);
  // It comes before the invoices, of which it speaks.
  if (notify) yield* mailCustomer(customer.id, { _tag: "QuoteAccepted", quoteId: quote.id });
  const deposit = depositOf(quote);
  const named = (part: ReadonlyArray<Invoices.Line>, name: (share: string, what: string) => string, share: Rate.Rate) =>
    Array.map(part, (line) => ({ ...line, description: name(format.rate(share), line.description) }));
  const raiseBoth = Effect.fnUntraced(function* (terms: Deposit) {
    const { now, rest } = divided(lines, terms);
    const due = yield* raise(named(now, messages.invoice.deposit, terms.share), today);
    const later = yield* raise(
      named(rest, messages.invoice.rest, Rate.Rate.make(Rate.whole - terms.share)),
      CalendarDate.addDays(today, terms.restAfter),
    );
    return { due, invoiceId: later.id, depositInvoiceId: due.id };
  });
  const order = yield* orderOf(quote.id);
  const place = Effect.fnUntraced(function* ({ held }: Pick<Order, "held">) {
    const { invoice } = yield* HeldOrders.place(yield* HeldOrders.open(held), {
      announce: notify,
      notes,
      purchaseOrder,
    });
    // It costs what its reader has seen, or nothing is ordered.
    const { taxes } = yield* Taxes.ofAccount(customer);
    if (invoice.total !== Tax.compute(taxes, lines).total) return yield* Ledger.refuse("price_changed");
    // What was filled in is kept with the services and the domains from now on.
    yield* writer.delete(quoteOrders).where(eq(quoteOrders.quoteId, quote.id));
    return invoice;
  });
  const raiseOne = Effect.map(order === undefined ? raise(lines, today) : place(order), (invoice) => ({
    due: invoice,
    invoiceId: invoice.id,
    depositInvoiceId: null,
  }));
  const { due, ...invoices } = yield* Predicate.isNull(deposit) ? raiseOne : raiseBoth(deposit);
  yield* writer
    .update(quotes)
    .set({ stage: "accepted", ...invoices, ...answered })
    .where(eq(quotes.id, quote.id));
  yield* audit({ _tag: "QuoteAccepted", ...nameOf(quote), ...Ledger.reference(due) }, quote.customerId);
  return due.id;
});

const setbacks = { on_hold: "QuoteHeld", lost: "QuoteDeclined", withdrawn: "QuoteWithdrawn" } as const;

/** Nobody can accept the quote any more, until it is sent again. */
const close = Effect.fnUntraced(function* (quote: Quote, { stage }: QuoteSetback) {
  const writer = yield* Writer;
  yield* writer
    .update(quotes)
    .set({ stage, ...answered })
    .where(eq(quotes.id, quote.id));
  yield* audit({ _tag: setbacks[stage], ...nameOf(quote) }, quote.customerId);
});

/** Accepts a quote for its customer, such as after a call. Staff may do that also with one that has expired. */
export const acceptFor = Effect.fn("Quotes.acceptFor")(function* (id: QuoteId, acceptance: QuoteAcceptance) {
  const customerId = yield* ownerOf(id);
  if (Predicate.isNull(customerId)) return yield* Ledger.refuse("quote_without_account");
  return yield* withAccount(customerId)(
    Effect.gen(function* () {
      const quote = yield* locked(id, customerId);
      yield* unlessAccepted(quote);
      yield* unlessChanged(quote, acceptance);
      return yield* fulfil(quote, acceptance);
    }),
  );
});

/**
 * Notes that a quote waits, was not wanted, or is not offered any more. What nobody has received is a draft, and stays
 * one.
 */
export const setBack = Effect.fn("Quotes.setBack")((id: QuoteId, setback: QuoteSetback) =>
  withQuote(id, (quote) =>
    quote.stage === "draft"
      ? Ledger.refuse("quote_not_sent")
      : Effect.andThen(unlessAccepted(quote), close(quote, setback)),
  ),
);

/** A quote that the account has received. */
export const received = Effect.fnUntraced(function* (id: QuoteId) {
  const { customer } = yield* Account;
  const quote = yield* locked(id, customer.id);
  return quote.stage === "draft" ? yield* new NotFound() : quote;
});

/** A quote that the account has not answered yet. */
const open = Effect.fnUntraced(function* (id: QuoteId) {
  const quote = yield* received(id);
  return quote.stage === "delivered" ? quote : yield* Ledger.refuse("quote_not_open");
});

/** A quote as the account has read it, which it can accept today. */
export const acceptable = Effect.fnUntraced(function* (id: QuoteId, read: QuoteRead) {
  const { today } = yield* Office;
  const quote = yield* open(id);
  yield* unlessChanged(quote, read);
  return CalendarDate.isBefore(quote.validUntil, today) ? yield* Ledger.refuse("quote_expired") : quote;
});

/**
 * Accepts a quote of the account as it was read, which makes an invoice of it. Answers the ID of the invoice. With an
 * order that comes of it, `mayOrder` has to be true of whoever accepts it.
 */
export const accept = Effect.fn("Quotes.accept")(function* <E, R>(
  id: QuoteId,
  { purchaseOrder, ...read }: OwnQuoteAcceptance,
  mayOrder: Effect.Effect<void, E, R>,
) {
  const quote = yield* acceptable(id, read);
  if (yield* isOrder(id)) yield* mayOrder;
  yield* mailStaff({ _tag: "StaffQuoteAnswered", quoteId: id, stage: "accepted" });
  return yield* fulfil(quote, { notify: true, purchaseOrder });
});

export const decline = Effect.fn("Quotes.decline")(function* (id: QuoteId) {
  yield* close(yield* open(id), { stage: "lost" });
  yield* mailStaff({ _tag: "StaffQuoteAnswered", quoteId: id, stage: "lost" });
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

const dayOf = (moment: DateTime.Utc | null, { timeZone }: Pick<Settings, "timeZone">) =>
  Predicate.isNull(moment) ? null : CalendarDate.ofInstant(DateTime.setZone(moment, timeZone));

const sumOf = (lines: ReadonlyArray<Parameters<typeof amountOf>[0]>) => Amount.sumAll(Array.map(lines, amountOf));

/** Which quotes are wanted. */
interface Wanted extends Pick<StaffQuoteFilter, "before" | "customerId" | "search"> {
  readonly stages: ReadonlyArray<QuoteStage>;
  /** Whether their last day has passed, if that matters. */
  readonly isExpired?: boolean | undefined;
  /** The year in which they were sent. */
  readonly year?: string | undefined;
}

const select = Effect.fnUntraced(function* ({ before, customerId, isExpired, search, stages, year }: Wanted) {
  const { read } = yield* Database;
  const { settings, today } = yield* Office;
  const inYear = yield* yearOf;
  const found = yield* read.query.quotes.findMany({
    where: {
      id: after(before),
      customerId: given(customerId),
      stage: { in: [...stages] },
      validUntil: given(isExpired === undefined ? undefined : isExpired ? { lt: today } : { gte: today }),
      RAW: (quote) =>
        given(
          and(
            matching(search, searchable.quote(quote)),
            year === undefined ? undefined : eq(inYear(quote.sentAt), year),
          ),
        ),
    },
    columns: {
      id: true,
      number: true,
      subject: true,
      stage: true,
      validUntil: true,
      prospect: true,
      sentAt: true,
      askedAt: true,
    },
    with: {
      customer: ofCustomer,
      money: ofMoney,
      invoice: true,
      depositInvoice: true,
      items: { columns: { quantity: true, unitPrice: true, discount: true, taxable: true } },
    },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  return yield* Effect.forEach(found, ({ askedAt, customer, money, prospect, sentAt, ...quote }) =>
    Effect.map(sideOf({ customer, money, prospect }), (side) => ({
      ...quote,
      side,
      isExpired: CalendarDate.isBefore(quote.validUntil, today),
      sentOn: dayOf(sentAt, settings),
      isAsked: Predicate.isNotNull(askedAt),
    })),
  );
});

/** The quotes that match, the newest first. */
export const staffList = Effect.fn("Quotes.staffList")(function* ({ stage, ...filter }: StaffQuoteFilter) {
  const found = yield* select({ ...filter, stages: stage === undefined ? QuoteStage.literals : [stage] });
  return pageOf(
    Array.map(found, ({ items, side, ...quote }): StaffQuoteEntry => ({
      ...Struct.omit(quote, ["depositInvoice", "invoice"]),
      sum: { amount: sumOf(items), currency: side.currency },
      recipient: recipientOf(side),
    })),
  );
});

/** Customers do not see what is not sent yet. */
export const sent = Array.filter(QuoteStage.literals, (stage) => stage !== "draft");

/** What a state is to whoever has to answer the quote, for whom it ends with its last day. */
const inState = (state: OwnQuoteState | undefined): Pick<Wanted, "isExpired" | "stages"> =>
  state === undefined
    ? { stages: sent }
    : state === "open" || state === "expired"
      ? { stages: ["delivered"], isExpired: state === "expired" }
      : { stages: [state] };

type Raised = Pick<Ledger.Invoice, "id" | "number" | "status">;

/** What a quote has become. One invoice may have taken the place of both. */
const invoicesOf = (raised: { readonly depositInvoice: Raised | null; readonly invoice: Raised | null }) =>
  pipe(
    [raised.depositInvoice, raised.invoice],
    Array.filter(Predicate.isNotNull),
    Array.dedupeWith((one, other) => one.id === other.id),
    Array.map(Struct.pick(["id", "number", "status"])),
  );

/** The quotes that the account has received, the newest first. */
export const list = Effect.fn("Quotes.list")(function* ({ state, ...filter }: OwnQuoteFilter) {
  const { customer } = yield* Account;
  const { taxes } = yield* Taxes.ofAccount(customer);
  const found = yield* select({ ...filter, ...inState(state), customerId: customer.id });
  return pageOf(
    Array.map(found, ({ items, side, ...quote }): OwnQuoteEntry => {
      const policy = Predicate.isNull(quote.invoice) ? taxes : Corrections.policyOf(quote.invoice);
      const lines = Array.map(items, (line) => ({ ...line, amount: amountOf(line) }));
      return {
        ...Struct.omit(quote, ["depositInvoice", "invoice"]),
        total: { amount: Tax.compute(policy, lines).total, currency: side.currency },
        invoices: invoicesOf(quote),
      };
    }),
  );
});

/** By what that list can be narrowed down. */
export const summary = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const found = yield* read
    .selectDistinct({ year: (yield* yearOf)(quotes.sentAt) })
    .from(quotes)
    .where(and(eq(quotes.customerId, customer.id), ne(quotes.stage, "draft"), isNotNull(quotes.sentAt)));
  return { years: Array.sort(Array.map(found, Struct.get("year")), newestYear) } satisfies OwnQuoteSummary;
}).pipe(Effect.withSpan("Quotes.summary"));

/**
 * A quote with what it costs, and how to speak to its reader. The taxes of
 * one that was accepted are those of its invoice, and else those of today.
 */
export const find = Effect.fn("Quotes.find")(function* (id: QuoteId, customerId?: CustomerId) {
  const { read } = yield* Database;
  const { settings, today } = yield* Office;
  const { createdAt, customer, items, messages, money, order, prospect, sender, ...quote } = yield* asked(
    read.query.quotes.findFirst({
      where: { id, customerId: given(customerId), ...(customerId === undefined ? {} : { stage: { in: sent } }) },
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
        depositInvoice: true,
        items: { columns: { id: false, quoteId: false }, orderBy: { id: "asc" } },
        change: { with: { service: ofService } },
        order: { columns: { held: true } },
        sender: { columns: { name: true } },
        messages: {
          with: { ...Authors.ofAuthor, files: true },
          orderBy: { id: "asc" },
        },
      },
    }),
  );
  const { invoice } = quote;
  const side = yield* sideOf({ customer, money, prospect });
  const buyer =
    side._tag === "Customer"
      ? side.customer
      : { ...side.prospect, confirmedTaxId: null, taxExempt: false, timeZone: null };
  const wording = wordingFor({ ...buyer, region: buyer.address?.country ?? null }, settings);
  const policy = Predicate.isNull(invoice)
    ? (yield* side._tag === "Customer" ? Taxes.ofAccount(side.customer) : Taxes.of(buyer)).taxes
    : Corrections.policyOf(invoice);
  const lines = Array.map(items, (line) => ({ ...line, amount: amountOf(line) }));
  const { subtotal, total } = Tax.compute(policy, lines);
  const deposit = depositOf(quote);
  const parts = Predicate.isNull(deposit) ? null : { ...deposit, ...divided(lines, deposit) };
  const own: Omit<QuoteView, "order"> = {
    id,
    number: quote.number,
    subject: quote.subject,
    stage: quote.stage,
    version: quote.version,
    validUntil: quote.validUntil,
    isExpired: CalendarDate.isBefore(quote.validUntil, today),
    sentOn: dayOf(quote.sentAt, settings),
    isAsked: Predicate.isNotNull(quote.askedAt),
    createdOn: CalendarDate.ofInstant(DateTime.setZone(createdAt, settings.timeZone)),
    contact: sender?.name ?? null,
    seller: Issuing.sellerOf(settings),
    buyer: Issuing.buyerOf(buyer),
    introduction: quote.introduction,
    notes: quote.notes,
    currency: side.currency,
    lines,
    subtotal,
    taxes: Tax.charges(policy, lines, wording.translate),
    taxInclusive: policy.inclusive,
    total,
    deposit: Predicate.isNull(parts)
      ? null
      : { ...parts, now: Tax.compute(policy, parts.now).total, rest: Tax.compute(policy, parts.rest).total },
    steps: quote.steps,
    invoices: invoicesOf(quote),
    messages: Array.map(
      messages,
      ({ createdAt: writtenAt, files, id: messageId, isStaff, message, wish, ...said }): QuoteMessageView => ({
        id: messageId,
        isStaff,
        name: Authors.nameOf({ ...said, isStaff }, buyer),
        wish,
        message,
        files: Array.map(files, Struct.pick(["id", "name", "size"])),
        createdAt: writtenAt,
      }),
    ),
  };
  const service = quote.change?.service ?? null;
  return { own, side, buyer, wording, staffNotes: quote.staffNotes, service, held: order?.held ?? null };
});

/** What it orders, for those alone who can accept it. Neither its mail nor its document says more than its lines. */
const orderIn = ({ held }: Pick<Effect.Success<ReturnType<typeof find>>, "held">) =>
  Predicate.isNull(held) ? Effect.succeed(null) : Effect.flatMap(HeldOrders.open(held), HeldOrders.tell);

/** A quote of the account as its customer sees it. */
export const view = Effect.fn("Quotes.view")(function* (id: QuoteId) {
  const { customer } = yield* Account;
  const found = yield* find(id, customer.id);
  return { ...found.own, order: yield* orderIn(found) } satisfies QuoteView;
});

/** A quote as staff see it. */
export const staffView = Effect.fn("Quotes.staffView")(function* (id: QuoteId) {
  const { held, own, service, side, staffNotes } = yield* find(id);
  return {
    ...own,
    order: yield* orderIn({ held }),
    recipient: recipientOf(side),
    staffNotes,
    service: Predicate.isNull(service) ? null : serviceName(service),
  } satisfies StaffQuoteView;
});
