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
import { type InvoicesInFile, mostInFile, type OwnInvoicesInFile } from "#domain/Documents";
import type { Description, Syntax } from "#domain/Electronic";
import { NotFound } from "#domain/Errors";
import type { CorrectionId, CustomerId, InvoiceId, JointPaymentId, QuoteId, TicketId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import { paperLogoOf } from "#domain/Look";
import { plainOf } from "#domain/Markdown";
import type { Party } from "#domain/Party";
import { companyCountry, type Settings } from "#domain/Settings";
import type { SpanFilter } from "#domain/Spans";
import { Change } from "#domain/Statements";
import * as Tax from "#domain/Tax";
import type { DocumentKind, InvoiceStatus, QuoteStage } from "#domain/Vocabulary";
import { wayOf } from "#localization/Cells";
import { printedLines } from "#localization/Shown";
import { statusName } from "#localization/Statuses";
import { depositOf, linesOf, settlementOf, shown, sumsOf } from "#localization/Sums";
import { taxIdOf } from "#localization/TaxId";
import { schemeOf } from "#style/Colors";

import * as Books from "../Books.ts";
import * as Corrections from "../Corrections.ts";
import { standard } from "../Currencies.ts";
import { Database, type Failure } from "../database/Database.ts";
import { given } from "../database/Search.ts";
import * as Electronic from "../Electronic.ts";
import * as Issuing from "../Issuing.ts";
import { type Invoice, refuse } from "../Ledger.ts";
import { type Enclosure, Enclosures } from "../mail/Enclosures.ts";
import { matterOf } from "../mail/Matters.ts";
import { facts } from "../mail/Samples.ts";
import { fill } from "../mail/Template.ts";
import * as Modules from "../Modules.ts";
import { Account, accountWording, asked, inquiry, Office, officeWording, ofAccount } from "../Operation.ts";
import * as PaymentLinks from "../PaymentLinks.ts";
import type { Registry } from "../plugins/Registry.ts";
import * as Quotes from "../Quotes.ts";
import type { Vault } from "../security/Vault.ts";
import type { Storage } from "../stores/Storage.ts";
import * as Stores from "../stores/Stores.ts";
import * as Support from "../Support.ts";
import { movementFrom } from "../Transactions.ts";
import { type Wording, wordingFor } from "../Wording.ts";
import { cii } from "./Cii.ts";
import { Printer } from "./Printer.ts";
import type { Sheet } from "./Sheet.ts";

/** Where paper has the format “Letter”, by the data of Unicode. Everywhere else it is A4. */
const lettered = HashSet.fromIterable(String.split("BZ CA CL CO CR GT MX NI PA PH PR SV US VE", " "));

const papers = { A4: "A4", Letter: "LETTER" } as const;

/** Everything of a document that depends only on who writes to whom. */
const letterhead = ({
  buyer,
  language,
  seller,
  settings: { documentFooter, documentHeader, documentPaper },
  wording: { format, messages, translate },
}: {
  readonly settings: Settings;
  readonly buyer: Party;
  readonly seller: Party;
  readonly language: Language;
  readonly wording: Wording;
}) => {
  // The country is told to those who are in another one.
  const isAbroad = buyer.country !== seller.country;
  const written = (party: Party, names: ReadonlyArray<string>) => ({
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
    paper:
      documentPaper !== "reader"
        ? papers[documentPaper]
        : HashSet.has(lettered, buyer.country ?? seller.country ?? "")
          ? "LETTER"
          : "A4",
    header: translate(documentHeader),
    footer: translate(documentFooter),
    seller: written(seller, [seller.name]),
    buyer: written(buyer, [
      ...(company === "" ? [] : [addressed(company, "company")]),
      ...(name === "" ? [] : [addressed(name, "person")]),
    ]),
  } satisfies Partial<Sheet>;
};

/** The head of an invoice and of what corrects it, which prints the custom fields of the customer below their address. */
const invoiceHead = ({
  fields,
  ...rest
}: Parameters<typeof letterhead>[0] & { readonly fields: ReadonlyArray<Printed> }) => {
  const head = letterhead(rest);
  const { buyer } = head;
  return { ...head, buyer: { ...buyer, lines: [...buyer.lines, ...printedLines(rest.wording, fields)] } };
};

const titled = (title: string, text: string): Sheet["notes"] => (text === "" ? null : { title, text });

const pointsOf = (millimetres: number): number => (millimetres / 25.4) * 72;
/** In millimetres. A higher logo is made narrower. */
const highestLogo = 30;

/** The colour and the logo of the operator. */
const stationery = Effect.gen(function* () {
  const { settings } = yield* Office;
  const { brandColor, brandPalette, documentLogoWidth, lookFiles } = settings;
  const accent = schemeOf({ color: brandColor, palette: brandPalette }, false).main;
  const logo = paperLogoOf(lookFiles);
  if (logo === null) return { accent, logo };
  const { file } = logo;
  const content = yield* Stream.mkUint8Array(Stores.contentOf(file));
  const width = Math.min(documentLogoWidth, (highestLogo * file.width) / file.height);
  return {
    accent,
    logo: {
      picture: `data:image/${file.type};base64,${Base64.encode(content)}`,
      width: pointsOf(width),
      height: pointsOf((width * file.height) / file.width),
    },
  };
});

/** A name as a file can have it. */
const fileName = String.replace(/[^\p{L}\p{M}\p{N}._]+/gu, "-");

/** Prints sheets into one file, which carries the e-invoice of a document that is a Factur-X. */
const printed = Effect.fnUntraced(function* (
  name: string,
  sheets: Array.NonEmptyReadonlyArray<Sheet>,
  electronic: Description | null,
) {
  const printer = yield* Printer;
  return {
    name: `${fileName(name)}.pdf`,
    type: "application/pdf",
    content: yield* printer.print({
      stationery: yield* stationery,
      sheets,
      facturX: electronic?.format === "facturx" ? cii(electronic) : null,
    }),
  } satisfies Enclosure;
});

/** The name that the operator wants for the file of a document. */
const nameOf = (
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

const tones: Readonly<Record<InvoiceStatus, "calm" | "good" | "urgent">> = {
  cancelled: "calm",
  draft: "calm",
  paid: "good",
  refunded: "calm",
  unpaid: "urgent",
};

/** An invoice in the language that it is written in. Customers do not see what has no number yet. */
const invoiceSheet = Effect.fn("Documents.invoiceSheet")(function* (id: InvoiceId, customerId?: CustomerId) {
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
          columns: { description: true, fields: true, amount: true, taxable: true },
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
  const sheet = {
    ...invoiceHead({ buyer, fields, seller, language, settings, wording }),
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
      ...(purchaseOrder === "" ? [] : [{ label: document.purchaseOrder, value: purchaseOrder }]),
    ],
    subject: "",
    introduction: isFinal && Predicate.isNotNull(invoice.past) ? document.past : "",
    items: {
      columns: [
        { title: document.description, kind: "text" },
        { title: document.amount, kind: "number" },
      ],
      rows: Array.map(shown(invoice, items, wording), (line) => [linesOf(line, wording), money(line.amount)]),
    },
    sums: [
      ...sumsOf(
        {
          ...Struct.pick(invoice, ["subtotal", "total"]),
          currency,
          taxes: Tax.charges(policy, items, wording.translate, invoice),
          taxInclusive: policy.inclusive,
        },
        wording,
      ),
      ...settlementOf({ corrections, credit, currency, paid, payments, status, total }, wording),
    ],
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
          },
        },
    payTo: status === "unpaid" ? titled(document.payTo, wording.translate(settings.payTo)) : null,
    notes: titled(document.notes, notes),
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

/** A made-up invoice, on which staff see how their documents look. */
export const samplePdf = Effect.fn("Documents.samplePdf")(function* (language: Language) {
  const { settings, today } = yield* Office;
  const wording = wordingFor({ language, region: companyCountry(settings), timeZone: null }, settings);
  const { format, messages } = wording;
  const { document } = messages;
  const { customer, product } = messages.mail.sample;
  const currency = yield* standard;
  const { invoice } = yield* facts(wording);
  const total = Amount.Amount.make(20 * 10 ** currency.decimals);
  return yield* publish(null, {
    ...letterhead({
      buyer: { name: customer, company: "", taxId: "", country: companyCountry(settings), address: [] },
      seller: Issuing.sellerOf(settings),
      language,
      settings,
      wording,
    }),
    day: today,
    title: document.invoice,
    number: invoice,
    status: { text: messages.vocabulary.invoiceStatus.unpaid, tone: tones.unpaid },
    addressee: document.billTo,
    facts: [
      { label: document.invoicedOn, value: format.day(today) },
      { label: document.dueOn, value: format.day(CalendarDate.addDays(today, 14)) },
    ],
    subject: "",
    introduction: "",
    items: {
      columns: [
        { title: document.description, kind: "text" },
        { title: document.amount, kind: "number" },
      ],
      rows: [[product, format.money({ amount: total, currency })]],
    },
    sums: sumsOf({ currency, subtotal: total, taxes: [], taxInclusive: false, total }, wording),
    payTo: titled(document.payTo, wording.translate(settings.payTo)),
    further: null,
    notes: null,
    talk: [],
  });
});

/** A credit note or debit note, in the language of the invoice that it corrects. */
const correctionSheet = Effect.fn("Documents.correctionSheet")(function* (id: CorrectionId, customerId?: CustomerId) {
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
  const sheet = {
    ...invoiceHead({ buyer, fields, seller, language, settings, wording }),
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
      rows: Array.map(shown(invoice, lines, wording), (line) => [
        linesOf(line, wording),
        format.money({ amount: line.amount, currency }),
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
    further: null,
    payTo: null,
    notes: null,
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
  return yield* publish(null, {
    ...letterhead({
      buyer: Issuing.buyerOf(buyer),
      seller: Issuing.sellerOf(settings),
      language: buyer.language,
      settings,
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
          },
        },
    payTo: null,
    notes: titled(document.notes, own.notes),
    talk: [],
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
  return yield* publish(null, {
    ...letterhead({
      buyer: Issuing.buyerOf(customer),
      seller: Issuing.sellerOf(settings),
      language: customer.language,
      settings,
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
    further: null,
    payTo: closing.amount > 0 ? titled(messages.document.payTo, wording.translate(settings.payTo)) : null,
    notes: closing.amount < 0 ? { title: messages.document.notes, text: own.inFavour } : null,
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
        ...letterhead({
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
        }),
        day: CalendarDate.ofInstant(DateTime.setZone(lastReplyAt, settings.timeZone)),
        title: document.ticket,
        number,
        status: { text: statusName(wording, status), tone: "calm" },
        addressee: vocabulary.ticketField.requester,
        facts: [
          { label: vocabulary.ticketField.department, value: translate(ticket.department) },
          { label: document.openedAt, value: format.instant(ticket.createdAt) },
          ...(closedAt === null ? [] : [{ label: document.closedAt, value: format.instant(closedAt) }]),
        ],
        subject,
        introduction: "",
        items: null,
        sums: [],
        further: null,
        payTo: null,
        notes: null,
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

/** Sends a document with the messages about it, unless the operator wants mails without files. */
export const enclosures = Layer.effect(
  Enclosures,
  Effect.gen(function* () {
    const services = yield* Effect.context<Database | Printer | Registry | Storage | Vault>();
    type Files = Effect.Effect<
      ReadonlyArray<Enclosure>,
      NotFound | Failure,
      Database | Office | Printer | Registry | Storage | Vault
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
      pdf: Effect.Effect<Enclosure, NotFound | Failure, Database | Office | Printer | Registry | Storage | Vault>,
    ) => some(Effect.map(pdf, Array.of));
    const invoiceOf = ({ invoiceId }: { readonly invoiceId: InvoiceId }) => some(invoiceFiles(invoiceId));
    const noteOf = ({ correctionId }: { readonly correctionId: CorrectionId | null }) =>
      Predicate.isNull(correctionId)
        ? Effect.succeed([])
        : some(Effect.flatMap(correctionSheet(correctionId), filesOf));
    return (sent) =>
      Match.value(sent).pipe(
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
          PaymentRefunded: noteOf,
          PaymentCredited: noteOf,
          CreditNoteIssued: noteOf,
          DebitNoteIssued: noteOf,
          QuoteDelivered: ({ quoteId }) => one(quotePdf(quoteId)),
          QuoteAccepted: ({ quoteId }) => one(quotePdf(quoteId)),
          Repeated: (message) =>
            some(
              Effect.flatMap(matterOf(message), (matter) =>
                matter?._tag === "Invoice"
                  ? invoiceFiles(matter.id)
                  : matter?._tag === "Quote"
                    ? Effect.map(quotePdf(matter.id), Array.of)
                    : Effect.succeed([]),
              ),
            ),
          Statement: ({ customerId, span }) => one(ofAccount(customerId)(statementPdf(span))),
        }),
        Match.orElse(() => Effect.succeed([])),
      );
  }),
);
