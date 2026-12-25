/**
 * Unpaid invoices that are left alone for now: a payment for them is under
 * way or promised, or somebody else collects them. An invoice that is paid or
 * withdrawn is on hold no more.
 */
import { eq } from "drizzle-orm";
import { Context, Effect, Predicate } from "effect";

import * as CalendarDate from "#domain/CalendarDate";
import { type Hold, type HoldInput, usualWait, waitsUntil } from "#domain/Hold";
import type { InvoiceId } from "#domain/Ids";
import type { GatewayName } from "#domain/Modules";
import type { FailureCause } from "#domain/Payments";

import { Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Ledger from "./Ledger.ts";
import { accountMoney, auditAccount, Office } from "./Operation.ts";

/**
 * Those on hold that will not be any more when something is done. There are some only for whoever asks what the daily work
 * does on a later day, as nobody has released them yet.
 */
export const Released = Context.Reference<ReadonlyArray<InvoiceId>>("wsctl/server/Holds/Released", {
  defaultValue: () => [],
});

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

/** Leaves an unpaid invoice alone until the day on which its customer wants to pay it. */
export const promise = Effect.fn("Holds.promise")(function* (
  invoice: Ledger.Invoice,
  until: CalendarDate.CalendarDate,
) {
  const { today } = yield* Office;
  if (until < today) return yield* Ledger.refuse("due_too_early");
  return yield* hold(invoice, { _tag: "Promise", until });
});

/** Leaves an invoice alone until the day on which the money must be there that its customer says they have sent. */
export const expect = Effect.fn("Holds.expect")(function* (
  invoice: Ledger.Invoice,
  { gateway, until }: { readonly gateway: GatewayName; readonly until: CalendarDate.CalendarDate },
) {
  const writer = yield* Writer;
  const transferUntil = invoice.transferUntil ?? until;
  yield* writer.update(tables.invoices).set({ transferUntil }).where(eq(tables.invoices.id, invoice.id));
  yield* hold(invoice, { _tag: "Transfer", gateway, until });
});

/** Leaves an invoice alone until the day before the one on which its customer wants it to be charged. */
export const postpone = Effect.fn("Holds.postpone")(function* (invoice: Ledger.Invoice, on: CalendarDate.CalendarDate) {
  yield* hold(invoice, { _tag: "Postponed", until: CalendarDate.addDays(on, -1) });
});

/** Leaves an invoice alone for some days, in which staff look into what its customer says is wrong with it. */
export const question = Effect.fn("Holds.question")(function* (
  invoice: Ledger.Invoice,
  until: CalendarDate.CalendarDate,
) {
  yield* hold(invoice, { _tag: "Objection", until });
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

/**
 * Waits for a payment of which a processor told that it takes some days.
 * What it told before counts once, and a payment that has begun takes the
 * place of one that the customer has only spoken of. Answers whether it is news.
 */
export const wait = Effect.fn("Holds.wait")(function* (id: InvoiceId, { gateway, reference }: Named) {
  const { today } = yield* Office;
  const invoice = yield* Ledger.invoiceOf(id);
  const isOver = invoice.status !== "unpaid" || (yield* Ledger.isKnown(gateway, reference));
  if (isOver || invoice.hold?._tag === "Payment" || invoice.hold?._tag === "Collections") return false;
  yield* hold(invoice, { _tag: "Payment", gateway, reference, until: CalendarDate.addDays(today, usualWait) });
  return true;
});

/** Why a payment did not go through: in the words of its processor, and as whoever pays is told it. */
export interface Why {
  readonly reason: string;
  readonly cause: FailureCause | null;
}

/**
 * Stops waiting for a payment that did not go through. Answers whether
 * somebody has waited. Otherwise it was tried on the page of the processor,
 * where the customer has read it already.
 */
export const fail = Effect.fn("Holds.fail")(function* (id: InvoiceId, { gateway, reference }: Named, why: Why) {
  const invoice = yield* Ledger.invoiceOf(id);
  const { hold: held } = invoice;
  if (held?._tag !== "Payment" || held.gateway !== gateway || held.reference !== reference) return false;
  yield* set(invoice, null);
  const amount = yield* accountMoney(Ledger.balanceOf(invoice));
  yield* auditAccount({ _tag: "ChargeFailed", ...Ledger.reference(invoice), gateway, method: "", amount, ...why });
  return true;
});

/** Stops waiting on the day after the last one. Whatever should have arrived by then did not. */
export const lapse = Effect.fn("Holds.lapse")(function* (id: InvoiceId) {
  const { today } = yield* Office;
  const invoice = yield* Ledger.invoiceOf(id);
  const until = waitsUntil(invoice.hold);
  if (Predicate.isNull(until) || until >= today) return;
  yield* set(invoice, null);
  // Nobody has said that money comes before a charge that was moved, or while staff look into an objection.
  const isMissing = invoice.hold?._tag !== "Postponed" && invoice.hold?._tag !== "Objection";
  yield* auditAccount({ _tag: isMissing ? "PaymentMissing" : "InvoiceReleased", ...Ledger.reference(invoice) });
});

/** Refuses what would end an invoice without anybody noticing for which money comes, or which somebody else collects. */
export const refuseHeld = ({ hold: held }: Pick<Ledger.Invoice, "hold">) =>
  held === null || held._tag === "Postponed" || held._tag === "Objection"
    ? Effect.void
    : Ledger.refuse("invoice_on_hold");
