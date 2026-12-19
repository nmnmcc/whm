/** Invoices and quotes as files: what is written on them, in the language and with the customs of their reader. */
import { Array, DateTime, Effect, HashSet, Layer, Match, Predicate, String } from "effect";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import type { CustomerId, InvoiceId, QuoteId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import type { Currency } from "#domain/Money";
import type { Party } from "#domain/Party";
import * as Tax from "#domain/Tax";
import type { InvoiceStatus, QuoteStage } from "#domain/Vocabulary";
import { moduleName } from "#localization/Cells";

import { Database } from "../database/Database.ts";
import { given } from "../database/Search.ts";
import * as Invoices from "../Invoices.ts";
import { balanceOf } from "../Ledger.ts";
import { type Enclosure, Enclosures } from "../mail/Enclosures.ts";
import { Account, asked, inquiry, Office } from "../Operation.ts";
import * as Quotes from "../Quotes.ts";
import { type Wording, wordingFor } from "../Wording.ts";
import { type Han, hanOf } from "./Fonts.ts";
import { Printer } from "./Printer.ts";
import type { Sheet } from "./Sheet.ts";

/** Where paper has the format “Letter”, by the data of Unicode. Everywhere else it is A4. */
const lettered = HashSet.fromIterable(String.split("BZ CA CL CO CR GT MX NI PA PH PR SV US VE", " "));

/** The numbers of the European Union and of the United Kingdom begin with the country. */
const isForVat =
  /^(?:AT|BE|BG|CY|CZ|DE|DK|EE|EL|ES|FI|FR|GB|HR|HU|IE|IT|LT|LU|LV|MT|NL|PL|PT|RO|SE|SI|SK|XI)[\dA-Z+*]{2,12}$/u;
const isOfIssuer = /^T\d{13}$/u;
const isOfCompany = /^\d{14}$/u;
const isOfPerson = /^\d{11}$/u;

/** What a tax number is called depends on where it is from. Brazil has names of its own, which are not translated. */
const taxIdOf = ({ country, taxId }: Party, { messages: { document } }: Wording): string => {
  const plain = String.replace(/[^\dA-Z+*]/gu, "")(taxId);
  if (country === "BR" && isOfCompany.test(plain)) return `CNPJ: ${taxId}`;
  if (country === "BR" && isOfPerson.test(plain)) return `CPF: ${taxId}`;
  const kind = country === "JP" && isOfIssuer.test(plain) ? "registration" : isForVat.test(plain) ? "vat" : "other";
  return document.taxId[kind](taxId);
};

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
  wording,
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
      ...(party.taxId === "" ? [] : [taxIdOf(party, wording)]),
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

/** The lines below the items, from the net amount to the sum to pay. */
const sumsOf = (
  { currency, lines, policy }: { currency: Currency; lines: ReadonlyArray<Tax.Line>; policy: Tax.Policy },
  { format, messages: { document } }: Wording,
): Sheet["sums"] => {
  const money = (amount: Amount.Amount) => format.money({ amount, currency });
  const { subtotal, total } = Tax.compute(policy, lines);
  const taxes = Array.map(Tax.charges(policy, lines), ({ amount, base, name, rate }) => ({
    label: (policy.inclusive ? document.taxIncluded : document.tax)(name, format.rate(rate), money(base)),
    value: money(amount),
    isTotal: false,
  }));
  const sum = { value: money(total), isTotal: true };
  if (Array.isReadonlyArrayEmpty(taxes)) return [{ label: document.total, ...sum }];
  return policy.inclusive
    ? [{ label: document.gross, ...sum }, ...taxes]
    : [{ label: document.net, value: money(subtotal), isTotal: false }, ...taxes, { label: document.gross, ...sum }];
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
  const { buyer, credit, language, notes, paid, paidAt, seller, status } = invoice;
  const currency = customer.money;
  const wording = wordingFor({ language, region: buyer.country, timeZone: null }, settings);
  const { format, messages } = wording;
  const { document } = messages;
  const money = (amount: Amount.Amount) => format.money({ amount, currency });
  const dayOf = (instant: DateTime.Utc) =>
    format.day(CalendarDate.ofInstant(DateTime.setZone(instant, settings.timeZone)));
  const row = (label: string, amount: Amount.Amount) =>
    amount === 0 ? [] : [{ label, value: money(amount), isTotal: false }];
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
      ...sumsOf({ currency, lines: items, policy: Invoices.policyOf(invoice) }, wording),
      ...row(document.paid, Amount.negate(paid)),
      ...(credit < 0 ? row(document.toCredit, Amount.negate(credit)) : row(document.fromCredit, Amount.negate(credit))),
      // What is left is said as soon as something was paid, and until then it is the total.
      ...((status === "unpaid" || status === "paid") && (paid !== 0 || credit !== 0)
        ? [{ label: document.balance, value: money(balanceOf(invoice)), isTotal: true }]
        : []),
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
              moduleName(gateway, messages),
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
  const { buyer, own, policy, wording } = yield* Quotes.find(id, customerId);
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
    sums: sumsOf({ currency: own.currency, lines: own.lines, policy }, wording),
    payments: null,
    notes: notesOf(own.notes, wording),
  });
});

/** The document of an invoice of the account. */
export const ownInvoicePdf = (id: InvoiceId) => Effect.flatMap(Account, ({ customer }) => invoicePdf(id, customer.id));

/** The document of a quote that the account has received. */
export const ownQuotePdf = (id: QuoteId) => Effect.flatMap(Account, ({ customer }) => quotePdf(id, customer.id));

/** Sends the document of an invoice or a quote with the messages about it. */
export const enclosures = Layer.effect(
  Enclosures,
  Effect.gen(function* () {
    const services = yield* Effect.context<Database | Printer>();
    const one = (pdf: ReturnType<typeof invoicePdf | typeof quotePdf>) =>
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
        }),
        Match.orElse(() => Effect.succeed([])),
      );
  }),
);
