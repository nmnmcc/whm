/**
 * The electronic invoices of the operator: the description of each document, made when it is issued from the rules of
 * the operator and from what the account receives, and the files that are written from it.
 */
import { Array, Effect, Predicate, Result, String } from "effect";

import type { Whereabouts } from "#domain/Address";
import * as Amount from "#domain/Amount";
import type { CalendarDate } from "#domain/CalendarDate";
import type { Printed } from "#domain/CustomFields";
import {
  type BuyerSource,
  describe,
  type Description,
  type Format,
  postalOf,
  type Receiving,
  type SellerSource,
  type Source,
  type Syntax,
} from "#domain/Electronic";
import { Refused } from "#domain/Errors";
import type { CorrectionId, InvoiceId } from "#domain/Ids";
import { areaOf } from "#domain/Places";
import { companyAccount, type Settings } from "#domain/Settings";
import type * as Tax from "#domain/Tax";
import { printedText, shownText } from "#localization/Shown";
import { shown } from "#localization/Sums";

import { Writer } from "./database/Database.ts";
import { deliveries, deliverySteps } from "./database/schema/index.ts";
import { cii } from "./documents/Cii.ts";
import { ubl } from "./documents/Ubl.ts";
import type { Payer } from "./Issuing.ts";
import { deliver } from "./Jobs.ts";
import type { Invoice } from "./Ledger.ts";
import { Account, first, known, Office } from "./Operation.ts";
import { placeOf } from "./Places.ts";
import { Registry } from "./plugins/Registry.ts";
import { wordingFor } from "./Wording.ts";

/** What an account receives of its documents: what it chose, or else what the operator sends everyone. */
export const formatOf = (receiving: Receiving, { invoiceFormat }: Pick<Settings, "invoiceFormat">): Format =>
  receiving.format ?? invoiceFormat;

const nothingElse = { locality: "", district: "", postcode: "", sortingCode: "", lines: [] };

/** An address as a document has it, with its area by its name as in its lines. No more than the country may be known. */
const placed = (where: Whereabouts) => {
  const address = { ...nothingElse, ...where };
  return postalOf({ ...address, area: areaOf(address, placeOf(address.country)) });
};

export const sellerOf = (settings: Settings): SellerSource => ({
  name: settings.companyName,
  taxId: settings.companyTaxId,
  registration: settings.companyRegistration,
  address: settings.companyAddress === null ? null : placed(settings.companyAddress),
  contact: { name: settings.invoiceContact, phone: settings.invoicePhone ?? "", email: settings.companyEmail ?? "" },
  peppolId: settings.peppolId,
});

const buyerOf = ({ address, company, name, taxId }: Payer, email: string, receiving: Receiving): BuyerSource => ({
  name: company === "" ? name : company,
  taxId,
  address: address === null ? null : placed(address),
  email,
  peppolId: receiving.peppolId,
  leitwegId: receiving.leitwegId,
  reference: receiving.reference,
});

/** A line as a document has it, with the days that it pays for, up to the end. */
export interface Line {
  readonly description: string;
  readonly amount: Amount.Amount;
  readonly taxable: boolean;
  readonly fields: ReadonlyArray<Printed>;
  readonly period: { readonly start: CalendarDate; readonly end: CalendarDate } | null;
}

/** The days that an item of an invoice pays for, if it says. */
export const periodOf = ({
  periodEnd,
  periodStart,
}: Pick<Invoice["items"][number], "periodEnd" | "periodStart">): Line["period"] =>
  periodStart === null || periodEnd === null ? null : { start: periodStart, end: periodEnd };

/** What a document says beyond the invoice that it is, or that it corrects. */
interface Document extends Pick<Source, "dueOn" | "issuedOn" | "kind" | "note" | "number" | "paid" | "preceding"> {
  readonly lines: ReadonlyArray<Line>;
  readonly totals: Tax.Totals;
}

/** The invoice whose taxes, language, way to pay and fields of the customer a document has. */
type Billed = Pick<Invoice, "fields" | "gateway" | "groupsLines" | "language" | "purchaseOrder">;

/**
 * The description of a document, or the rule that it would break. For an account that receives the PDF alone, there is
 * none then, and nothing is refused: its customer never wanted one.
 */
const described = Effect.fnUntraced(function* (
  format: Format,
  invoice: Billed,
  policy: Tax.Policy,
  payer: Payer,
  document: Document,
) {
  const { currency, customer } = yield* Account;
  const { settings } = yield* Office;
  const wording = wordingFor(
    { language: invoice.language, region: payer.address?.country ?? null, timeZone: null },
    settings,
  );
  const gateway = invoice.gateway ?? customer.gateway;
  // A way whose plugin is gone is named by nothing that the standard knows.
  const means = gateway === null ? null : ((yield* Registry).gateway.get(gateway)?.nature.means ?? null);
  const source: Source = {
    ...document,
    format,
    // The standard has no place for what else is known of a buyer, and Peppol takes a single note.
    note: Array.join(
      Array.filter(
        [document.note, ...Array.map(invoice.fields, (field) => printedText(wording, field))],
        String.isNonEmpty,
      ),
      "\n",
    ),
    currency: { code: currency.code, decimals: currency.decimals },
    purchaseOrder: invoice.purchaseOrder,
    seller: sellerOf(settings),
    buyer: buyerOf(payer, customer.email, customer.receiving),
    payment: { means, account: companyAccount(settings) },
    policy,
    taxName: wording.translate(policy.tax1.name),
    untaxed: { category: settings.untaxedCategory, reason: wording.translate(settings.untaxedReason) },
    lines: Array.map(shown(invoice, document.lines, wording), ({ fields, ...line }) => ({
      ...line,
      attributes: Array.map(fields, ({ name, value }) => ({
        name: wording.translate(name),
        value: shownText(wording, value),
      })),
    })),
  };
  return yield* Result.match(describe(source), {
    onFailure: (rule) => (format === "pdf" ? Effect.succeed(null) : Effect.fail(new Refused({ rule }))),
    onSuccess: Effect.succeed,
  });
});

/**
 * The description of an invoice that is issued now, if it can have one. What it holds already, as a proforma that was
 * paid does, was paid before. It is refused if it would break a rule.
 */
export const ofInvoice = Effect.fn("Electronic.ofInvoice")(function* (
  invoice: Invoice,
  policy: Tax.Policy,
  payer: Payer,
  {
    dueOn,
    issuedOn,
    number,
  }: { readonly number: string; readonly issuedOn: CalendarDate; readonly dueOn: CalendarDate },
) {
  const { customer } = yield* Account;
  const { settings } = yield* Office;
  return yield* described(formatOf(customer.receiving, settings), invoice, policy, payer, {
    kind: "invoice",
    number,
    issuedOn,
    dueOn,
    note: invoice.notes,
    preceding: null,
    lines: Array.map(
      Array.filter(invoice.items, ({ correctionId }) => Predicate.isNull(correctionId)),
      (item) => ({
        ...item,
        period: periodOf(item),
      }),
    ),
    totals: invoice,
    paid: Amount.max(Amount.zero, Amount.min(invoice.total, Amount.sum(invoice.paid, invoice.credit))),
  });
});

/**
 * The description of a credit note or a debit note, if its invoice has one. It names the parties as the invoice does,
 * as its document does, and is refused if it would break a rule as it stands today.
 */
export const ofCorrection = Effect.fn("Electronic.ofCorrection")(function* (
  invoice: Invoice,
  policy: Tax.Policy,
  payer: Payer,
  document: Omit<Document, "paid" | "preceding">,
) {
  const { electronic } = invoice;
  if (electronic === null) return null;
  const description = yield* described(electronic.format, invoice, policy, payer, {
    ...document,
    preceding: { number: electronic.number, issuedOn: electronic.issuedOn },
    paid: Amount.zero,
  });
  if (description === null) return null;
  return {
    ...description,
    seller: electronic.seller,
    buyer: electronic.buyer,
    buyerReference: electronic.buyerReference,
  } satisfies Description;
});

/** A description as a file of a syntax, and what it is called. */
export const fileOf = (description: Description, syntax: Syntax, name: string) => ({
  name: `${name}.xml`,
  type: "application/xml",
  content: new TextEncoder().encode(syntax === "ubl" ? ubl(description) : cii(description)),
});

/** Has a document delivered through Peppol if it is described for that, in the transaction that issues it. */
export const orderDelivery = Effect.fn("Electronic.orderDelivery")(function* (
  description: Description | null,
  invoiceId: InvoiceId,
  correctionId: CorrectionId | null,
) {
  if (description?.format !== "peppol") return;
  const writer = yield* Writer;
  const { now } = yield* Office;
  const { id } = yield* known(
    first(
      writer.insert(deliveries).values({ invoiceId, correctionId, state: "waiting" }).returning({ id: deliveries.id }),
    ),
  );
  yield* writer.insert(deliverySteps).values({ deliveryId: id, state: "waiting", detail: null, at: now });
  yield* deliver(id, invoiceId);
});
