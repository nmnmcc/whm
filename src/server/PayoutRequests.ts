/** Money that customers want to have on their bank account, and what staff do with it. */
import { eq } from "drizzle-orm";
import { Array, DateTime, Effect } from "effect";

import * as Amount from "#domain/Amount";
import type { PayoutRequestId } from "#domain/Ids";
import { pageOf, size } from "#domain/Page";
import {
  endingOf,
  type OwnPayoutRequest,
  type OwnPayouts,
  type PayoutOffer,
  type PayoutOutcome,
  type PayoutPayment,
  type PayoutRefusal,
  type PayoutRequestFilter,
  type PayoutRequestView,
  type PayoutSource,
  type PayoutWish,
} from "#domain/Payouts";

import * as Affiliates from "./Affiliates.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after, given } from "./database/Search.ts";
import { mailCustomer } from "./Jobs.ts";
import * as Ledger from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import { Account, accountMoney, asked, auditAccount, first, Office, withAccount } from "./Operation.ts";
import { ofCustomer } from "./Reference.ts";
import * as Transactions from "./Transactions.ts";

/** What of a source could be sent now, and the least that is, or nothing if the operator sends nothing from there. */
const limits = {
  commission: Effect.gen(function* () {
    const { settings } = yield* Office;
    if (!settings.commissionToBank) return null;
    const { payable } = yield* Affiliates.payableNow;
    return { available: Amount.max(Amount.zero, payable), minimum: yield* Affiliates.minimumNow };
  }),
  credit: Effect.gen(function* () {
    const { customer } = yield* Account;
    const { settings } = yield* Office;
    return settings.creditToBank ? { available: customer.credit, minimum: null } : null;
  }),
};

/** What the account can have sent from a source, and what waits already. */
export const own = Effect.fn("PayoutRequests.own")(function* (source: PayoutSource) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const limit = yield* limits[source];
  const waiting = yield* read.query.payoutRequests.findMany({
    where: { customerId: customer.id, source, outcome: { isNull: true } },
    orderBy: { id: "desc" },
  });
  const offer: PayoutOffer | null =
    limit === null
      ? null
      : {
          available: yield* accountMoney(limit.available),
          minimum: limit.minimum === null ? null : yield* accountMoney(limit.minimum),
          account: customer.payoutAccount === null ? null : endingOf(customer.payoutAccount),
        };
  return {
    offer,
    waiting: yield* Effect.forEach(waiting, ({ account, amount, createdAt, id }) =>
      Effect.map(accountMoney(amount), (money): OwnPayoutRequest => ({
        id,
        amount: money,
        account: endingOf(account),
        createdAt,
      })),
    ),
  } satisfies OwnPayouts;
});

/**
 * Asks for money of the account to be sent to a bank. Credit is taken at
 * once, so that nothing else can be paid with it, and commission cannot be
 * paid out in another way while this waits.
 */
export const request = Effect.fn("PayoutRequests.request")(function* (
  source: PayoutSource,
  { account: named, amount }: PayoutWish,
) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  yield* Limits.allow(["payout", customer.id], { limit: 10, window: "1 hour" });
  const limit = yield* limits[source];
  if (limit === null) return yield* Ledger.refuse("payout_to_bank_disabled");
  const account = named ?? customer.payoutAccount;
  if (account === null) return yield* Ledger.refuse("payout_without_account");
  if (limit.minimum !== null && amount < limit.minimum) return yield* Ledger.refuse("payout_below_minimum");
  if (amount > limit.available) {
    return yield* Ledger.refuse(source === "credit" ? "amount_exceeds_credit" : "payout_exceeds_commission");
  }
  yield* writer.insert(tables.payoutRequests).values({ customerId: customer.id, source, amount, account });
  yield* writer.update(tables.customers).set({ payoutAccount: account }).where(eq(tables.customers.id, customer.id));
  if (source === "credit") yield* Ledger.grant(Amount.negate(amount), { _tag: "PayoutRequested" });
  const about = { amount: yield* accountMoney(amount), account: endingOf(account) };
  yield* mailCustomer(customer.id, { _tag: "PayoutRequested", ...about });
  return yield* auditAccount({ _tag: "PayoutRequested", kind: source, ...about });
});

/** Ends the waiting of a request of the account. What was taken from the credit for it comes back, unless it was paid. */
const close = Effect.fnUntraced(function* (
  id: PayoutRequestId,
  outcome: PayoutOutcome,
  { note = "", source }: { readonly note?: string; readonly source?: PayoutSource } = {},
) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { payoutRequests } = tables;
  const found = yield* asked(
    writer.query.payoutRequests.findFirst({ where: { id, customerId: customer.id, source: given(source) } }),
  );
  if (found.outcome !== null) return yield* Ledger.refuse("payout_not_waiting");
  yield* writer
    .update(payoutRequests)
    .set({ outcome, note, closedAt: yield* DateTime.now })
    .where(eq(payoutRequests.id, id));
  if (outcome !== "paid" && found.source === "credit") yield* Ledger.grant(found.amount, { _tag: "PayoutReturned" });
  return { ...found, money: yield* accountMoney(found.amount) };
});

/** Has the customer keep the money after all. */
export const withdraw = Effect.fn("PayoutRequests.withdraw")(function* (source: PayoutSource, id: PayoutRequestId) {
  const { money: amount } = yield* close(id, "withdrawn", { source });
  return yield* auditAccount({ _tag: "PayoutWithdrawn", amount });
});

/** Says to the customer why nothing is sent. */
export const decline = Effect.fn("PayoutRequests.decline")(function* (id: PayoutRequestId, { reason }: PayoutRefusal) {
  const { customerId, money: amount } = yield* close(id, "declined", { note: reason });
  yield* mailCustomer(customerId, { _tag: "PayoutDeclined", amount, reason });
  return yield* auditAccount({ _tag: "PayoutDeclined", amount, reason });
});

/** Books what staff have sent, and tells the customer. */
export const pay = Effect.fn("PayoutRequests.pay")(function* (
  id: PayoutRequestId,
  { paidOn, reference }: PayoutPayment,
) {
  const { today } = yield* Office;
  if (paidOn > today) return yield* Ledger.refuse("payment_in_future");
  const { account, amount, customerId, money, source } = yield* close(id, "paid", { note: reference });
  // The credit is gone since it was asked for, so the payment is only noted.
  yield* source === "credit"
    ? Transactions.payOut({
        gateway: "banktransfer",
        reference,
        amount,
        paidOn,
        fee: Amount.zero,
        note: "",
        fromCredit: false,
        notify: false,
      })
    : Affiliates.note({ amount, paidOn, reference });
  return yield* Effect.asVoid(
    mailCustomer(customerId, { _tag: "PayoutSent", amount: money, account: endingOf(account), reference }),
  );
});

const viewOf = ({
  closedAt,
  customer: { money: currency, ...customer },
  ...found
}: Effect.Success<ReturnType<typeof select>>[number]): PayoutRequestView => ({
  id: found.id,
  customer,
  source: found.source,
  amount: { amount: found.amount, currency },
  account: found.account,
  closed:
    found.outcome === null || closedAt === null ? null : { outcome: found.outcome, at: closedAt, note: found.note },
  createdAt: found.createdAt,
});

const select = Effect.fnUntraced(function* ({
  before,
  customerId,
  id,
  source,
}: PayoutRequestFilter & { readonly id?: PayoutRequestId }) {
  const { read } = yield* Database;
  return yield* read.query.payoutRequests.findMany({
    where: { AND: [{ id: given(id) }, { id: after(before) }], customerId: given(customerId), source: given(source) },
    with: { customer: ofCustomer },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
});

/** The requests of customers, the latest first. */
export const list = Effect.fn("PayoutRequests.list")(function* (filter: PayoutRequestFilter) {
  return pageOf(Array.map(yield* select(filter), viewOf));
});

export const view = Effect.fn("PayoutRequests.view")(function* (id: PayoutRequestId) {
  return viewOf(yield* asked(first(select({ id }))));
});

/** Runs an effect on the locked account whose request it is. */
export const withOwnerOf =
  (id: PayoutRequestId) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.gen(function* () {
      const writer = yield* Writer;
      const { customerId } = yield* asked(
        writer.query.payoutRequests.findFirst({ where: { id }, columns: { customerId: true } }),
      );
      return yield* withAccount(customerId)(effect);
    });
