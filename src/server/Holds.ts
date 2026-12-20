/**
 * Unpaid invoices that are left alone for now: a payment for them is under
 * way, or somebody else collects them. An invoice that is paid or withdrawn
 * is on hold no more.
 */
import { eq } from "drizzle-orm";
import { Effect, Predicate } from "effect";

import * as CalendarDate from "#domain/CalendarDate";
import { type Hold, type HoldInput, isPaying, usualWait } from "#domain/Hold";
import type { InvoiceId } from "#domain/Ids";

import { Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { mailCustomer } from "./Jobs.ts";
import * as Ledger from "./Ledger.ts";
import { auditAccount, Office } from "./Operation.ts";

const set = Effect.fnUntraced(function* ({ id }: Pick<Ledger.Invoice, "id">, hold: Hold | null) {
  const writer = yield* Writer;
  yield* writer.update(tables.invoices).set({ hold }).where(eq(tables.invoices.id, id));
});

const hold = Effect.fnUntraced(function* (invoice: Ledger.Invoice, why: Hold) {
  yield* set(invoice, why);
  yield* auditAccount({ _tag: "InvoiceHeld", ...Ledger.reference(invoice), hold: why._tag });
});

/** Leaves an invoice alone because staff say so. */
export const put = Effect.fn("Holds.put")(function* (id: InvoiceId, input: HoldInput) {
  const { today } = yield* Office;
  const invoice = yield* Ledger.invoiceOf(id);
  if (invoice.status !== "unpaid") return yield* Ledger.refuse("invoice_not_unpaid");
  if (input._tag === "Collections") return yield* hold(invoice, input);
  if (input.until < today) return yield* Ledger.refuse("due_too_early");
  return yield* hold(invoice, { ...input, gateway: null, reference: null });
});

/** Goes on with an invoice as with any other that is unpaid. */
export const release = Effect.fn("Holds.release")(function* (id: InvoiceId) {
  const invoice = yield* Ledger.invoiceOf(id);
  if (Predicate.isNull(invoice.hold)) return;
  yield* set(invoice, null);
  yield* auditAccount({ _tag: "InvoiceReleased", ...Ledger.reference(invoice) });
});

/** A payment as its processor names it. */
export interface Named {
  readonly gateway: string;
  readonly reference: string;
}

/** Waits for a payment of which a processor told that it takes some days. What it told before counts once. */
export const wait = Effect.fn("Holds.wait")(function* (id: InvoiceId, { gateway, reference }: Named) {
  const { today } = yield* Office;
  const invoice = yield* Ledger.invoiceOf(id);
  const isOver = invoice.status !== "unpaid" || (yield* Ledger.isKnown(gateway, reference));
  if (isOver || Predicate.isNotNull(invoice.hold)) return;
  yield* hold(invoice, { _tag: "Payment", gateway, reference, until: CalendarDate.addDays(today, usualWait) });
});

/**
 * Stops waiting for a payment that did not go through, and tells the
 * customer. One that nobody waits for was tried on the page of the processor,
 * where the customer has read it already.
 */
export const fail = Effect.fn("Holds.fail")(function* (id: InvoiceId, { gateway, reference }: Named, reason: string) {
  const invoice = yield* Ledger.invoiceOf(id);
  const { customerId, hold: held } = invoice;
  if (held?._tag !== "Payment" || held.gateway !== gateway || held.reference !== reference) return;
  yield* set(invoice, null);
  yield* auditAccount({ _tag: "ChargeFailed", ...Ledger.reference(invoice), gateway, reason });
  yield* mailCustomer(customerId, { _tag: "PaymentFailed", invoiceId: id });
});

/** Stops waiting for a payment that did not arrive in time. */
export const lapse = Effect.fn("Holds.lapse")(function* (id: InvoiceId) {
  const { today } = yield* Office;
  const invoice = yield* Ledger.invoiceOf(id);
  if (invoice.hold?._tag !== "Payment" || invoice.hold.until >= today) return;
  yield* set(invoice, null);
  yield* auditAccount({ _tag: "PaymentMissing", ...Ledger.reference(invoice) });
});

/** Refuses what would pay an invoice a second time. */
export const refusePaying = ({ hold: held }: Pick<Ledger.Invoice, "hold">) =>
  isPaying(held) ? Ledger.refuse("payment_under_way") : Effect.void;

/** Refuses what would end an invoice that is on hold without anybody noticing. */
export const refuseHeld = ({ hold: held }: Pick<Ledger.Invoice, "hold">) =>
  Predicate.isNull(held) ? Effect.void : Ledger.refuse("invoice_on_hold");
