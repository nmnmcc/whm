/**
 * Invoices, what corrects them, quotes and statements as files: what is written on them, in the language and with the
 * customs of their reader.
 */
import { Array, Effect, HashSet, Layer, Match, Predicate, String, Struct } from "effect";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import type { NotFound } from "#domain/Errors";
import type { CorrectionId, CustomerId, InvoiceId, QuoteId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import type { Party } from "#domain/Party";
import type { SpanFilter } from "#domain/Spans";
import { Change } from "#domain/Statements";
import * as Tax from "#domain/Tax";
import type { InvoiceStatus, QuoteStage } from "#domain/Vocabulary";
import { wayOf } from "#localization/Cells";
import { depositOf, settlementOf, sumsOf } from "#localization/Sums";
import { taxIdOf } from "#localization/TaxId";

import * as Books from "../Books.ts";
import * as Corrections from "../Corrections.ts";
import { Database, type Failure } from "../database/Database.ts";
import { given } from "../database/Search.ts";
import * as Invoices from "../Invoices.ts";
import * as Issuing from "../Issuing.ts";
import { type Enclosure, Enclosures } from "../mail/Enclosures.ts";
import { Account, accountWording, asked, inquiry, Office, ofAccount } from "../Operation.ts";
import * as Quotes from "../Quotes.ts";
import { movementFrom } from "../Transactions.ts";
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
  const { allocations, corrections, customer, items, replaces, ...invoice } = yield* asked(
    read.query.invoices.findFirst({
      where: {
        id,
        customerId: given(customerId),
        ...(customerId === undefined ? {} : { number: { isNotNull: true } }),
      },
      with: {
        customer: { columns: {}, with: { money: { columns: { code: true, decimals: true } } } },
        items: {
          columns: { description: true, amount: true, taxable: true },
          where: { correctionId: { isNull: true } },
          orderBy: { id: "asc" },
        },
        corrections: { columns: { kind: true, number: true, total: true }, orderBy: { id: "asc" } },
        replaces: { columns: { number: true }, orderBy: { id: "asc" } },
        allocations: {
          with: { transaction: true },
          orderBy: { transactionId: "asc" },
        },
      },
    }),
  );
  const { buyer, credit, dueAsIssued, dueOn, isFinal, language, notes, paid, paidOn, proforma, seller, status, total } =
    invoice;
  const currency = customer.money;
  const payments = Array.map(allocations, ({ amount, transaction }) => movementFrom(transaction, amount));
  const wording = wordingFor({ language, region: buyer.country, timeZone: null }, settings);
  const { format, messages } = wording;
  const { document } = messages;
  const money = (amount: Amount.Amount) => format.money({ amount, currency });
  const policy = Corrections.policyOf(invoice);
  return yield* publish({
    ...letterhead({ buyer, seller, language, wording }),
    day: invoice.issuedOn,
    title: isFinal || Predicate.isNull(proforma) ? document.invoice : document.proforma,
    number: invoice.number ?? "",
    status: { text: messages.vocabulary.invoiceStatus[status], tone: tones[status] },
    addressee: document.billTo,
    facts: [
      { label: document.invoicedOn, value: format.day(invoice.issuedOn) },
      { label: document.dueOn, value: format.day(dueAsIssued ?? dueOn) },
      ...(dueAsIssued === null || dueAsIssued >= dueOn || status !== "unpaid"
        ? []
        : [{ label: document.extendedTo, value: format.day(dueOn) }]),
      ...(isFinal && Predicate.isNotNull(proforma) ? [{ label: document.proforma, value: proforma }] : []),
      ...(Array.isReadonlyArrayEmpty(replaces)
        ? []
        : [{ label: document.replaces, value: format.list(Array.map(replaces, ({ number }) => number ?? "")) }]),
      // Something may have been added since it was paid.
      ...(Predicate.isNull(paidOn) || status === "unpaid"
        ? []
        : [{ label: document.paidOn, value: format.day(paidOn) }]),
    ],
    subject: "",
    introduction: "",
    items: {
      columns: [
        { title: document.description, kind: "text" },
        { title: document.amount, kind: "number" },
      ],
      rows: Array.map(Invoices.shown(invoice, items, wording), ({ amount, description }) => [
        description,
        money(amount),
      ]),
    },
    sums: [
      ...sumsOf(
        {
          ...Struct.pick(invoice, ["subtotal", "total"]),
          currency,
          taxes: Tax.charges(policy, items, wording.translate),
          taxInclusive: policy.inclusive,
        },
        wording,
      ),
      ...settlementOf({ corrections, credit, currency, paid, payments, status, total }, wording),
    ],
    payments: Array.isReadonlyArrayEmpty(payments)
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
            rows: Array.map(payments, (moved) => [
              format.day(moved.paidOn),
              wayOf(moved, { ...messages, ...messages.modules }),
              moved.reference,
              money(moved.amount),
            ]),
          },
        },
    notes: notesOf(notes, wording),
  });
});

/** The document of a credit note or debit note, in the language of the invoice that it corrects. */
export const correctionPdf = Effect.fn("Documents.correctionPdf")(function* (
  id: CorrectionId,
  customerId?: CustomerId,
) {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const { added, credited, invoice, ...correction } = yield* asked(
    read.query.corrections.findFirst({
      where: { id, invoice: { customerId: given(customerId) } },
      with: {
        added: { orderBy: { id: "asc" } },
        credited: { with: { item: true }, orderBy: { itemId: "asc" } },
        invoice: { with: { customer: { columns: {}, with: { money: { columns: { code: true, decimals: true } } } } } },
      },
    }),
  );
  const { buyer, language, seller } = invoice;
  const currency = invoice.customer.money;
  const wording = wordingFor({ language, region: buyer.country, timeZone: null }, settings);
  const { format, messages } = wording;
  const { document } = messages;
  const policy = Corrections.policyOf(invoice);
  const lines = [
    ...Array.map(added, Struct.pick(["amount", "description", "taxable"])),
    ...Array.map(credited, ({ amount, item }) => ({ amount, ...Struct.pick(item, ["description", "taxable"]) })),
  ];
  return yield* publish({
    ...letterhead({ buyer, seller, language, wording }),
    day: correction.issuedOn,
    title: messages.vocabulary.documentKind[correction.kind],
    number: correction.number,
    status: null,
    addressee: document.billTo,
    facts: [
      { label: document.issuedOn, value: format.day(correction.issuedOn) },
      { label: document.corrects, value: invoice.number ?? "" },
      { label: document.invoicedOn, value: format.day(invoice.issuedOn) },
    ],
    subject: correction.reason,
    introduction: "",
    items: {
      columns: [
        { title: document.description, kind: "text" },
        { title: document.amount, kind: "number" },
      ],
      rows: Array.map(Invoices.shown(invoice, lines, wording), ({ amount, description }) => [
        description,
        format.money({ amount, currency }),
      ]),
    },
    sums: sumsOf(
      {
        ...Struct.pick(correction, ["subtotal", "total"]),
        currency,
        taxes: Tax.charges(policy, lines, wording.translate, correction),
        taxInclusive: policy.inclusive,
      },
      wording,
    ),
    payments: null,
    notes: null,
  });
});

/** A quote that waits for an answer says how long, which is enough. */
const stages: Readonly<Record<QuoteStage, "calm" | "good" | null>> = {
  accepted: "good",
  delivered: null,
  draft: "calm",
  lost: "calm",
  on_hold: "calm",
  withdrawn: "calm",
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
      buyer: Issuing.buyerOf(buyer),
      seller: Issuing.sellerOf(settings),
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
    introduction: own.introduction,
    items: {
      columns: [
        { title: document.description, kind: "text" },
        { title: document.quantity, kind: "number" },
        { title: document.unitPrice, kind: "number" },
        { title: document.discount, kind: "number" },
        { title: document.amount, kind: "number" },
      ],
      rows: Array.map(own.lines, ({ amount, description, details, discount, quantity, unitPrice }) => [
        details === "" ? description : `${description}\n${details}`,
        format.number(quantity),
        money(unitPrice),
        discount === 0 ? "" : format.rate(discount),
        money(amount),
      ]),
    },
    sums: [...sumsOf(own, wording), ...depositOf(own, wording)],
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
      buyer: Issuing.buyerOf(customer),
      seller: Issuing.sellerOf(settings),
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
    introduction: "",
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

/** The document of what corrects an invoice of the account. */
export const ownCorrectionPdf = (id: CorrectionId) =>
  Effect.flatMap(Account, ({ customer }) => correctionPdf(id, customer.id));

/** The document of a quote that the account has received. */
export const ownQuotePdf = (id: QuoteId) => Effect.flatMap(Account, ({ customer }) => quotePdf(id, customer.id));

/** Sends a document with the messages about it. */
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
    const noteOf = ({ correctionId }: { readonly correctionId: CorrectionId | null }) =>
      Predicate.isNull(correctionId) ? Effect.succeed([]) : one(correctionPdf(correctionId));
    return (message) =>
      Match.value(message).pipe(
        Match.tags({
          InvoiceCreated: ({ invoiceId }) => one(invoicePdf(invoiceId)),
          InvoiceReminder: ({ invoiceId }) => one(invoicePdf(invoiceId)),
          InvoiceOverdue: ({ invoiceId }) => one(invoicePdf(invoiceId)),
          InvoicePaid: ({ invoiceId }) => one(invoicePdf(invoiceId)),
          PaymentRefunded: noteOf,
          PaymentCredited: noteOf,
          CreditNoteIssued: noteOf,
          DebitNoteIssued: noteOf,
          QuoteDelivered: ({ quoteId }) => one(quotePdf(quoteId)),
          Statement: ({ customerId, span }) => one(ofAccount(customerId)(statementPdf(span))),
        }),
        Match.orElse(() => Effect.succeed([])),
      );
  }),
);
