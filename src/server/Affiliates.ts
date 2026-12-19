/** Customers who bring others and earn a share of what those pay. */
import { and, eq, lte, type SQL, sum } from "drizzle-orm";
import { Array, Effect, Option, Predicate, Schema } from "effect";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import type { AffiliateId, InvoiceId, ServiceId } from "#domain/Ids";
import { convert } from "#domain/Money";

import { Actor } from "./Actor.ts";
import * as Currencies from "./Currencies.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { mailCustomer } from "./Jobs.ts";
import * as Ledger from "./Ledger.ts";
import { Account, accountMoney, asked, auditAccount, Office } from "./Operation.ts";
import * as Tokens from "./security/Tokens.ts";

/** Takes the account into the affiliate programme. */
export const join = Effect.fn("Affiliates.join")(function* () {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { settings } = yield* Office;
  if (!settings.affiliates) return yield* Ledger.refuse("affiliates_disabled");
  yield* writer.insert(tables.affiliates).values({
    customerId: customer.id,
    code: yield* Tokens.text(10, "abcdefghijkmnpqrstuvwxyz23456789"),
    commission: settings.commission,
    recurring: false,
  });
  return yield* auditAccount({ _tag: "AffiliateJoined" });
});

/** The affiliate whose link led to an order, unless it is the customer. */
export const referrerOf = Effect.fn("Affiliates.referrerOf")(function* (code: string | null) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const { settings } = yield* Office;
  if (!settings.affiliates || Predicate.isNull(code)) return undefined;
  return yield* read.query.affiliates.findFirst({ where: { code, customerId: { ne: customer.id } } });
});

export const refer = Effect.fn("Affiliates.refer")(function* (affiliateId: AffiliateId, ids: ReadonlyArray<ServiceId>) {
  const writer = yield* Writer;
  if (!Array.isReadonlyArrayNonEmpty(ids)) return;
  yield* writer.insert(tables.referrals).values(Array.map(ids, (serviceId) => ({ affiliateId, serviceId })));
});

/**
 * Gives the affiliate who brought a service the commission on a payment for
 * it, in the currency of the affiliate. Renewals earn only if that was agreed.
 */
export const earn = Effect.fn("Affiliates.earn")(function* (
  invoiceId: InvoiceId,
  serviceId: ServiceId,
  price: Amount.Amount,
) {
  const writer = yield* Writer;
  const { currency } = yield* Account;
  const { settings, today } = yield* Office;
  const referral = yield* writer.query.referrals.findFirst({
    where: { serviceId },
    with: { affiliate: { with: { customer: { with: { money: true } } } }, commissions: { columns: { id: true } } },
  });
  if (!settings.affiliates || price <= 0 || referral === undefined) return;
  const { affiliate, commissions } = referral;
  if (commissions.length > 0 && !affiliate.recurring) return;
  const own = affiliate.customer.money;
  const amount = yield* Currencies.charge(affiliate.commission, convert(price, currency, own), own);
  if (amount <= 0) return;
  yield* writer.insert(tables.commissions).values({
    affiliateId: affiliate.id,
    referralId: referral.id,
    invoiceId,
    amount,
    maturesOn: CalendarDate.addDays(today, settings.commissionMaturesAfter),
  });
});

const total = (rows: ReadonlyArray<{ readonly total: string | null }>): Amount.Amount =>
  Option.getOrElse(
    Option.flatMap(Array.head(rows), (row) => Schema.decodeOption(Amount.Amount)(Number(row.total ?? "0"))),
    () => Amount.zero,
  );

/** What an affiliate has earned and not been paid yet: what can be paid out, and what is still to mature. */
export const balanceOf = Effect.fn("Affiliates.balanceOf")(function* (
  id: AffiliateId,
  today: CalendarDate.CalendarDate,
) {
  const { read } = yield* Database;
  const { commissions, payouts } = tables;
  const earned = (until: SQL | undefined) =>
    read
      .select({ total: sum(commissions.amount) })
      .from(commissions)
      .where(and(eq(commissions.affiliateId, id), until));
  const all = total(yield* earned(undefined));
  const matured = total(yield* earned(lte(commissions.maturesOn, today)));
  const paid = total(
    yield* read
      .select({ total: sum(payouts.amount) })
      .from(payouts)
      .where(eq(payouts.affiliateId, id)),
  );
  return { payable: Amount.subtract(matured, paid), maturing: Amount.subtract(all, matured) };
});

/** Pays what the account has earned as an affiliate into its credit. Only staff pay out less than the minimum. */
export const payOut = Effect.fn("Affiliates.payOut")(function* () {
  const writer = yield* Writer;
  const actor = yield* Actor;
  const { customer, currency } = yield* Account;
  const { settings, today } = yield* Office;
  const affiliate = yield* asked(writer.query.affiliates.findFirst({ where: { customerId: customer.id } }));
  const { payable } = yield* balanceOf(affiliate.id, today);
  const minimum = actor._tag === "Admin" ? Amount.zero : yield* Currencies.local(settings.minimumPayout, currency);
  if (payable <= 0 || payable < minimum) return yield* Ledger.refuse("payout_below_minimum");
  yield* writer.insert(tables.payouts).values({ affiliateId: affiliate.id, amount: payable });
  yield* Ledger.grant(payable, { _tag: "Commission" });
  const amount = yield* accountMoney(payable);
  yield* mailCustomer(customer.id, { _tag: "CommissionPaid", amount });
  return yield* auditAccount({ _tag: "CommissionPaid", amount });
});
