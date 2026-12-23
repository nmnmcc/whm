/** How a document becomes final: it gets its number, and says who issues and who pays it as they are then. */
import { eq } from "drizzle-orm";
import { Array, Effect, Equal, Predicate, Struct } from "effect";

import { contactName } from "#domain/Accounts";
import * as CalendarDate from "#domain/CalendarDate";
import type { ContactId } from "#domain/Ids";
import type { Party } from "#domain/Party";
import type { Prospect } from "#domain/Quotes";
import { companyCountry, type Settings } from "#domain/Settings";
import type * as Tax from "#domain/Tax";

import * as CustomFields from "./CustomFields.ts";
import { Database, type Failure, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Electronic from "./Electronic.ts";
import type { Invoice } from "./Ledger.ts";
import * as Numbers from "./Numbers.ts";
import { Account, known, Office } from "./Operation.ts";
import { companyLines, linesOf } from "./Places.ts";

/** The operator as a document names them now. */
export const sellerOf = (settings: Settings): Party => ({
  name: settings.companyName,
  company: "",
  taxId: settings.companyTaxId,
  country: companyCountry(settings),
  address: companyLines(settings),
});

export type Payer = Pick<Prospect, "address" | "company" | "name" | "taxId">;

/** Whoever buys, as a document names them now. */
export const buyerOf = ({ address, company, name, taxId }: Payer): Party => ({
  name,
  company,
  taxId,
  country: address?.country ?? null,
  address: Predicate.isNull(address) ? [] : linesOf(address),
});

/**
 * Who pays for an account, and owes the taxes of their place: its customer, or the
 * contact to whom invoices are written.
 */
export const payerOf = Effect.fn("Issuing.payerOf")(function* ({
  address,
  company,
  name,
  payerId,
  taxId,
}: Payer & { readonly payerId: ContactId | null }): Effect.fn.Return<Payer, Failure, Database> {
  if (Predicate.isNull(payerId)) return { address, company, name, taxId };
  const { read } = yield* Database;
  const contact = yield* known(read.query.contacts.findFirst({ where: { id: payerId } }));
  return { ...Struct.pick(contact, ["address", "company", "taxId"]), name: contactName(contact) };
});

/** Who pays for the account now. */
const payer = Effect.flatMap(Account, ({ customer }) => payerOf(customer));

/** Who sells and who buys, as they are now. */
export const parties = Effect.gen(function* () {
  const { settings } = yield* Office;
  return { seller: sellerOf(settings), buyer: buyerOf(yield* payer) };
});

/** The service whose custom fields a line prints. Setup fees and discounts beside it do not repeat them. */
const serviceOf = ({ kind, serviceId }: Invoice["items"][number]) => (kind === "service" ? serviceId : null);

/**
 * Writes the custom fields that an invoice prints on it and on its lines for
 * services, as they are now. Like the names of who sells and who buys, they
 * are part of what it says, so that no later answer changes it.
 */
export const fillIn = Effect.fn("Issuing.fillIn")(function* (invoice: Invoice) {
  const writer = yield* Writer;
  const { invoiceItems, invoices } = tables;
  const { ofCustomer, ofService } = yield* CustomFields.printed(
    invoice.customerId,
    Array.filter(Array.dedupe(Array.map(invoice.items, serviceOf)), Predicate.isNotNull),
  );
  if (!Equal.equals(invoice.fields, ofCustomer)) {
    yield* writer.update(invoices).set({ fields: ofCustomer }).where(eq(invoices.id, invoice.id));
  }
  const items = yield* Effect.forEach(
    invoice.items,
    Effect.fnUntraced(function* (item) {
      const serviceId = serviceOf(item);
      const fields = serviceId === null ? [] : ofService(serviceId);
      if (Equal.equals(item.fields, fields)) return item;
      yield* writer.update(invoiceItems).set({ fields }).where(eq(invoiceItems.id, item.id));
      return { ...item, fields };
    }),
  );
  return { ...invoice, fields: ofCustomer, items } satisfies Invoice;
});

/**
 * Asks for the payment of a proforma, which becomes an invoice when it is paid. An invoice that could not be described
 * for its account is refused now, and not when the money has come.
 */
export const propose = Effect.fn("Issuing.propose")(function* (invoice: Invoice, policy: Tax.Policy) {
  const writer = yield* Writer;
  const { settings, today } = yield* Office;
  const number = yield* Numbers.take("proforma");
  const dueOn = CalendarDate.max(invoice.dueOn, today);
  const paying = yield* payer;
  yield* Electronic.ofInvoice(yield* fillIn(invoice), policy, paying, { number, issuedOn: today, dueOn });
  yield* writer
    .update(tables.invoices)
    .set({
      seller: sellerOf(settings),
      buyer: buyerOf(paying),
      number,
      proforma: number,
      status: "unpaid",
      issuedOn: today,
      dueOn,
    })
    .where(eq(tables.invoices.id, invoice.id));
  return number;
});

/** Makes a draft or a proforma an invoice of today, which nothing changes any more, with its description. */
export const issue = Effect.fn("Issuing.issue")(function* (invoice: Invoice, policy: Tax.Policy) {
  const writer = yield* Writer;
  const { settings, today } = yield* Office;
  const number = yield* Numbers.take("invoice");
  const due = CalendarDate.max(invoice.dueOn, today);
  const paying = yield* payer;
  const electronic = yield* Electronic.ofInvoice(yield* fillIn(invoice), policy, paying, {
    number,
    issuedOn: today,
    dueOn: due,
  });
  yield* writer
    .update(tables.invoices)
    .set({
      seller: sellerOf(settings),
      buyer: buyerOf(paying),
      number,
      status: "unpaid",
      issuedOn: today,
      dueOn: due,
      dueAsIssued: due,
      electronic,
      // What an earlier system has only asked for is an invoice of this one.
      past: null,
    })
    .where(eq(tables.invoices.id, invoice.id));
  yield* Electronic.orderDelivery(electronic, invoice.id, null);
  return number;
});
