/**
 * Transfers that customers make by themselves: where the money goes, and that it is on its way, which only they know
 * until staff see it on the account.
 */
import { Array, Effect, Option, Predicate, Struct } from "effect";

import type { BankTransfer } from "#domain/BankTransfers";
import * as CalendarDate from "#domain/CalendarDate";
import { NotFound } from "#domain/Errors";
import type { PayableId } from "#domain/Ids";
import type { GatewayName } from "#domain/Modules";

import * as Holds from "./Holds.ts";
import * as Ledger from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import * as Modules from "./Modules.ts";
import { Account, accountMoney, known, Office } from "./Operation.ts";
import * as Payables from "./Payables.ts";
import * as Payments from "./Payments.ts";

type Invoices = Array.NonEmptyReadonlyArray<Ledger.Invoice>;

/** What is announced already of what is paid with it. */
const announcedOf = Effect.fnUntraced(function* (id: PayableId) {
  const { customer } = yield* Account;
  return Array.filter(yield* Payables.invoicesOf(id, customer.id), ({ hold }) => hold?._tag === "Transfer");
});

/**
 * What the operator says to whoever pays in this way, if nobody but the customer does anything for it. Whoever has
 * announced a transfer can read it again, even if the way is not offered any more.
 */
const instructionsOf = Effect.fnUntraced(function* (id: PayableId, gateway: GatewayName) {
  const { customer } = yield* Account;
  const announced = yield* announcedOf(id);
  if (!Array.some(announced, ({ hold }) => hold?._tag === "Transfer" && hold.gateway === gateway)) {
    yield* Payments.holdTo({ customerId: customer.id, id }, gateway);
  }
  const opened = yield* Modules.gateway(gateway);
  return "instructions" in opened ? opened.instructions : yield* new NotFound();
});

/**
 * The last day on which the money for some invoices is waited for: the first of those that were named before, or else so
 * many days from now as the operator gives. Nothing if that is over, or if the operator waits for none.
 */
const lastDayOf = Effect.fnUntraced(function* (invoices: Invoices) {
  const { settings, today } = yield* Office;
  const { transferDays } = settings;
  if (transferDays === null) return null;
  const fresh = CalendarDate.addDays(today, transferDays);
  const until = Array.reduce(
    Array.map(invoices, ({ transferUntil }) => transferUntil ?? fresh),
    fresh,
    CalendarDate.min,
  );
  return until < today ? null : until;
});

/** What the customer needs to know to make a transfer, or to look up what they have done. */
export const view = Effect.fn("BankTransfers.view")(function* (id: PayableId, gateway: GatewayName) {
  const { payee, text } = yield* instructionsOf(id, gateway);
  const way = yield* known(Effect.map(Payments.seen([gateway]), ([found]) => found));
  const announced = yield* announcedOf(id);
  const isAnnounced = Array.isReadonlyArrayNonEmpty(announced);
  const invoices = isAnnounced ? announced : yield* Payables.openOf(id);
  const owed = yield* accountMoney(Payables.balanceOf(invoices));
  const converted = yield* Payments.conversionOf(id, gateway, owed);
  return {
    id,
    way,
    payee,
    text,
    amount: Option.match(converted, { onNone: () => owed, onSome: Struct.get("taken") }),
    owed,
    reference: Payables.nameOf(invoices),
    invoices: Array.map(invoices, (invoice) => ({
      id: invoice.id,
      number: Ledger.nameOf(invoice),
      status: invoice.status,
      dueOn: invoice.dueOn,
      balance: { ...owed, amount: Ledger.balanceOf(invoice) },
    })),
    isAnnounced,
    waitsUntil: yield* lastDayOf(invoices),
  } satisfies BankTransfer;
});

/** Leaves the invoices alone for some days, as their customer says that they have sent the money. */
export const announce = Effect.fn("BankTransfers.announce")(function* (id: PayableId, gateway: GatewayName) {
  const { customer } = yield* Account;
  yield* Limits.allow(["transfer", customer.id], { limit: 30, window: "1 hour" });
  yield* instructionsOf(id, gateway);
  const invoices = yield* Payables.openOf(id);
  const until = yield* lastDayOf(invoices);
  if (Predicate.isNull(until)) return yield* Ledger.refuse("transfer_not_awaited");
  return yield* Effect.forEach(invoices, (invoice) => Holds.expect(invoice, { gateway, until }), { discard: true });
});

/** Takes back what the customer has announced. */
export const withdraw = Effect.fn("BankTransfers.withdraw")(function* (id: PayableId) {
  yield* Effect.forEach(yield* announcedOf(id), (invoice) => Holds.release(invoice.id), { discard: true });
});
