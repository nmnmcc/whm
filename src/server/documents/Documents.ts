/**
 * Invoices, what corrects them, quotes, statements and tickets as files: what is written on them, in the language and with
 * the customs of their reader.
 */
import {
  Array,
  DateTime,
  Effect,
  HashSet,
  Layer,
  Match,
  Option,
  Order,
  Predicate,
  type Redacted,
  Stream,
  String,
  Struct,
} from "effect";
import { Base64 } from "effect/encoding";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import type { Printed } from "#domain/CustomFields";
import type { Period } from "#domain/Cycle";
import { type InvoicesInFile, mostInFile, type OwnInvoicesInFile } from "#domain/Documents";
import { type Description, isIban, type Syntax } from "#domain/Electronic";
import { NotFound } from "#domain/Errors";
import type {
  CorrectionId,
  CustomerId,
  InvoiceId,
  JointPaymentId,
  QuoteId,
  TicketId,
  TransactionId,
} from "#domain/Ids";
import type { Language } from "#domain/Language";
import { type LookFile, paperLogoOf } from "#domain/Look";
import { plainOf } from "#domain/Markdown";
import type { Party } from "#domain/Party";
import type { ShownDocument } from "#domain/Preview";
import { companyAccount, companyCountry, type Settings } from "#domain/Settings";
import type { SpanFilter } from "#domain/Spans";
import { Change } from "#domain/Statements";
import * as Tax from "#domain/Tax";
import type { DocumentKind } from "#domain/Vocabulary";
import { paymentName, wayOf } from "#localization/Cells";
import type { Messages } from "#localization/Messages";
import { shownText } from "#localization/Shown";
import { statusName } from "#localization/Statuses";
import { depositOf, linesOf, settlementOf, shown, sumsOf } from "#localization/Sums";
import { taxIdLine, taxIdOf } from "#localization/TaxId";

import * as Books from "../Books.ts";
import * as Corrections from "../Corrections.ts";
import { standard } from "../Currencies.ts";
import { Database, type Failure } from "../database/Database.ts";
import { given } from "../database/Search.ts";
import * as Electronic from "../Electronic.ts";
import * as Issuing from "../Issuing.ts";
import { type Invoice, refuse } from "../Ledger.ts";
import * as Look from "../Look.ts";
import { type Enclosure, Enclosures } from "../mail/Enclosures.ts";
import { facts } from "../mail/Samples.ts";
import { fill } from "../mail/Template.ts";
import * as Modules from "../Modules.ts";
import { Account, accountWording, asked, inquiry, Office, officeWording, ofAccount } from "../Operation.ts";
import * as PaymentLinks from "../PaymentLinks.ts";
import type { Registry } from "../plugins/Registry.ts";
import * as Quotes from "../Quotes.ts";
import type { Vault } from "../security/Vault.ts";
import * as Site from "../Site.ts";
import type { Storage } from "../stores/Storage.ts";
import * as Support from "../Support.ts";
import { movementFrom } from "../Transactions.ts";
import { type Wording, wordingFor } from "../Wording.ts";
import { cii } from "./Cii.ts";
import { Printer } from "./Printer.ts";
import type { Fact, Sheet } from "./Sheet.ts";

/** Where paper has the format “Letter”, by the data of Unicode. Everywhere else it is A4. */
const lettered = HashSet.fromIterable(String.split("BZ CA CL CO CR GT MX NI PA PH PR SV US VE", " "));

const papers = { A4: "A4", Letter: "LETTER" } as const;

/** Lines under each other, without those that say nothing. */
const under = (...lines: ReadonlyArray<string>) => Array.join(Array.filter(lines, String.isNonEmpty), "\n");

/** An IBAN as it is written on paper. */
const inFours = (iban: string): string =>
  Array.join(Array.map(Array.chunksOf(Array.fromIterable(iban), 4), Array.join("")), " ");

/** Everything of a document that depends only on who writes to whom, and on whether money is to come. */
const letterhead = Effect.fnUntraced(function* ({
  awaited = null,
  buyer,
  language,
  seller,
  settings,
  wording: { format, messages, translate },
}: {
  readonly settings: Settings;
  readonly buyer: Party;
  readonly seller: Party;
  readonly language: Language;
  readonly wording: Wording;
  /** What a transfer is to name, if something is still to be paid. Otherwise nobody needs to know where the money goes. */
  readonly awaited?: { readonly reference: string } | null;
}) {
  const { url } = yield* Site.Site;
  const { companyEmail, companyRegistration, documentFooter, documentHeader, documentPaper } = settings;
  // The country is told to those who are in another one.
  const isAbroad = buyer.country !== seller.country;
  const written = (party: Party, names: ReadonlyArray<string>) => ({
    name: names[0] ?? "",
    lines: [
      ...Array.drop(names, 1),
      ...party.address,
      ...(Predicate.isNotNull(party.country) && isAbroad ? [format.country(party.country)] : []),
    ],
  });
  const { document } = messages;
  const { addressed } = document;
  const { company, name } = buyer;
  const sender = written(seller, [seller.name]);
  const account = settings.documentsNameAccount && awaited !== null ? companyAccount(settings) : null;
  return {
    language,
    paper:
      documentPaper !== "reader"
        ? papers[documentPaper]
        : HashSet.has(lettered, buyer.country ?? seller.country ?? "")
          ? "LETTER"
          : "A4",
    header:
      translate(documentHeader) || Array.join([url.host, ...(companyEmail === null ? [] : [companyEmail])], "   "),
    seller: sender,
    buyer: written(buyer, [
      ...(company === "" ? [] : [addressed(company, "company")]),
      ...(name === "" ? [] : [addressed(name, "person")]),
    ]),
    foot: Array.filter(
      [
        under(sender.name, ...sender.lines),
        under(
          seller.taxId === "" ? "" : taxIdLine(seller, messages),
          companyRegistration === "" ? "" : document.field(document.register, companyRegistration),
          companyEmail ?? "",
          translate(documentFooter),
        ),
        account === null
          ? ""
          : under(
              document.payTo,
              account.name,
              isIban(account.id) ? inFours(account.id) : account.id,
              account.bic === "" ? "" : document.field("BIC", account.bic),
              awaited === null || awaited.reference === "" ? "" : document.field(document.reference, awaited.reference),
            ),
      ],
      String.isNonEmpty,
    ),
  } satisfies Partial<Sheet>;
});

/** What is told of whoever buys beside their address: the tax number, and the custom fields that documents print. */
const buyerFacts = (buyer: Party, wording: Wording, fields: ReadonlyArray<Printed> = []): ReadonlyArray<Fact> => [
  ...(buyer.taxId === "" ? [] : [taxIdOf(buyer, wording.messages)]),
  ...Array.map(fields, ({ name, value }) => ({ label: wording.translate(name), value: shownText(wording, value) })),
];

/** The title of a document with its number, which a draft does not have yet. */
const headed = ({ document }: Messages, title: string, number: string): string =>
  number === "" ? title : document.numbered(title, number);

const titled = (title: string, text: string): Sheet["notes"] => (text === "" ? null : { title, text });

const pointsOf = (millimetres: number): number => (millimetres / 25.4) * 72;
/** In millimetres. A higher logo is made narrower, so that the address below it stays in the window of the envelope. */
const highestLogo = 25;

/** The room that the logo of the operator takes. */
export const roomFor = ({ height, width: wide }: LookFile, { documentLogoWidth }: Settings) => {
  const width = Math.min(documentLogoWidth, (highestLogo * wide) / height);
  return { width: pointsOf(width), height: pointsOf((width * height) / wide) };
};

/** The logo of the operator. */
const stationery = Effect.gen(function* () {
  const { settings } = yield* Office;
  const file = paperLogoOf(settings);
  if (file === null) return { logo: null };
  const { content, type } = yield* Effect.orDie(Look.content(file.id));
  const picture = `data:image/${type};base64,${Base64.encode(yield* Stream.mkUint8Array(content))}`;
  return { logo: { picture, ...roomFor(file, settings) } };
});

/** A name as a file can have it. */
const fileName = String.replace(/[^\p{L}\p{M}\p{N}._]+/gu, "-");

/** The name of a file of print. */
export const printName = (name: string): string => `${fileName(name)}.pdf`;

/** Prints sheets into one file, which carries the e-invoice of a document that is a Factur-X. */
const printed = Effect.fnUntraced(function* (
  name: string,
  sheets: Array.NonEmptyReadonlyArray<Sheet>,
  electronic: Description | null,
) {
  const printer = yield* Printer;
  return {
    name: printName(name),
    type: "application/pdf",
    content: yield* printer.print({
      stationery: yield* stationery,
      sheets,
      facturX: electronic?.format === "facturx" ? cii(electronic) : null,
    }),
  } satisfies Enclosure;
});

/** The name that the operator wants for the file of a document. */
export const nameOf = (
  { companyName, documentFileName }: Settings,
  { day, number, title }: Pick<Sheet, "day" | "number" | "title">,
) => fill(documentFileName, { title, number, date: day, company: companyName });

/** Prints a document alone, with its e-invoice if it has one. */
const publish = Effect.fnUntraced(function* (electronic: Description | null, sheet: Sheet) {
  const { settings } = yield* Office;
  return yield* printed(nameOf(settings, sheet), [sheet], electronic);
});

/** A document as it is printed, and its e-invoice if it has one. */
interface Issued {
  readonly sheet: Sheet;
  readonly electronic: Description | null;
}

/**
 * What goes with a mail about a document: its file of print, which is a Factur-X for those who receive that, and the
 * XRechnung beside it for those who receive that. Peppol delivers the e-invoice by itself.
 */
const filesOf = Effect.fnUntraced(function* ({ electronic, sheet }: Issued) {
  const { settings } = yield* Office;
  const pdf = yield* publish(electronic, sheet);
  return electronic?.format === "xrechnung"
    ? [pdf, Electronic.fileOf(electronic, "ubl", fileName(nameOf(settings, sheet)))]
    : [pdf];
});

/** The e-invoice of a document in a syntax, named as its file of print is. */
const electronicFile = Effect.fnUntraced(function* (
  electronic: Description | null,
  syntax: Syntax,
  { buyer, language }: Pick<Invoice, "buyer" | "language">,
  kind: DocumentKind,
) {
  if (electronic === null) return yield* new NotFound();
  const { settings } = yield* Office;
  const { messages } = wordingFor({ language, region: buyer.country, timeZone: null }, settings);
  const title = messages.vocabulary.documentKind[kind];
  return Electronic.fileOf(
    electronic,
    syntax,
    fileName(nameOf(settings, { title, number: electronic.number, day: electronic.issuedOn })),
  );
});

/** The time during which something was supplied: from the first day of all lines to the last. */
const suppliedDuring = (
  items: ReadonlyArray<Pick<Invoice["items"][number], "periodEnd" | "periodStart">>,
): Option.Option<Period> => {
  const [starts, ends] = [
    Array.filter(Array.map(items, Struct.get("periodStart")), Predicate.isNotNull),
    Array.filter(Array.map(items, Struct.get("periodEnd")), Predicate.isNotNull),
  ];
  return Array.isReadonlyArrayNonEmpty(starts) && Array.isReadonlyArrayNonEmpty(ends)
    ? Option.some({ start: Array.min(starts, Order.String), end: Array.max(ends, Order.String) })
    : Option.none();
};

/** An invoice in the language that it is written in. Customers do not see what has no number yet. */
export const invoiceSheet = Effect.fn("Documents.invoiceSheet")(function* (id: InvoiceId, customerId?: CustomerId) {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const { allocations, corrections, customer, electronic, items, replaces, ...invoice } = yield* asked(
    read.query.invoices.findFirst({
      where: {
        id,
        customerId: given(customerId),
        ...(customerId === undefined ? {} : { number: { isNotNull: true } }),
      },
      with: {
        customer: { columns: {}, with: { money: { columns: { code: true, decimals: true } } } },
        items: {
          columns: {
            description: true,
            fields: true,
            amount: true,
            taxable: true,
            periodStart: true,
            periodEnd: true,
          },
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
  const {
    buyer,
    credit,
    dueAsIssued,
    dueOn,
    fields,
    isFinal,
    language,
    notes,
    paid,
    paidOn,
    proforma,
    purchaseOrder,
    seller,
    status,
    total,
  } = invoice;
  const currency = customer.money;
  const payments = Array.map(allocations, ({ amount, transaction }) => movementFrom(transaction, amount));
  const wording = wordingFor({ language, region: buyer.country, timeZone: null }, settings);
  const { format, messages } = wording;
  const naming = { modules: yield* Modules.namedOpenly, translate: wording.translate };
  const { document } = messages;
  const money = (amount: Amount.Amount) => format.money({ amount, currency });
  const policy = Corrections.policyOf(invoice);
  const title = isFinal || Predicate.isNull(proforma) ? document.invoice : document.proforma;
  const number = invoice.number ?? "";
  const sums = [
    ...sumsOf(
      {
        ...Struct.pick(invoice, ["subtotal", "total"]),
        currency,
        taxes: Tax.charges(policy, items, wording.translate, invoice),
        taxInclusive: policy.inclusive,
      },
      wording,
    ),
    // Once nothing is left to pay, the total is what counts.
    ...Array.filter(
      settlementOf({ corrections, credit, currency, paid, payments, status, total }, wording),
      ({ isTotal }) => !isTotal || status === "unpaid",
    ),
  ];
  const left = Array.findLast(sums, ({ isTotal }) => isTotal);
  const sheet = {
    ...(yield* letterhead({
      buyer,
      seller,
      language,
      settings,
      wording,
      awaited: status === "unpaid" ? { reference: number } : null,
    })),
    day: invoice.issuedOn,
    title,
    number,
    heading: headed(messages, title, number),
    mark:
      status === "unpaid" && Option.isSome(left)
        ? document.field(document.balance, left.value.value)
        : status === "paid" && Predicate.isNotNull(paidOn)
          ? document.field(document.paidOn, format.day(paidOn))
          : messages.vocabulary.invoiceStatus[status],
    facts: [
      { label: document.invoicedOn, value: format.day(invoice.issuedOn) },
      { label: document.dueOn, value: format.day(dueAsIssued ?? dueOn) },
      ...(dueAsIssued === null || dueAsIssued >= dueOn || status !== "unpaid"
        ? []
        : [{ label: document.extendedTo, value: format.day(dueOn) }]),
      ...(isFinal && Predicate.isNotNull(proforma) ? [{ label: document.proforma, value: proforma }] : []),
      ...(Array.isReadonlyArrayEmpty(replaces)
        ? []
        : [
            { label: document.replaces, value: format.list(Array.map(replaces, ({ number: former }) => former ?? "")) },
          ]),
      ...Array.map(Option.toArray(suppliedDuring(items)), (period) => ({
        label: document.supplied,
        value: format.period(period),
      })),
      ...(purchaseOrder === "" ? [] : [{ label: document.purchaseOrder, value: purchaseOrder }]),
      ...buyerFacts(buyer, wording, fields),
      { label: document.currency, value: currency.code },
    ],
    subject: "",
    introduction: isFinal && Predicate.isNotNull(invoice.past) ? document.past : "",
    items: {
      columns: [
        { title: document.description, kind: "name" },
        { title: document.amount, kind: "number" },
      ],
      rows: Array.map(shown(invoice, items, wording), (line) => [linesOf(line, wording), money(line.amount)]),
      total: null,
    },
    sums,
    schedule: null,
    further: Array.isReadonlyArrayEmpty(payments)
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
              wayOf(moved, messages, naming),
              moved.reference,
              money(moved.amount),
            ]),
            total: null,
          },
        },
    notes: titled(document.notes, notes),
    acceptAt: "",
    signing: null,
    talk: [],
  } satisfies Sheet;
  return { sheet, electronic } satisfies Issued;
});

/** The document of an invoice. */
export const invoicePdf = (id: InvoiceId, customerId?: CustomerId) =>
  Effect.flatMap(invoiceSheet(id, customerId), ({ electronic, sheet }) => publish(electronic, sheet));

/** The e-invoice of an invoice. Only those of accounts that receive e-invoices have one. */
export const invoiceXml = Effect.fn("Documents.invoiceXml")(function* (
  id: InvoiceId,
  syntax: Syntax,
  customerId?: CustomerId,
) {
  const { read } = yield* Database;
  const invoice = yield* asked(
    read.query.invoices.findFirst({
      where: { id, customerId: given(customerId) },
      columns: { buyer: true, electronic: true, language: true },
    }),
  );
  return yield* electronicFile(invoice.electronic, syntax, invoice, "invoice");
});

/** Those of the invoices that are wanted together, by their numbers. There is one more if there are too many. */
const chosen = Effect.fnUntraced(function* (
  { from, gateway, invoices, status, until }: InvoicesInFile,
  customerId?: CustomerId,
) {
  const { read } = yield* Database;
  return yield* read.query.invoices.findMany({
    columns: { id: true },
    where: {
      id: given(invoices === undefined ? undefined : { in: [...invoices] }),
      customerId: given(customerId),
      number: { isNotNull: true },
      issuedOn: { gte: given(from), lte: given(until) },
      status: given(status),
      ...(gateway === undefined ? {} : { OR: [{ gateway }, { allocations: { transaction: { gateway } } }] }),
    },
    orderBy: { issuedOn: "asc", id: "asc" },
    limit: mostInFile + 1,
  });
});

/** How many invoices a file would have, so that nobody waits for one that cannot be made. */
export const invoicesInFile = Effect.fn("Documents.invoicesInFile")(function* (wanted: InvoicesInFile) {
  return (yield* chosen(wanted)).length;
});

const together = Effect.fnUntraced(function* (
  wanted: InvoicesInFile,
  { messages }: Pick<Wording, "messages">,
  customerId?: CustomerId,
) {
  const found = yield* chosen(wanted, customerId);
  if (found.length > mostInFile) return yield* refuse("documents_too_many");
  const sheets = yield* Effect.forEach(found, ({ id }) => Effect.map(invoiceSheet(id), Struct.get("sheet")));
  if (!Array.isReadonlyArrayNonEmpty(sheets)) return yield* new NotFound();
  const last = Array.lastNonEmpty(sheets);
  // Factur-X is one invoice in one file.
  return yield* printed(`${messages.document.invoices}-${sheets[0].number}-${last.number}`, sheets, null);
});

/** Invoices of many customers in one file, for whoever files or prints them all. */
export const invoicesPdf = Effect.fn("Documents.invoicesPdf")(function* (wanted: InvoicesInFile) {
  return yield* together(wanted, yield* officeWording);
});

/** A made-up document, on which staff see how theirs look before they have any. */
export const sampleSheet = Effect.fn("Documents.sampleSheet")(function* (kind: ShownDocument["_tag"]) {
  const { settings, today } = yield* Office;
  const { language } = settings;
  const wording = wordingFor({ language, region: companyCountry(settings), timeZone: null }, settings);
  const { format, messages } = wording;
  const { document } = messages;
  const { customer, product } = messages.mail.sample;
  const currency = yield* standard;
  const { invoice: number } = yield* facts(wording);
  const total = Amount.Amount.make(20 * 10 ** currency.decimals);
  const price = format.money({ amount: total, currency });
  const title = {
    Invoice: document.invoice,
    Quote: document.quote,
    CreditNote: messages.vocabulary.documentKind.credit_note,
  }[kind];
  const isInvoice = kind === "Invoice";
  return {
    ...(yield* letterhead({
      buyer: { name: customer, company: "", taxId: "", country: companyCountry(settings), address: [] },
      seller: Issuing.sellerOf(settings),
      language,
      settings,
      wording,
      awaited: isInvoice ? { reference: number } : null,
    })),
    day: today,
    title,
    number,
    heading: headed(messages, title, number),
    mark: isInvoice ? document.field(document.balance, price) : "",
    facts: [
      { label: document.issuedOn, value: format.day(today) },
      ...(isInvoice ? [{ label: document.dueOn, value: format.day(CalendarDate.addDays(today, 14)) }] : []),
      { label: document.currency, value: currency.code },
    ],
    subject: "",
    introduction: "",
    items: {
      columns: [
        { title: document.description, kind: "name" },
        { title: document.amount, kind: "number" },
      ],
      rows: [[product, price]],
      total: null,
    },
    sums: sumsOf({ currency, subtotal: total, taxes: [], taxInclusive: false, total }, wording),
    schedule: null,
    further: null,
    notes: null,
    acceptAt: "",
    signing: null,
    talk: [],
  } satisfies Sheet;
});

/** A credit note or debit note, in the language of the invoice that it corrects. */
export const correctionSheet = Effect.fn("Documents.correctionSheet")(function* (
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
        invoice: {
          with: {
            customer: { columns: {}, with: { money: { columns: { code: true, decimals: true } } } },
            corrections: { columns: { kind: true, number: true, total: true }, orderBy: { id: "asc" } },
            allocations: { with: { transaction: true }, orderBy: { transactionId: "asc" } },
          },
        },
      },
    }),
  );
  const { buyer, fields, language, seller } = invoice;
  const currency = invoice.customer.money;
  const wording = wordingFor({ language, region: buyer.country, timeZone: null }, settings);
  const { format, messages } = wording;
  const { document } = messages;
  const policy = Corrections.policyOf(invoice);
  const lines = [
    ...Array.map(added, Struct.pick(["amount", "description", "fields", "taxable"])),
    ...Array.map(credited, ({ amount, item }) => ({
      amount,
      ...Struct.pick(item, ["description", "fields", "taxable"]),
    })),
  ];
  const title = messages.vocabulary.documentKind[correction.kind];
  const payments = Array.map(invoice.allocations, ({ amount, transaction }) => movementFrom(transaction, amount));
  const settled = settlementOf(
    { ...Struct.pick(invoice, ["corrections", "credit", "paid", "status", "total"]), currency, payments },
    wording,
  );
  const left = Array.last(settled);
  const sheet = {
    ...(yield* letterhead({
      buyer,
      seller,
      language,
      settings,
      wording,
      awaited: invoice.status === "unpaid" ? { reference: invoice.number ?? "" } : null,
    })),
    day: correction.issuedOn,
    title,
    number: correction.number,
    heading: headed(messages, title, correction.number),
    mark: "",
    facts: [
      { label: document.issuedOn, value: format.day(correction.issuedOn) },
      { label: document.corrects, value: invoice.number ?? "" },
      { label: document.invoicedOn, value: format.day(invoice.issuedOn) },
      ...(correction.reason === "" ? [] : [{ label: document.reason, value: correction.reason }]),
      ...buyerFacts(buyer, wording, fields),
      { label: document.currency, value: currency.code },
    ],
    subject: "",
    introduction: "",
    items: {
      columns: [
        { title: document.description, kind: "name" },
        { title: document.amount, kind: "number" },
      ],
      rows: Array.map(shown(invoice, lines, wording), (line) => [
        linesOf(line, wording),
        format.money({ amount: line.amount, currency }),
      ]),
      total: null,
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
    schedule: null,
    // What the invoice comes to with everything that corrects it, what was paid of it, and what is left.
    further: {
      title: document.corrected,
      table: {
        columns: [
          { title: headed(messages, document.invoice, invoice.number ?? ""), kind: "text" },
          { title: document.amount, kind: "number" },
        ],
        rows: [
          [document.total, format.money({ amount: invoice.total, currency })],
          ...Array.map(Array.dropRight(settled, 1), ({ label, value }) => [label, value]),
        ],
        total: Option.getOrNull(Option.map(left, ({ label, value }) => [label, value])),
      },
    },
    notes: null,
    acceptAt: "",
    signing: null,
    talk: [],
  } satisfies Sheet;
  return { sheet, electronic: correction.electronic } satisfies Issued;
});

/** The document of a credit note or debit note. */
export const correctionPdf = (id: CorrectionId, customerId?: CustomerId) =>
  Effect.flatMap(correctionSheet(id, customerId), ({ electronic, sheet }) => publish(electronic, sheet));

/** The e-invoice of a credit note or debit note, which it has if its invoice has one. */
export const correctionXml = Effect.fn("Documents.correctionXml")(function* (
  id: CorrectionId,
  syntax: Syntax,
  customerId?: CustomerId,
) {
  const { read } = yield* Database;
  const { electronic, invoice, kind } = yield* asked(
    read.query.corrections.findFirst({
      where: { id, invoice: { customerId: given(customerId) } },
      columns: { electronic: true, kind: true },
      with: { invoice: { columns: { buyer: true, language: true } } },
    }),
  );
  return yield* electronicFile(electronic, syntax, invoice, kind);
});

/** A quote in the language of its reader. Customers do not see what was not sent yet. */
export const quoteSheet = Effect.fn("Documents.quoteSheet")(function* (id: QuoteId, customerId?: CustomerId) {
  const { settings } = yield* Office;
  const { buyer, held, own, side, wording } = yield* Quotes.find(id, customerId);
  const { format, messages } = wording;
  const { document } = messages;
  const money = (amount: Amount.Amount) => format.money({ amount, currency: own.currency });
  const party = Issuing.buyerOf(buyer);
  // It waits for an answer. Whoever has no account gets the address of the page by mail.
  const isOpen = own.stage === "delivered";
  const page = isOpen && side._tag === "Customer" ? yield* Site.quotePage(id) : null;
  const planned = depositOf(own, wording);
  return {
    ...(yield* letterhead({
      buyer: party,
      seller: Issuing.sellerOf(settings),
      language: buyer.language,
      settings,
      wording,
    })),
    day: own.createdOn,
    title: document.quote,
    number: own.number,
    heading: headed(messages, document.quote, own.number),
    mark: isOpen ? "" : messages.vocabulary.quoteStage[own.stage],
    facts: [
      { label: document.quotedOn, value: format.day(own.createdOn) },
      { label: document.validUntil, value: format.day(own.validUntil) },
      ...(own.contact === null ? [] : [{ label: document.contact, value: own.contact }]),
      ...buyerFacts(party, wording),
      { label: document.currency, value: own.currency.code },
    ],
    subject: own.subject,
    introduction: own.introduction,
    items: {
      columns: [
        { title: document.description, kind: "name" },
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
      total: null,
    },
    sums: sumsOf(own, wording),
    schedule: Array.isReadonlyArrayEmpty(planned) ? null : { title: document.schedule, rows: planned },
    further: Array.isReadonlyArrayEmpty(own.steps)
      ? null
      : {
          title: document.steps,
          table: {
            columns: [
              { title: document.step, kind: "text" },
              { title: document.begins, kind: "text" },
              { title: document.takes, kind: "word" },
            ],
            rows: Array.map(own.steps, ({ begins, name, takes }) => [name, begins, takes]),
            total: null,
          },
        },
    notes: titled(document.notes, own.notes),
    acceptAt: page === null ? "" : document.field(document.acceptOnline, `${page.host}${page.pathname}`),
    // Whoever accepts an order reads on its page what the lines do not say of it, so nobody signs only these.
    signing: isOpen && held === null ? { place: document.signedAt, name: document.signature } : null,
    talk: [],
  } satisfies Sheet;
});

/** The document of a quote. */
export const quotePdf = (id: QuoteId, customerId?: CustomerId) =>
  Effect.flatMap(quoteSheet(id, customerId), (sheet) => publish(null, sheet));

/** The statement of the account for some days, in the language of the customer. */
export const statementPdf = Effect.fn("Documents.statementPdf")(function* (filter: SpanFilter) {
  const { settings, today } = yield* Office;
  const { customer } = yield* Account;
  const { closing, lines, opening, span } = yield* Books.statement(filter);
  const wording = yield* accountWording;
  const { format, messages } = wording;
  const { document, statement: own } = messages;
  const said = own.change(format);
  const period = format.span(span);
  const money = (amount: Amount.Amount) => format.money({ ...closing, amount });
  const written = (amount: Amount.Amount) => (amount === 0 ? "" : money(amount));
  const debitOf = ({ amount }: (typeof lines)[number]) => Amount.max(amount.amount, Amount.zero);
  const creditOf = ({ amount }: (typeof lines)[number]) => Amount.max(Amount.negate(amount.amount), Amount.zero);
  const [debit, credit] = [Amount.sumAll(Array.map(lines, debitOf)), Amount.sumAll(Array.map(lines, creditOf))];
  const buyer = Issuing.buyerOf(customer);
  return yield* publish(null, {
    ...(yield* letterhead({
      buyer,
      seller: Issuing.sellerOf(settings),
      language: customer.language,
      settings,
      wording,
      awaited: closing.amount > 0 ? { reference: "" } : null,
    })),
    day: CalendarDate.min(span.until, today),
    title: own.title,
    number: period,
    heading: own.title,
    mark:
      closing.amount === 0
        ? ""
        : closing.amount > 0
          ? document.field(document.balance, format.money(closing))
          : document.field(document.credit, money(Amount.negate(closing.amount))),
    facts: [
      { label: own.period, value: period },
      { label: document.issuedOn, value: format.day(today) },
      ...buyerFacts(buyer, wording),
      { label: document.currency, value: closing.currency.code },
    ],
    subject: "",
    introduction: "",
    items: {
      columns: [
        { title: document.day, kind: "word" },
        { title: document.description, kind: "text" },
        { title: own.debit, kind: "number" },
        { title: own.credit, kind: "number" },
        { title: own.balance, kind: "number" },
      ],
      rows: [
        [format.day(span.from), own.opening, "", "", format.money(opening)],
        ...Array.map(lines, (line) => [
          format.day(line.day),
          Change.match(line.change, said),
          written(debitOf(line)),
          written(creditOf(line)),
          format.money(line.balance),
        ]),
      ],
      total: [document.total, "", money(debit), money(credit), format.money(closing)],
    },
    sums: [
      { label: own.opening, value: format.money(opening), isTotal: false },
      { label: own.debit, value: money(debit), isTotal: false },
      { label: own.credit, value: money(Amount.negate(credit)), isTotal: false },
      { label: own.closing, value: format.money(closing), isTotal: true },
    ],
    schedule: null,
    further: null,
    notes: null,
    acceptAt: "",
    signing: null,
    talk: [],
  });
});

/** What says that money has come from a customer, and what it was for. What went out, or never moved, has none. */
export const receiptPdf = Effect.fn("Documents.receiptPdf")(function* (id: TransactionId) {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const { allocations, amount, credit, customer, gateway, method, paidOn, reference, refunds } = yield* asked(
    read.query.transactions.findFirst({
      where: { id, amount: { gt: Amount.zero }, isStruck: false },
      with: {
        customer: { with: { money: { columns: { code: true, decimals: true } } } },
        allocations: { with: { invoice: { columns: { number: true } } }, orderBy: { invoiceId: "asc" } },
        credit: { columns: { amount: true } },
        refunds: { columns: { amount: true } },
      },
    }),
  );
  const { language, money: currency } = customer;
  const buyer = Issuing.buyerOf(customer);
  const wording = wordingFor({ language, region: buyer.country, timeZone: null }, settings);
  const { format, messages } = wording;
  const { document, vocabulary } = messages;
  const naming = { modules: yield* Modules.namedOpenly, translate: wording.translate };
  const money = (part: Amount.Amount) => format.money({ amount: part, currency });
  const refunded = Amount.sumAll(Array.map(refunds, Struct.get("amount")));
  const rest = Amount.subtract(amount, Amount.sumAll(Array.map(allocations, Struct.get("amount"))));
  const isCredit = Array.isReadonlyArrayNonEmpty(credit);
  return yield* publish(null, {
    ...(yield* letterhead({ buyer, seller: Issuing.sellerOf(settings), language, settings, wording })),
    day: paidOn,
    title: document.receipt,
    number: reference,
    heading: document.receipt,
    mark: money(Amount.sum(amount, refunded)),
    facts: [
      { label: document.day, value: format.day(paidOn) },
      { label: document.method, value: paymentName({ gateway, method }, naming) },
      { label: document.reference, value: reference },
      ...buyerFacts(buyer, wording),
    ],
    subject: "",
    introduction: "",
    items: {
      columns: [
        { title: document.description, kind: "text" },
        { title: document.amount, kind: "number" },
      ],
      rows: [
        ...Array.map(allocations, ({ amount: part, invoice }) => [
          headed(messages, document.invoice, invoice.number ?? ""),
          money(part),
        ]),
        ...(rest === 0 ? [] : [[isCredit ? document.toCredit : vocabulary.transactionKind.payment, money(rest)]]),
      ],
      total: null,
    },
    sums: [
      ...(refunded === 0
        ? []
        : [
            { label: document.paid, value: money(amount), isTotal: false },
            { label: document.refunded, value: money(refunded), isTotal: false },
          ]),
      { label: document.total, value: money(Amount.sum(amount, refunded)), isTotal: true },
    ],
    schedule: null,
    further: null,
    notes: null,
    acceptAt: "",
    signing: null,
    talk: [],
  });
});

/** What was said in a ticket, in the language of whoever asked. Notes and what was held back stay with the staff. */
export const ticketPdf = Effect.fn("Documents.ticketPdf")(function* (id: TicketId) {
  const { settings } = yield* Office;
  const ticket = yield* Support.staffView(id);
  const { closedAt, language, lastReplyAt, number, requester, status, subject } = ticket;
  const wording = wordingFor({ language, region: null, timeZone: null }, settings);
  const { format, messages, translate } = wording;
  const { document, vocabulary } = messages;
  const asks = requester._tag === "Customer" ? (requester.contact ?? requester) : requester;
  const seller = Issuing.sellerOf(settings);
  const shared = Array.filter(ticket.replies, ({ held, internal }) => !held && !internal);
  // The operator can have the latest first on the pages, but paper is read from the top.
  const said = Array.sortWith(shared, ({ id: reply }) => reply, String.Order);
  return yield* printed(
    Array.join([document.ticket, number], " "),
    [
      {
        ...(yield* letterhead({
          buyer: {
            name: asks.name,
            company: requester._tag === "Customer" && requester.name !== asks.name ? requester.name : "",
            address: [asks.email],
            country: null,
            taxId: "",
          },
          seller,
          language,
          settings,
          wording,
        })),
        day: CalendarDate.ofInstant(DateTime.setZone(lastReplyAt, settings.timeZone)),
        title: document.ticket,
        number,
        heading: headed(messages, document.ticket, number),
        mark: statusName(wording, status),
        facts: [
          { label: vocabulary.ticketField.department, value: translate(ticket.department) },
          { label: document.openedAt, value: format.instant(ticket.createdAt) },
          ...(closedAt === null ? [] : [{ label: document.closedAt, value: format.instant(closedAt) }]),
        ],
        subject,
        introduction: "",
        items: null,
        sums: [],
        schedule: null,
        further: null,
        notes: null,
        acceptAt: "",
        signing: null,
        talk: Array.map(said, ({ attachments, author, createdAt: at, message, name, notation }) => ({
          name: name ?? (author === "staff" ? seller.name : asks.name),
          when: format.instant(at),
          text: notation === "markdown" ? plainOf(message) : message,
          files: Array.isReadonlyArrayEmpty(attachments)
            ? ""
            : document.files(format.list(Array.map(attachments, Struct.get("name")))),
        })),
      },
    ],
    null,
  );
});

/** The document of an invoice of the account. */
export const ownInvoicePdf = (id: InvoiceId) => Effect.flatMap(Account, ({ customer }) => invoicePdf(id, customer.id));

/** Several invoices of the account in one file. */
export const ownInvoicesPdf = Effect.fn("Documents.ownInvoicesPdf")(function* (wanted: OwnInvoicesInFile) {
  const { customer } = yield* Account;
  return yield* together(wanted, yield* accountWording, customer.id);
});

/** All invoices of a link in one file. */
export const sharedPdf = Effect.fn("Documents.sharedPdf")(function* (token: Redacted.Redacted) {
  const { customerId, ids } = yield* PaymentLinks.invoicesOf(token);
  return yield* ofAccount(customerId)(ownInvoicesPdf({ invoices: ids }));
});

/** One of the invoices of a link, which gets at no other of the customer. */
const sharedInvoice = Effect.fnUntraced(function* (token: Redacted.Redacted, id: InvoiceId) {
  const { customerId, ids } = yield* PaymentLinks.invoicesOf(token);
  return Array.contains(ids, id) ? customerId : yield* new NotFound();
});
export const sharedInvoicePdf = Effect.fn("Documents.sharedInvoicePdf")(function* (
  token: Redacted.Redacted,
  id: InvoiceId,
) {
  return yield* invoicePdf(id, yield* sharedInvoice(token, id));
});
export const sharedInvoiceXml = Effect.fn("Documents.sharedInvoiceXml")(function* (
  token: Redacted.Redacted,
  id: InvoiceId,
  syntax: Syntax,
) {
  return yield* invoiceXml(id, syntax, yield* sharedInvoice(token, id));
});

/** The document of what corrects an invoice of the account. */
export const ownCorrectionPdf = (id: CorrectionId) =>
  Effect.flatMap(Account, ({ customer }) => correctionPdf(id, customer.id));

/** The e-invoice of an invoice of the account. */
export const ownInvoiceXml = (id: InvoiceId, syntax: Syntax) =>
  Effect.flatMap(Account, ({ customer }) => invoiceXml(id, syntax, customer.id));

/** The e-invoice of what corrects an invoice of the account. */
export const ownCorrectionXml = (id: CorrectionId, syntax: Syntax) =>
  Effect.flatMap(Account, ({ customer }) => correctionXml(id, syntax, customer.id));

/** The document of a quote that the account has received. */
export const ownQuotePdf = (id: QuoteId) => Effect.flatMap(Account, ({ customer }) => quotePdf(id, customer.id));

const invoiceFiles = (id: InvoiceId) => Effect.flatMap(invoiceSheet(id), filesOf);

/** The files of all invoices that somebody pays with a link. */
const filesOfLink = Effect.fnUntraced(function* (id: JointPaymentId) {
  const { read } = yield* Database;
  const { invoices } = yield* asked(
    read.query.jointPayments.findFirst({ where: { id }, with: { invoices: { columns: { id: true } } } }),
  );
  return Array.flatten(yield* Effect.forEach(invoices, (invoice) => invoiceFiles(invoice.id)));
});

/** The files of the invoices that some money has paid. */
const filesOfMoney = Effect.fnUntraced(function* (id: TransactionId) {
  const { read } = yield* Database;
  const { allocations } = yield* asked(
    read.query.transactions.findFirst({
      where: { id, isStruck: false },
      with: {
        allocations: {
          where: { invoice: { status: "paid" } },
          columns: { invoiceId: true },
          orderBy: { invoiceId: "asc" },
        },
      },
    }),
  );
  return Array.flatten(yield* Effect.forEach(allocations, ({ invoiceId }) => invoiceFiles(invoiceId)));
});

/** Sends a document with the messages about it, unless the operator wants mails without files. */
export const enclosures = Layer.effect(
  Enclosures,
  Effect.gen(function* () {
    const services = yield* Effect.context<Database | Printer | Registry | Site.Site | Storage | Vault>();
    type Files = Effect.Effect<
      ReadonlyArray<Enclosure>,
      NotFound | Failure,
      Database | Office | Printer | Registry | Site.Site | Storage | Vault
    >;
    const made = (files: Files) =>
      inquiry(files).pipe(
        Effect.catchTag("NotFound", () => Effect.succeed([])),
        Effect.orDie,
        Effect.provide(services),
      );
    const some = (files: Files) =>
      made(Effect.flatMap(Office, ({ settings }) => (settings.mailsCarryDocuments ? files : Effect.succeed([]))));
    const one = (
      pdf: Effect.Effect<
        Enclosure,
        NotFound | Failure,
        Database | Office | Printer | Registry | Site.Site | Storage | Vault
      >,
    ) => some(Effect.map(pdf, Array.of));
    const invoiceOf = ({ invoiceId }: { readonly invoiceId: InvoiceId }) => some(invoiceFiles(invoiceId));
    const noteOf = ({ correctionId }: { readonly correctionId: CorrectionId | null }) =>
      Predicate.isNull(correctionId)
        ? Effect.succeed([])
        : some(Effect.flatMap(correctionSheet(correctionId), filesOf));
    return (message) =>
      Match.value(message).pipe(
        Match.tags({
          InvoiceCreated: invoiceOf,
          InvoiceReminder: invoiceOf,
          InvoiceOverdue: invoiceOf,
          InvoicePaid: invoiceOf,
          // Whoever sends it has said whether it has files.
          PaymentReminder: ({ invoices, isEnclosed }) =>
            isEnclosed ? made(Effect.map(Effect.forEach(invoices, invoiceFiles), Array.flatten)) : Effect.succeed([]),
          PaymentShared: ({ isEnclosed, linkId }) => (isEnclosed ? made(filesOfLink(linkId)) : Effect.succeed([])),
          SharedPaid: ({ linkId }) => some(filesOfLink(linkId)),
          // What staff write about an invoice takes it along as the mails of wsctl do.
          Custom: ({ about }) => (about._tag === "Invoice" ? invoiceOf({ invoiceId: about.id }) : Effect.succeed([])),
          PaymentRecorded: ({ transactionId }) => some(filesOfMoney(transactionId)),
          PaymentRefunded: noteOf,
          PaymentCredited: noteOf,
          CreditNoteIssued: noteOf,
          DebitNoteIssued: noteOf,
          QuoteDelivered: ({ quoteId }) => one(quotePdf(quoteId)),
          QuoteShared: ({ quoteId }) => one(quotePdf(quoteId)),
          QuoteAccepted: ({ quoteId }) => one(quotePdf(quoteId)),
          Statement: ({ customerId, span }) => one(ofAccount(customerId)(statementPdf(span))),
        }),
        Match.orElse(() => Effect.succeed([])),
      );
  }),
);
