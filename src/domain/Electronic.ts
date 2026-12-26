/**
 * Electronic invoices: what an invoice, a credit note or a debit note says, as the European standard EN 16931 describes
 * it, apart from the syntax of a file. The files in UBL and in CII are both written from one such description, which is
 * made when the document is issued and kept as it was. One that would break a rule of the standard, or of what the
 * customer receives, is never made: the document is refused instead, with the rule that stands against it. For a
 * customer who receives the PDF alone, it is made for staff where the rules allow it, and nothing is refused for it.
 *
 * The comments name the business terms of the standard, such as BT-1 for the number of an invoice.
 */
import { Array, Option, pipe, Result, Schema, SchemaTransformation, String, Struct } from "effect";

import type { Address } from "./Address.ts";
import * as Amount from "./Amount.ts";
import * as CalendarDate from "./CalendarDate.ts";
import { leavesOne } from "./CheckDigits.ts";
import type { Rule } from "./Errors.ts";
import { LeitwegId } from "./LeitwegId.ts";
import type * as Modules from "./Modules.ts";
import { ParticipantId } from "./Peppol.ts";
import { expects, fitting } from "./Problem.ts";
import * as Rate from "./Rate.ts";
import type * as Tax from "./Tax.ts";
import { read } from "./TaxId.ts";
import { Code, CountryCode, CurrencyCode, OptionalLine } from "./Text.ts";
import type { DocumentKind } from "./Vocabulary.ts";

/**
 * What a customer receives of a document:
 *
 * - `pdf`: the PDF alone. Staff have the description as the standard alone has it.
 * - `facturx`: the PDF with the description inside in CII, as Factur-X and ZUGFeRD specify it.
 * - `xrechnung`: the description as XRechnung, which public buyers in Germany want.
 * - `peppol`: the description as Peppol BIS Billing 3.0, delivered over the Peppol network.
 */
export const Format = Schema.Literals(["pdf", "facturx", "xrechnung", "peppol"]);
export type Format = typeof Format.Type;

/** Whether a customer has an e-invoice of a document. Those of an account that receives the PDF alone are for staff. */
export const isReceived = (einvoice: Format | null): boolean => einvoice !== null && einvoice !== "pdf";

/** What accounts can choose. Peppol sends from a Peppol ID of the operator, which it needs first. */
export const offeredFormats = ({ peppolId }: { readonly peppolId: ParticipantId | null }): ReadonlyArray<Format> =>
  peppolId === null ? Format.pick(["pdf", "facturx", "xrechnung"]).literals : Format.literals;

const standardAlone = { customization: "urn:cen.eu:en16931:2017", process: "" };

/**
 * BT-24, the specification that a description follows, and BT-23, the process in which it is sent. Factur-X follows the
 * standard alone, as the description does that only staff have.
 */
export const identifiers: Readonly<Record<Format, { readonly customization: string; readonly process: string }>> = {
  pdf: standardAlone,
  facturx: standardAlone,
  xrechnung: {
    customization: "urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0",
    process: "urn:fdc:peppol.eu:2017:poacc:billing:01:1.0",
  },
  peppol: {
    customization: "urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0",
    process: "urn:fdc:peppol.eu:2017:poacc:billing:01:1.0",
  },
};

/** The two syntaxes of EN 16931: UBL 2.1 of OASIS, and the Cross Industry Invoice of UN/CEFACT. */
export const Syntax = Schema.Literals(["ubl", "cii"]);
export type Syntax = typeof Syntax.Type;

interface Named {
  readonly format: Format | null;
  readonly leitwegId: LeitwegId | null;
  readonly reference: string;
  readonly peppolId: ParticipantId | null;
}

/**
 * Peppol delivers to a participant, and its rules and those of XRechnung want a reference of the buyer. A missing
 * Peppol ID is told at the format, as it has no field until somebody enters one.
 */
const isNamedFor = ({ format, peppolId }: Named): boolean => format !== "peppol" || peppolId !== null;
const isReferencedFor = ({ format, leitwegId, reference }: Named): boolean =>
  (format !== "xrechnung" && format !== "peppol") || leitwegId !== null || reference !== "";

/**
 * What an account receives, and what electronic documents for it name. Without a format of its own, it receives what
 * the operator sends everyone.
 */
export const Receiving = Schema.Struct({
  format: Schema.NullOr(Format),
  /** BT-10 for public buyers in Germany, and BT-49 where they have no Peppol ID. */
  leitwegId: Schema.NullOr(LeitwegId),
  /** BT-10 for all others, which the buyer gives to tell where an invoice goes. */
  reference: OptionalLine,
  /** BT-49, where documents for it are sent through Peppol. */
  peppolId: Schema.NullOr(ParticipantId),
}).check(fitting("format", "peppol_id", isNamedFor), fitting("reference", "buyer_reference", isReferencedFor));
export type Receiving = typeof Receiving.Type;

/** What an account receives before anybody chooses. */
export const receivesAsUsual: Receiving = { format: null, leitwegId: null, reference: "", peppolId: null };

/**
 * The categories of value added tax (UNCL 5305) that a line can have here: standard rated, zero rated, exempt, reverse
 * charge, and not subject to the tax.
 */
export const Category = Schema.Literals(["S", "Z", "E", "AE", "O"]);
export type Category = typeof Category.Type;

/** What the operator says of what is not taxed, which only they can know. */
export const Untaxed = Category.pick(["E", "Z", "O"]);
export type Untaxed = typeof Untaxed.Type;

/** Codes that banks read without spaces and in capitals. */
const bankCode = Code.pipe(
  Schema.decode(
    SchemaTransformation.transform<string, string>({
      decode: (text) => String.toUpperCase(String.replace(/\s+/gu, "")(text)),
      encode: (text) => text,
    }),
  ),
);

/** The number of a bank account, such as an IBAN. */
export const BankAccount = bankCode.check(Schema.isMaxLength(34));

/** The code of a bank, which SWIFT gives it. */
export const Bic = bankCode.check(Schema.isPattern(/^(?:[A-Z0-9]{8}(?:[A-Z0-9]{3})?)?$/u, expects("bic")));

/** Whether an account number is an IBAN, with right check digits. */
export const isIban = (account: string): boolean =>
  /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/u.test(account) &&
  leavesOne(`${String.slice(4)(account)}${String.slice(0, 4)(account)}`);

/** BG-5 and BG-8. */
export const PostalAddress = Schema.Struct({
  /** BT-35, BT-36 and BT-162. */
  lines: Schema.Array(Schema.String),
  /** BT-37. */
  city: Schema.String,
  /** BT-38. */
  postcode: Schema.String,
  /** BT-39. */
  subdivision: Schema.String,
  /** BT-40. */
  country: CountryCode,
});
export type PostalAddress = typeof PostalAddress.Type;

/** An address as the standard divides it, which has room for three lines. */
export const postalOf = ({ area, country, district, lines, locality, postcode }: Address): PostalAddress => ({
  lines: Array.take(Array.filter([...lines, district], String.isNonEmpty), 3),
  city: locality,
  postcode,
  subdivision: area,
  country,
});

/** BT-34 and BT-49: where a party receives documents, by a scheme of the list of the EAS. */
export const Endpoint = Schema.Struct({ scheme: Schema.String, value: Schema.String });
export type Endpoint = typeof Endpoint.Type;

/** BG-4. Texts that are not known are empty. */
export const Seller = Schema.Struct({
  /** BT-27. */
  name: Schema.String,
  /** BT-30. */
  registration: Schema.String,
  /** BT-31. */
  vatId: Schema.String,
  /** BT-32. */
  taxNumber: Schema.String,
  /** BG-5, which is not known without the country. */
  address: Schema.NullOr(PostalAddress),
  /** BG-6: BT-41, BT-42 and BT-43. */
  contact: Schema.Struct({ name: Schema.String, phone: Schema.String, email: Schema.String }),
  /** BT-34. */
  endpoint: Schema.NullOr(Endpoint),
});
export type Seller = typeof Seller.Type;

/** BG-7. */
export const Buyer = Schema.Struct({
  /** BT-44. */
  name: Schema.String,
  /** BT-48. */
  vatId: Schema.String,
  /** BG-8. */
  address: Schema.NullOr(PostalAddress),
  /** BT-49. */
  endpoint: Schema.NullOr(Endpoint),
});
export type Buyer = typeof Buyer.Type;

/**
 * BT-81, from UNCL 4461: a credit transfer, a SEPA credit transfer, an online payment service, or none that is
 * defined, as for what a credit note gives back.
 */
export const Means = Schema.Literals(["1", "30", "58", "68"]);
export type Means = typeof Means.Type;

/** BG-17 with BT-84, BT-86 and BT-85: an account, the code of its bank if it is known, and whose it is. */
export const BankDetails = Schema.Struct({ id: Schema.String, bic: Schema.String, name: Schema.String });
export type BankDetails = typeof BankDetails.Type;

/** BG-16. */
export const Payment = Schema.Struct({
  means: Means,
  /** BT-83, by which the payment is matched with the document. */
  reference: Schema.String,
  /** For a credit transfer. */
  account: Schema.NullOr(BankDetails),
});
export type Payment = typeof Payment.Type;

/** BG-25. Each line is one of something; what is taken off is minus one of it, as no price is below zero. */
export const Line = Schema.Struct({
  /** BT-153. */
  name: Schema.String,
  /** BT-129, of the unit C62, which counts pieces. */
  quantity: Schema.Literals([1, -1]),
  /** BT-131, and the price BT-146 without its sign. */
  net: Amount.Amount,
  /** BT-151 and BT-152. */
  category: Category,
  rate: Rate.Rate,
  /** BG-32: what else is known of it, by the names BT-160 and with the values BT-161. */
  attributes: Schema.Array(Schema.Struct({ name: Schema.String, value: Schema.String })),
  /** BG-26: the first and the last day that a line pays for. */
  period: Schema.NullOr(Schema.Struct({ start: CalendarDate.CalendarDate, end: CalendarDate.CalendarDate })),
});
export type Line = typeof Line.Type;

/** BG-23: what is taxed in one category, and the tax. */
export const Subtotal = Schema.Struct({
  category: Category,
  /** BT-119. */
  rate: Rate.Rate,
  /** BT-116. */
  taxable: Amount.Amount,
  /** BT-117. */
  tax: Amount.Amount,
  /** BT-120 and BT-121, empty where none is needed. */
  reason: Schema.String,
  reasonCode: Schema.String,
});
export type Subtotal = typeof Subtotal.Type;

/** BT-3, from UNCL 1001: a commercial invoice, a credit note or a debit note. */
export const TypeCode = Schema.Literals(["380", "381", "383"]);
export type TypeCode = typeof TypeCode.Type;

const typeCodes: Readonly<Record<Exclude<DocumentKind, "proforma">, TypeCode>> = {
  invoice: "380",
  credit_note: "381",
  debit_note: "383",
};

export const Description = Schema.Struct({
  format: Format,
  type: TypeCode,
  /** BT-1. */
  number: Schema.String,
  /** BT-2. */
  issuedOn: CalendarDate.CalendarDate,
  /** BT-9. */
  dueOn: Schema.NullOr(CalendarDate.CalendarDate),
  /** BT-5. Amounts are in its minor unit, of which there are at most a hundred. */
  currency: CurrencyCode,
  decimals: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 2 })),
  /** BT-10. */
  buyerReference: Schema.String,
  /** BT-13. */
  purchaseOrder: Schema.String,
  /** BT-22. */
  note: Schema.String,
  /** BG-3: the invoice that a credit note or a debit note corrects. */
  preceding: Schema.NullOr(Schema.Struct({ number: Schema.String, issuedOn: CalendarDate.CalendarDate })),
  seller: Seller,
  buyer: Buyer,
  payment: Schema.NullOr(Payment),
  lines: Schema.Array(Line).check(Schema.isMinLength(1)),
  subtotals: Schema.Array(Subtotal),
  /** BT-113. */
  paid: Amount.Amount,
});
export type Description = typeof Description.Type;

/** BT-106, and BT-109 as well, as there are no allowances and charges for the whole document. */
export const netOf = ({ lines }: Pick<Description, "lines">): Amount.Amount =>
  Amount.sumAll(Array.map(lines, Struct.get("net")));

/** BT-110. */
export const taxOf = ({ subtotals }: Pick<Description, "subtotals">): Amount.Amount =>
  Amount.sumAll(Array.map(subtotals, Struct.get("tax")));

/** BT-112. */
export const grossOf = (description: Pick<Description, "lines" | "subtotals">): Amount.Amount =>
  Amount.sum(netOf(description), taxOf(description));

/** BT-115. */
export const dueOf = (description: Pick<Description, "lines" | "paid" | "subtotals">): Amount.Amount =>
  Amount.subtract(grossOf(description), description.paid);

/** The operator, as the settings name them. */
export interface SellerSource {
  readonly name: string;
  readonly taxId: string;
  readonly registration: string;
  readonly address: PostalAddress | null;
  readonly contact: Seller["contact"];
  readonly peppolId: ParticipantId | null;
}

/** Whoever pays, with what their account says about electronic invoices. */
export interface BuyerSource {
  readonly name: string;
  readonly taxId: string;
  readonly address: PostalAddress | null;
  readonly email: string;
  readonly peppolId: ParticipantId | null;
  readonly leitwegId: LeitwegId | null;
  readonly reference: string;
}

/** Everything that a description is made from, in the language of the document. */
export interface Source {
  readonly format: Format;
  readonly kind: Exclude<DocumentKind, "proforma">;
  readonly number: string;
  readonly issuedOn: CalendarDate.CalendarDate;
  readonly dueOn: CalendarDate.CalendarDate | null;
  readonly currency: { readonly code: CurrencyCode; readonly decimals: number };
  readonly note: string;
  /** The number of the customer's own order. */
  readonly purchaseOrder: string;
  readonly preceding: Description["preceding"];
  readonly seller: SellerSource;
  readonly buyer: BuyerSource;
  /** How the customer pays by the way that they chose, if they did, and the account of the operator for transfers. */
  readonly payment: { readonly means: Modules.Means | null; readonly account: BankDetails | null };
  readonly policy: Tax.Policy;
  /** What the first tax of the policy is called, such as the words for a reverse charge. */
  readonly taxName: string;
  readonly untaxed: { readonly category: Untaxed | null; readonly reason: string };
  readonly lines: ReadonlyArray<{
    readonly description: string;
    readonly amount: Amount.Amount;
    readonly taxable: boolean;
    readonly attributes: Line["attributes"];
    /** The days that a line pays for, up to the end, which is not among them. */
    readonly period: { readonly start: CalendarDate.CalendarDate; readonly end: CalendarDate.CalendarDate } | null;
  }>;
  readonly totals: Tax.Totals;
  readonly paid: Amount.Amount;
}

/** Peppol knows no addresses of e-mail, which the list of the EAS has for everyone else. */
const mailbox = (format: Format, address: string): Endpoint | null =>
  format === "xrechnung" && address !== "" ? { scheme: "EM", value: address } : null;

/**
 * How the customer pays: by transfer to the account of the operator if that is their way or they have none, through
 * the service that they chose, or in a way that the standard has no word for.
 */
const paymentOf = (
  { account, means }: Source["payment"],
  currency: CurrencyCode,
  reference: string,
): Payment | null => {
  // Whoever pays through a provider, by card, by their account there or by a debit, pays on its pages.
  if (means !== null && means !== "transfer") return { means: "68", reference, account: null };
  return account === null
    ? null
    : { means: currency === "EUR" && isIban(account.id) ? "58" : "30", reference, account };
};

/** Where the operator receives documents, if they do. */
const sellerEndpoint = (format: Format, { contact, peppolId }: SellerSource): Endpoint | null =>
  peppolId ?? mailbox(format, contact.email);

/** A Leitweg-ID is where a public buyer in Germany receives, but through Peppol only if it is their participant ID. */
const buyerEndpoint = (format: Format, { email, leitwegId, peppolId }: BuyerSource): Endpoint | null =>
  peppolId ??
  (format === "peppol" ? null : leitwegId === null ? mailbox(format, email) : { scheme: "0204", value: leitwegId });

/** BR-CO-17: the tax of a category may differ from its rate by less than one unit of the currency. */
const agrees =
  (decimals: number) =>
  ({ rate, tax, taxable }: Subtotal): boolean =>
    rate === 0
      ? tax === 0
      : Math.abs(Rate.of(Amount.Amount.make(Math.abs(taxable)), rate) - Math.abs(tax)) < 10 ** decimals;

const has = (description: Description, category: Category): boolean =>
  Array.some(description.subtotals, (subtotal) => subtotal.category === category);

const isKnown = (address: PostalAddress | null): boolean =>
  address !== null && address.city !== "" && address.postcode !== "";

const isWithoutTaxId = ({ taxNumber, vatId }: Seller): boolean => vatId === "" && taxNumber === "";

/** What the rules want to know of the operator, by the name that it has among their settings. */
export const SellerFact = Schema.Literals([
  "companyAddress",
  "companyTaxId",
  "invoiceContact",
  "invoicePhone",
  "companyEmail",
  "bankAccount",
  "peppolId",
  "untaxedCategory",
]);
export type SellerFact = typeof SellerFact.Type;

/** A rule that only the operator can break, and what is missing then. */
interface OfSeller {
  readonly rule: Rule;
  readonly fact: SellerFact;
  readonly lacks: (seller: Seller) => boolean;
}
const asRule = ({ lacks, rule }: OfSeller) => [rule, ({ seller }: Description) => lacks(seller)] as const;

/** Those of EN 16931. */
const standardOfSeller: ReadonlyArray<OfSeller> = [
  // BR-08, BR-09.
  { rule: "einvoice_seller_address", fact: "companyAddress", lacks: ({ address }) => address === null },
  // BR-CO-26.
  {
    rule: "einvoice_seller_identity",
    fact: "companyTaxId",
    lacks: ({ registration, vatId }) => vatId === "" && registration === "",
  },
];

/** What the specification of each format adds. */
const ofSeller: Readonly<Record<Format, ReadonlyArray<OfSeller>>> = {
  pdf: [],
  facturx: [],
  xrechnung: [
    // BR-DE-3, BR-DE-4.
    { rule: "einvoice_seller_address", fact: "companyAddress", lacks: ({ address }) => !isKnown(address) },
    // BR-DE-2, BR-DE-5, BR-DE-6, BR-DE-7.
    { rule: "einvoice_seller_contact", fact: "invoiceContact", lacks: ({ contact }) => contact.name === "" },
    { rule: "einvoice_seller_contact", fact: "invoicePhone", lacks: ({ contact }) => contact.phone === "" },
    { rule: "einvoice_seller_contact", fact: "companyEmail", lacks: ({ contact }) => contact.email === "" },
  ],
  // PEPPOL-EN16931-R020.
  peppol: [{ rule: "einvoice_seller_peppol", fact: "peppolId", lacks: ({ endpoint }) => endpoint === null }],
};

/** The rules of EN 16931 that what wsctl knows can break, in the order in which the operator would mend them. */
const standard: ReadonlyArray<readonly [Rule, (description: Description) => boolean]> = [
  // BR-O-11. The numbers of the seller, which the other rules want, are left out for it.
  ["einvoice_untaxed_mixed", (description) => has(description, "O") && description.subtotals.length > 1],
  ...Array.map(standardOfSeller, asRule),
  // BR-S-02, BR-Z-02, BR-E-02, BR-AE-02.
  [
    "einvoice_seller_tax_id",
    ({ seller, subtotals }) => isWithoutTaxId(seller) && Array.some(subtotals, ({ category }) => category !== "O"),
  ],
  // BR-10, BR-11.
  ["einvoice_buyer_address", ({ buyer }) => buyer.address === null],
  // BR-CO-17.
  ["einvoice_tax_mismatch", ({ decimals, subtotals }) => !Array.every(subtotals, agrees(decimals))],
];

/** What the specification of each format adds besides. */
const specifications: Readonly<Record<Format, ReadonlyArray<readonly [Rule, (description: Description) => boolean]>>> =
  {
    pdf: [],
    facturx: [],
    xrechnung: [
      // BR-DE-8, BR-DE-9.
      ["einvoice_buyer_address", ({ buyer }) => !isKnown(buyer.address)],
      // BR-DE-15.
      ["einvoice_buyer_reference", ({ buyerReference }) => buyerReference === ""],
      // BR-DE-1.
      ["einvoice_payment", ({ payment }) => payment === null],
    ],
    peppol: [
      // PEPPOL-EN16931-R010.
      ["einvoice_buyer_peppol", ({ buyer }) => buyer.endpoint === null],
      // PEPPOL-EN16931-R003.
      [
        "einvoice_buyer_reference",
        ({ buyerReference, purchaseOrder }) => buyerReference === "" && purchaseOrder === "",
      ],
    ],
  };

type Classified = Source["lines"][number] & { readonly category: Category };

/** The net amounts of the lines: what prices that contain the tax come to without it, in exact sums. */
const netsOf = ({ policy, totals }: Source, lines: ReadonlyArray<Classified>): ReadonlyArray<Amount.Amount> => {
  const amounts = Array.map(lines, Struct.get("amount"));
  if (!policy.inclusive || totals.tax1 === 0) return amounts;
  const taxed = Array.map(
    Array.filter(lines, ({ category }) => category === "S"),
    Struct.get("amount"),
  );
  const gross = Amount.sumAll(taxed);
  const nets = Amount.shares(Amount.subtract(gross, totals.tax1), taxed, gross);
  const [, all] = Array.mapAccum(lines, 0, (next, { amount, category }) =>
    category === "S" ? [next + 1, nets[next] ?? amount] : [next, amount],
  );
  return all;
};

/** What is said of a category without tax: the code of the reason in VATEX, and the reason in words. */
const reasonOf = (category: Category, { taxName, untaxed }: Source): Pick<Subtotal, "reason" | "reasonCode"> => {
  if (category === "AE") return { reason: taxName, reasonCode: "VATEX-EU-AE" };
  if (category === "O") return { reason: untaxed.reason, reasonCode: "VATEX-EU-O" };
  if (category === "E") return { reason: untaxed.reason, reasonCode: "" };
  return { reason: "", reasonCode: "" };
};

const sellerFor = (format: Format, seller: SellerSource, isOutside: boolean): Seller => {
  const vatId = Option.match(read(seller.taxId), { onNone: () => "", onSome: Struct.get("text") });
  return {
    name: seller.name,
    registration: seller.registration,
    // BR-O-02: what is not subject to the tax names no number for it.
    vatId: isOutside ? "" : vatId,
    taxNumber: vatId === "" ? seller.taxId : "",
    address: seller.address,
    contact: seller.contact,
    endpoint: sellerEndpoint(format, seller),
  };
};

/**
 * What is missing of the operator for documents in a format, as far as that can be told before there is one. Nothing
 * is refused for whoever receives the PDF alone.
 */
export const lackingFor = (
  format: Format,
  {
    account,
    seller: source,
    taxes,
    untaxed,
  }: {
    readonly seller: SellerSource;
    readonly account: BankDetails | null;
    /** Whether any tax is charged, and what the operator says of what is not taxed. */
    readonly taxes: boolean;
    readonly untaxed: Untaxed | null;
  },
): ReadonlyArray<SellerFact> => {
  if (format === "pdf") return [];
  const isOutside = !taxes && untaxed === "O";
  const seller = sellerFor(format, source, isOutside);
  return Array.dedupe([
    ...Array.flatMap([...standardOfSeller, ...ofSeller[format]], ({ fact, lacks }) => (lacks(seller) ? [fact] : [])),
    ...(!isOutside && isWithoutTaxId(seller) ? (["companyTaxId"] as const) : []),
    ...(format === "xrechnung" && account === null ? (["bankAccount"] as const) : []),
    ...(!taxes && untaxed === null ? (["untaxedCategory"] as const) : []),
  ]);
};

/**
 * Describes a document as EN 16931 does, or tells the first rule that it would break. Each line is in the category of
 * the tax that wsctl charged on it, and what is not taxed in the one that the operator named.
 */
export const describe = (source: Source): Result.Result<Description, Rule> => {
  const { currency, format, policy, totals } = source;
  if (currency.decimals > 2) return Result.fail("einvoice_currency");
  if (policy.tax2.rate > 0) return Result.fail("einvoice_second_tax");
  const untaxed = source.untaxed.category;
  const categoryOf = ({ taxable }: Source["lines"][number]): Category | null =>
    taxable && policy.reverseCharge ? "AE" : taxable && policy.tax1.rate > 0 ? "S" : untaxed;
  const classified = Array.filterMap(source.lines, (line) =>
    Result.fromNullishOr(categoryOf(line), () => undefined).pipe(Result.map((category) => ({ ...line, category }))),
  );
  if (classified.length < source.lines.length) return Result.fail("einvoice_untaxed_category");
  const lines = Array.zipWith(
    classified,
    netsOf(source, classified),
    ({ attributes, category, description, period }, net): Line => ({
      name: description,
      attributes,
      quantity: net < 0 ? -1 : 1,
      net,
      category,
      rate: category === "S" ? policy.tax1.rate : Rate.zero,
      period:
        period === null || period.end <= period.start ? null : { ...period, end: CalendarDate.addDays(period.end, -1) },
    }),
  );
  const known = Array.map(classified, Struct.get("category"));
  const subtotals = pipe(
    Array.dedupe(known),
    Array.map((category): Subtotal => ({
      category,
      rate: category === "S" ? policy.tax1.rate : Rate.zero,
      taxable: netOf({ lines: Array.filter(lines, (line) => line.category === category) }),
      tax: category === "S" ? totals.tax1 : Amount.zero,
      ...reasonOf(category, source),
    })),
  );
  const isOutside = Array.contains(known, "O");
  const description: Description = {
    format,
    type: typeCodes[source.kind],
    number: source.number,
    issuedOn: source.issuedOn,
    dueOn: source.dueOn,
    currency: currency.code,
    decimals: currency.decimals,
    buyerReference: source.buyer.leitwegId ?? source.buyer.reference,
    purchaseOrder: source.purchaseOrder,
    note: source.note,
    preceding: source.preceding,
    seller: sellerFor(format, source.seller, isOutside),
    buyer: {
      name: source.buyer.name,
      vatId: isOutside ? "" : Option.match(read(source.buyer.taxId), { onNone: () => "", onSome: Struct.get("text") }),
      address: source.buyer.address,
      endpoint: buyerEndpoint(format, source.buyer),
    },
    // What a credit note gives back goes to the account of the customer, or back the way that it came.
    payment:
      source.kind === "credit_note"
        ? { means: "1", reference: "", account: null }
        : paymentOf(source.payment, currency.code, source.number),
    lines,
    subtotals,
    paid: source.paid,
  };
  return pipe(
    [...standard, ...Array.map(ofSeller[format], asRule), ...specifications[format]],
    Array.findFirst(([, isBroken]) => isBroken(description)),
    Option.match({ onNone: () => Result.succeed(description), onSome: ([rule]) => Result.fail(rule) }),
  );
};

/** What stands in the way of documents in a format, and how many customers receive it. */
export const FormatState = Schema.Struct({
  format: Format,
  /** How many accounts that are not closed receive it, by their own choice or as the usual format. */
  customers: Schema.Int,
  /** The rules that say too little for it. Without an access point nothing is sent through Peppol. */
  lacking: Schema.Array(Schema.Literals([...SellerFact.literals, "accessPoint"])),
});
export type FormatState = typeof FormatState.Type;
