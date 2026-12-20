/** Invoices, quotes and statements as files: what is written on them, in the language and with the customs of their reader. */
import { Array, DateTime, Effect, HashSet, Layer, Match, Predicate, String } from "effect";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import type { NotFound } from "#domain/Errors";
import type { CustomerId, InvoiceId, QuoteId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import type { Party } from "#domain/Party";
import type { SpanFilter } from "#domain/Spans";
import { Change } from "#domain/Statements";
import * as Tax from "#domain/Tax";
import type { InvoiceStatus, QuoteStage } from "#domain/Vocabulary";
import { moduleName } from "#localization/Cells";
import { settlementOf, sumsOf } from "#localization/Sums";
import { taxIdOf } from "#localization/TaxId";

import * as Books from "../Books.ts";
import { Database, type Failure } from "../database/Database.ts";
import { given } from "../database/Search.ts";
import * as Invoices from "../Invoices.ts";
import { type Enclosure, Enclosures } from "../mail/Enclosures.ts";
import { Account, accountWording, asked, inquiry, Office, ofAccount } from "../Operation.ts";
import * as Quotes from "../Quotes.ts";
import { type Wording, wordingFor } from "../Wording.ts";
import { type Han, hanOf } from "./Fonts.ts";
import { Printer } from "./Printer.ts";
import type { Sheet } from "./Sheet.ts";

/** Where paper has the format “Letter”, by the data of Unicode. Everywhere else it is A4. */
const lettered = HashSet.fromIterable(String.split("BZ CA CL CO CR GT MX NI PA PH PR SV US VE", " "));

/** The shapes of characters in a document. Where its language does not decide, the place of the reader does. */
const shapesOf = (language: Language, country: Party["country"]): Han => {
  const local = hanOf(country);
  if (language === "ja") return "jp";
  if (language === "zh-Hans") return "sc";
  if (language === "zh-Hant") return local === "hk" ? "hk" : "tc";
  return local ?? "sc";
};

/** Everything of a document that depends only on who writes to whom. */
const letterhead = ({
  buyer,
  language,
  seller,
  wording: { format, messages },
}: {
  readonly buyer: Party;
  readonly seller: Party;
  readonly language: Language;
  readonly wording: Wording;
}) => {
  const han = shapesOf(language, buyer.country);
  // The country is told to those who are in another one.
  const isAbroad = buyer.country !== seller.country;
  const written = (party: Party, names: ReadonlyArray<string>) => ({
    han: hanOf(party.country) ?? han,
    name: names[0] ?? "",
    lines: [
      ...Array.drop(names, 1),
      ...party.address,
      ...(Predicate.isNotNull(party.country) && isAbroad ? [format.country(party.country)] : []),
      ...(party.taxId === "" ? [] : [taxIdOf(party, messages)]),
    ],
  });
  const { addressed } = messages.document;
  const { company, name } = buyer;
  return {
    language,
    han,
    paper: HashSet.has(lettered, buyer.country ?? seller.country ?? "") ? "LETTER" : "A4",
    seller: written(seller, [seller.name]),
    buyer: written(buyer, [
      ...(company === "" ? [] : [addressed(company, "company")]),
      ...(name === "" ? [] : [addressed(name, "person")]),
    ]),
  } satisfies Partial<Sheet>;
};

const notesOf = (text: string, { messages: { document } }: Wording): Sheet["notes"] =>
  text === "" ? null : { title: document.notes, text };

/** Prints a document under a name that can be the name of a file. */
const publish = Effect.fnUntraced(function* (sheet: Sheet) {
  const printer = yield* Printer;
  const name = String.replace(/[^\p{L}\p{M}\p{N}._]+/gu, "-")(`${sheet.title}-${sheet.number}`);
  return {
    name: `${name}.pdf`,
    type: "application/pdf",
    content: yield* printer.print(sheet),
  } satisfies Enclosure;
});

const tones: Readonly<Record<InvoiceStatus, "calm" | "good" | "urgent">> = {
  cancelled: "calm",
  draft: "calm",
  paid: "good",
  refunded: "calm",
  unpaid: "urgent",
};

/** The document of an invoice, in the language that it is written in. Customers do not see what has no number yet. */
export const invoicePdf = Effect.fn("Documents.invoicePdf")(function* (id: InvoiceId, customerId?: CustomerId) {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const { customer, items, transactions, ...invoice } = yield* asked(
    read.query.invoices.findFirst({
      where: {
        id,
        customerId: given(customerId),
        ...(customerId === undefined ? {} : { number: { isNotNull: true } }),
      },
      with: {
        customer: { columns: {}, with: { money: { columns: { code: true, decimals: true } } } },
        items: { columns: { description: true, amount: true, taxable: true }, orderBy: { id: "asc" } },
        transactions: {
          columns: { gateway: true, reference: true, amount: true, createdAt: true },
          orderBy: { id: "asc" },
        },
      },
    }),
  );
  const { buyer, credit, language, notes, paid, paidAt, seller, status, total } = invoice;
  const currency = customer.money;
  const wording = wordingFor({ language, region: buyer.country, timeZone: null }, settings);
  const { format, messages } = wording;
  const { document } = messages;
  const money = (amount: Amount.Amount) => format.money({ amount, currency });
  const dayOf = (instant: DateTime.Utc) =>
    format.day(CalendarDate.ofInstant(DateTime.setZone(instant, settings.timeZone)));
  const policy = Invoices.policyOf(invoice);
  return yield* publish({
    ...letterhead({ buyer, seller, language, wording }),
    day: invoice.issuedOn,
    title: document.invoice,
    number: invoice.number ?? "",
    status: { text: messages.vocabulary.invoiceStatus[status], tone: tones[status] },
    addressee: document.billTo,
    facts: [
      { label: document.invoicedOn, value: format.day(invoice.issuedOn) },
      { label: document.dueOn, value: format.day(invoice.dueOn) },
      ...(Predicate.isNull(paidAt) ? [] : [{ label: document.paidOn, value: dayOf(paidAt) }]),
    ],
    subject: "",
    items: {
      columns: [
        { title: document.description, kind: "text" },
        { title: document.amount, kind: "number" },
      ],
      rows: Array.map(items, ({ amount, description }) => [description, money(amount)]),
    },
    sums: [
      ...sumsOf(
        {
          ...Tax.compute(policy, items),
          currency,
          taxes: Tax.charges(policy, items, wording.translate),
          taxInclusive: policy.inclusive,
        },
        wording,
      ),
      ...settlementOf({ credit, currency, paid, payments: transactions, status, total }, wording),
    ],
    payments: Array.isReadonlyArrayEmpty(transactions)
      ? null
      : {
          title: document.payments,
          table: {
            columns: [
              { title: document.day, kind: "word" },
              { title: document.method, kind: "word" },
              { title: document.reference, kind: "text" },
              { title: document.amount, kind: "number" },
            ],
            rows: Array.map(transactions, ({ amount, createdAt, gateway, reference }) => [
              dayOf(createdAt),
              moduleName(gateway, messages.modules),
              reference,
              money(amount),
            ]),
          },
        },
    notes: notesOf(notes, wording),
  });
});

/** A quote that waits for an answer says how long, which is enough. */
const stages: Readonly<Record<QuoteStage, "calm" | "good" | null>> = {
  accepted: "good",
  delivered: null,
  draft: "calm",
  lost: "calm",
};

/** The document of a quote, in the language of its reader. Customers do not see what was not sent yet. */
export const quotePdf = Effect.fn("Documents.quotePdf")(function* (id: QuoteId, customerId?: CustomerId) {
  const { settings } = yield* Office;
  const { buyer, own, wording } = yield* Quotes.find(id, customerId);
  const { format, messages } = wording;
  const { document } = messages;
  const money = (amount: Amount.Amount) => format.money({ amount, currency: own.currency });
  const tone = stages[own.stage];
  return yield* publish({
    ...letterhead({
      buyer: Invoices.buyerOf(buyer),
      seller: Invoices.sellerOf(settings),
      language: buyer.language,
      wording,
    }),
    day: own.createdOn,
    title: document.quote,
    number: own.number,
    status: Predicate.isNull(tone) ? null : { text: messages.vocabulary.quoteStage[own.stage], tone },
    addressee: document.quoteFor,
    facts: [
      { label: document.quotedOn, value: format.day(own.createdOn) },
      { label: document.validUntil, value: format.day(own.validUntil) },
    ],
    subject: own.subject,
    items: {
      columns: [
        { title: document.description, kind: "text" },
        { title: document.quantity, kind: "number" },
        { title: document.unitPrice, kind: "number" },
        { title: document.discount, kind: "number" },
        { title: document.amount, kind: "number" },
      ],
      rows: Array.map(own.lines, ({ amount, description, discount, quantity, unitPrice }) => [
        description,
        format.number(quantity),
        money(unitPrice),
        discount === 0 ? "" : format.rate(discount),
        money(amount),
      ]),
    },
    sums: sumsOf(own, wording),
    payments: null,
    notes: notesOf(own.notes, wording),
  });
});

/** The statement of the account for some days, in the language of the customer. */
export const statementPdf = Effect.fn("Documents.statementPdf")(function* (filter: SpanFilter) {
  const { settings, today } = yield* Office;
  const { customer } = yield* Account;
  const { closing, lines, opening, span } = yield* Books.statement(filter);
  const wording = yield* accountWording;
  const { format, messages } = wording;
  const { statement: own } = messages;
  const said = own.change(format);
  const period = format.span(span);
  const written = (amount: Amount.Amount) => (amount === 0 ? "" : format.money({ ...closing, amount }));
  return yield* publish({
    ...letterhead({
      buyer: Invoices.buyerOf(customer),
      seller: Invoices.sellerOf(settings),
      language: customer.language,
      wording,
    }),
    day: CalendarDate.min(span.until, today),
    title: own.title,
    number: period,
    status: null,
    addressee: own.addressee,
    facts: [{ label: own.period, value: period }],
    subject: "",
    items: {
      columns: [
        { title: messages.document.day, kind: "word" },
        { title: messages.document.description, kind: "text" },
        { title: own.debit, kind: "number" },
        { title: own.credit, kind: "number" },
        { title: own.balance, kind: "number" },
      ],
      rows: Array.map(lines, ({ amount, balance, change, day }) => [
        format.day(day),
        Change.match(change, said),
        written(Amount.max(amount.amount, Amount.zero)),
        written(Amount.max(Amount.negate(amount.amount), Amount.zero)),
        format.money(balance),
      ]),
    },
    sums: [
      { label: own.opening, value: format.money(opening), isTotal: false },
      { label: own.closing, value: format.money(closing), isTotal: true },
    ],
    payments: null,
    notes: closing.amount < 0 ? { title: messages.document.notes, text: own.inFavour } : null,
  });
});

/** The document of an invoice of the account. */
export const ownInvoicePdf = (id: InvoiceId) => Effect.flatMap(Account, ({ customer }) => invoicePdf(id, customer.id));

/** The document of a quote that the account has received. */
export const ownQuotePdf = (id: QuoteId) => Effect.flatMap(Account, ({ customer }) => quotePdf(id, customer.id));

/** Sends the document of an invoice, a quote or a statement with the messages about it. */
export const enclosures = Layer.effect(
  Enclosures,
  Effect.gen(function* () {
    const services = yield* Effect.context<Database | Printer>();
    const one = (pdf: Effect.Effect<Enclosure, NotFound | Failure, Database | Office | Printer>) =>
      inquiry(pdf).pipe(
        Effect.map(Array.of),
        Effect.catchTag("NotFound", () => Effect.succeed([])),
        Effect.orDie,
        Effect.provide(services),
      );
    return (message) =>
      Match.value(message).pipe(
        Match.tags({
          InvoiceCreated: ({ invoiceId }) => one(invoicePdf(invoiceId)),
          InvoiceReminder: ({ invoiceId }) => one(invoicePdf(invoiceId)),
          InvoiceOverdue: ({ invoiceId }) => one(invoicePdf(invoiceId)),
          InvoicePaid: ({ invoiceId }) => one(invoicePdf(invoiceId)),
          QuoteDelivered: ({ quoteId }) => one(quotePdf(quoteId)),
          Statement: ({ customerId, span }) => one(ofAccount(customerId)(statementPdf(span))),
        }),
        Match.orElse(() => Effect.succeed([])),
      );
  }),
);
