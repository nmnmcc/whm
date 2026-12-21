/** How a document becomes final: it gets its number, and names who issues and who pays it as they are then. */
import { eq } from "drizzle-orm";
import { Array, Effect, Predicate, String } from "effect";

import * as CalendarDate from "#domain/CalendarDate";
import type { ContactId, InvoiceId } from "#domain/Ids";
import type { Party } from "#domain/Party";
import type { Prospect } from "#domain/Quotes";
import type { Settings } from "#domain/Settings";

import { Database, type Failure, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Numbers from "./Numbers.ts";
import { Account, known, Office } from "./Operation.ts";
import { addressLines } from "./Places.ts";

/** The operator as a document names them now. */
export const sellerOf = (settings: Settings): Party => ({
  name: settings.companyName,
  company: "",
  taxId: settings.companyTaxId,
  country: settings.companyCountry,
  address: Array.fromIterable(String.linesIterator(settings.companyAddress)),
});

export type Payer = Pick<Prospect, "address" | "company" | "name" | "taxId">;

/** Whoever buys, as a document names them now. */
export const buyerOf = ({ address, company, name, taxId }: Payer): Party => ({
  name,
  company,
  taxId,
  country: address?.country ?? null,
  address: Predicate.isNull(address) ? [] : addressLines(address),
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
  return yield* known(
    read.query.contacts.findFirst({
      where: { id: payerId },
      columns: { address: true, company: true, name: true, taxId: true },
    }),
  );
});

/** Who sells and who buys, as they are now. */
export const parties = Effect.gen(function* () {
  const { customer } = yield* Account;
  const { settings } = yield* Office;
  return { seller: sellerOf(settings), buyer: buyerOf(yield* payerOf(customer)) };
});

interface Open {
  readonly id: InvoiceId;
  readonly dueOn: CalendarDate.CalendarDate;
}

/** Asks for the payment of a proforma, which becomes an invoice when it is paid. */
export const propose = Effect.fn("Issuing.propose")(function* ({ dueOn, id }: Open) {
  const writer = yield* Writer;
  const { today } = yield* Office;
  const number = yield* Numbers.take("proforma");
  yield* writer
    .update(tables.invoices)
    .set({
      ...(yield* parties),
      number,
      proforma: number,
      status: "unpaid",
      issuedOn: today,
      dueOn: CalendarDate.max(dueOn, today),
    })
    .where(eq(tables.invoices.id, id));
  return number;
});

/** Makes a draft or a proforma an invoice of today, which nothing changes any more. */
export const issue = Effect.fn("Issuing.issue")(function* ({ dueOn, id }: Open) {
  const writer = yield* Writer;
  const { today } = yield* Office;
  const number = yield* Numbers.take("invoice");
  const due = CalendarDate.max(dueOn, today);
  yield* writer
    .update(tables.invoices)
    .set({
      ...(yield* parties),
      number,
      status: "unpaid",
      issuedOn: today,
      dueOn: due,
      dueAsIssued: due,
    })
    .where(eq(tables.invoices.id, id));
  return number;
});
