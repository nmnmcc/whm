/** Invoices and quotes as files: what is written on them, in the language and with the customs of their reader. */
import { scheme } from "@nmnmcc/material/Theme";
import { Array, DateTime, Effect, HashSet, Layer, Match, Predicate, Stream, String } from "effect";
import { Base64 } from "effect/encoding";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import { type InvoicesInFile, mostInFile } from "#domain/Documents";
import { NotFound } from "#domain/Errors";
import type { CustomerId, InvoiceId, QuoteId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import { paperLogoOf } from "#domain/Look";
import type { Party } from "#domain/Party";
import type { Settings } from "#domain/Settings";
import * as Tax from "#domain/Tax";
import type { InvoiceStatus, QuoteStage } from "#domain/Vocabulary";
import { moduleName } from "#localization/Cells";
import { settlementOf, sumsOf } from "#localization/Sums";
import { taxIdOf } from "#localization/TaxId";
import { sourceOf } from "#style/Colors";

import { Storage } from "../Attachments.ts";
import { standard } from "../Currencies.ts";
import { Database } from "../database/Database.ts";
import { given } from "../database/Search.ts";
import * as Invoices from "../Invoices.ts";
import { refuse } from "../Ledger.ts";
import { type Enclosure, Enclosures } from "../mail/Enclosures.ts";
import { facts } from "../mail/Samples.ts";
import { fill } from "../mail/Template.ts";
import { Account, asked, inquiry, Office, officeWording } from "../Operation.ts";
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

const titled = (title: string, text: string): Sheet["notes"] => (text === "" ? null : { title, text });

const pointsOf = (millimetres: number): number => (millimetres / 25.4) * 72;
/** In millimetres. A higher logo is made narrower. */
const highestLogo = 30;

/** The colour and the logo of the operator. */
const stationery = Effect.gen(function* () {
  const { settings } = yield* Office;
  const { brandColor, brandPalette, documentLogoWidth, lookFiles } = settings;
  const { read } = yield* Storage;
  const accent = scheme(sourceOf(brandColor, brandPalette), false).primary;
  const logo = paperLogoOf(lookFiles);
  if (logo === null) return { accent, logo };
  const { file } = logo;
  const content = yield* Stream.mkUint8Array(read(file.storedAs));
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

/** Prints sheets into one file, under a name that a file can have. */
const printed = Effect.fnUntraced(function* (name: string, sheets: Array.NonEmptyReadonlyArray<Sheet>) {
  const printer = yield* Printer;
  return {
    name: `${String.replace(/[^\p{L}\p{M}\p{N}._]+/gu, "-")(name)}.pdf`,
    type: "application/pdf",
    content: yield* printer.print({ stationery: yield* stationery, sheets }),
  } satisfies Enclosure;
});

/** Prints a document alone, under the name that the operator wants. */
const publish = Effect.fnUntraced(function* (sheet: Sheet) {
  const { settings } = yield* Office;
  const { day, number, title } = sheet;
  const name = fill(settings.documentFileName, { title, number, date: day, company: settings.companyName });
  return yield* printed(name, [sheet]);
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
  return {
    ...letterhead({ buyer, seller, language, settings, wording }),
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
    payTo: status === "unpaid" ? titled(document.payTo, wording.translate(settings.payTo)) : null,
    notes: titled(document.notes, notes),
  } satisfies Sheet;
});

/** The document of an invoice. */
export const invoicePdf = (id: InvoiceId, customerId?: CustomerId) =>
  Effect.flatMap(invoiceSheet(id, customerId), publish);

/** Those of the invoices that are wanted together, by their numbers. There is one more if there are too many. */
const chosen = Effect.fnUntraced(function* ({ from, gateway, status, until }: InvoicesInFile) {
  const { read } = yield* Database;
  return yield* read.query.invoices.findMany({
    columns: { id: true },
    where: {
      number: { isNotNull: true },
      issuedOn: { gte: given(from), lte: given(until) },
      status: given(status),
      ...(gateway === undefined ? {} : { OR: [{ gateway }, { transactions: { gateway } }] }),
    },
    orderBy: { issuedOn: "asc", id: "asc" },
    limit: mostInFile + 1,
  });
});

/** How many invoices a file would have, so that nobody waits for one that cannot be made. */
export const invoicesInFile = Effect.fn("Documents.invoicesInFile")(function* (wanted: InvoicesInFile) {
  return (yield* chosen(wanted)).length;
});

/** Invoices of many customers in one file, for whoever files or prints them all. */
export const invoicesPdf = Effect.fn("Documents.invoicesPdf")(function* (wanted: InvoicesInFile) {
  const found = yield* chosen(wanted);
  if (found.length > mostInFile) return yield* refuse("documents_too_many");
  const sheets = yield* Effect.forEach(found, ({ id }) => invoiceSheet(id));
  if (!Array.isReadonlyArrayNonEmpty(sheets)) return yield* new NotFound();
  const { messages } = yield* officeWording;
  const last = Array.lastNonEmpty(sheets);
  return yield* printed(`${messages.document.invoices}-${sheets[0].number}-${last.number}`, sheets);
});

/** A made-up invoice, on which staff see how their documents look. */
export const samplePdf = Effect.fn("Documents.samplePdf")(function* (language: Language) {
  const { settings, today } = yield* Office;
  const wording = wordingFor({ language, region: settings.companyCountry, timeZone: null }, settings);
  const { format, messages } = wording;
  const { document } = messages;
  const { customer, product } = messages.mail.sample;
  const currency = yield* standard;
  const { invoice } = yield* facts(wording);
  const total = Amount.Amount.make(20 * 10 ** currency.decimals);
  return yield* publish({
    ...letterhead({
      buyer: { name: customer, company: "", taxId: "", country: settings.companyCountry, address: [] },
      seller: Invoices.sellerOf(settings),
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
    items: {
      columns: [
        { title: document.description, kind: "text" },
        { title: document.amount, kind: "number" },
      ],
      rows: [[product, format.money({ amount: total, currency })]],
    },
    sums: sumsOf({ currency, subtotal: total, taxes: [], taxInclusive: false, total }, wording),
    payTo: titled(document.payTo, wording.translate(settings.payTo)),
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
    payTo: null,
    notes: titled(document.notes, own.notes),
  });
});

/** The document of an invoice of the account. */
export const ownInvoicePdf = (id: InvoiceId) => Effect.flatMap(Account, ({ customer }) => invoicePdf(id, customer.id));

/** The document of a quote that the account has received. */
export const ownQuotePdf = (id: QuoteId) => Effect.flatMap(Account, ({ customer }) => quotePdf(id, customer.id));

/**
 * Sends the document of an invoice or a quote with the messages about it, unless the operator wants mails without
 * files.
 */
export const enclosures = Layer.effect(
  Enclosures,
  Effect.gen(function* () {
    const services = yield* Effect.context<Database | Printer | Storage>();
    const one = (pdf: ReturnType<typeof invoicePdf | typeof quotePdf>) =>
      inquiry(
        Effect.gen(function* () {
          const { settings } = yield* Office;
          const files: ReadonlyArray<Enclosure> = settings.mailsCarryDocuments ? [yield* pdf] : [];
          return files;
        }),
      ).pipe(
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
        }),
        Match.orElse(() => Effect.succeed([])),
      );
  }),
);
