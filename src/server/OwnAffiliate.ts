/** What affiliates see of what they earn, and what those who have not joined could earn. */
import { and, eq, or, sql } from "drizzle-orm";
import { Array, DateTime, Effect, Option, pipe, Predicate, Struct } from "effect";

import type { CustomerSession } from "#domain/Access";
import {
  type AffiliateProgram,
  type AffiliateTerms,
  type AffiliateView,
  CommissionColumn,
  type OwnTerms,
  type PromotedProduct,
  rememberedDays,
  shownMonths,
  stateOf,
} from "#domain/Affiliates";
import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import type { Cell } from "#domain/Reports";
import * as Tax from "#domain/Tax";

import * as Affiliates from "./Affiliates.ts";
import * as Currencies from "./Currencies.ts";
import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { Account, accountMoney, known, first, Office } from "./Operation.ts";
import * as OwnFiles from "./OwnFiles.ts";
import * as PayoutRequests from "./PayoutRequests.ts";
import { affiliateLink } from "./Site.ts";
import * as Store from "./Store.ts";
import * as Taxes from "./Taxes.ts";

/** The first days of the months of which an affiliate sees the visits, the earliest first. */
const months = (today: CalendarDate.CalendarDate) =>
  Array.makeBy(shownMonths, (index) =>
    CalendarDate.addMonths(CalendarDate.startOfMonth(today), index + 1 - shownMonths, 1),
  );

/** The account as an affiliate, or nothing if it is none. */
export const view = Effect.gen(function* () {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const affiliate = yield* Affiliates.current;
  if (affiliate === undefined) return null;
  const { id } = affiliate;
  const { commissions, referrals, services } = tables;
  const [since, ...later] = months(today);
  const isThen = yield* Affiliates.during({ from: since, until: today });
  const visits = yield* read.query.affiliateVisits.findMany({
    where: { affiliateId: id, month: { gte: since } },
    columns: { month: true, visitors: true },
  });
  const { customers, orders } = yield* known(
    first(
      read
        .select({
          customers: sql`count(distinct ${services.customerId})`.mapWith(Number),
          // What was bought is forgotten with the account of its customer. It was an order all the same.
          orders: sql`count(distinct coalesce(${services.orderId}, ${referrals.id})) filter (where ${isThen(
            referrals,
          )})`.mapWith(Number),
        })
        .from(referrals)
        .leftJoin(services, eq(services.id, referrals.serviceId))
        .where(eq(referrals.affiliateId, id)),
    ),
  );
  const isTakenBack = or(eq(commissions.reversed, true), eq(commissions.amount, Amount.zero));
  return {
    ...Struct.pick(affiliate, ["code", "payable", "maturing", "paidOut"]),
    link: yield* affiliateLink(affiliate.code),
    customers,
    lately: {
      visitors: Array.map([since, ...later], (month) => ({
        month,
        count: pipe(
          visits,
          Array.findFirst((visit) => visit.month === month),
          Option.match({ onNone: () => 0, onSome: Struct.get("visitors") }),
        ),
      })),
      orders,
      takenBack: yield* read.$count(
        commissions,
        and(eq(commissions.affiliateId, id), isThen(commissions), isTakenBack),
      ),
    },
    payouts: yield* PayoutRequests.own("commission"),
  } satisfies AffiliateView;
}).pipe(Effect.withSpan("OwnAffiliate.view"));

/** What is earned, as the affiliate reads it. */
const told = Effect.fnUntraced(function* ({ commission, recurring }: AffiliateTerms) {
  const { currency } = yield* Account;
  return {
    recurring,
    commission:
      commission._tag === "Share"
        ? commission
        : { ...commission, amount: yield* accountMoney(yield* Currencies.local(commission.amount, currency)) },
  } satisfies OwnTerms;
});

/** What strangers can buy in the store, with what the account earns when they do. */
const promoted = Effect.gen(function* () {
  const { read } = yield* Database;
  const { currency } = yield* Account;
  const { settings } = yield* Office;
  const { groups } = yield* Store.front({ customerId: null, language: settings.language, currency: currency.code });
  const offered = Array.flatMap(groups, ({ products, slug: group }) =>
    Array.map(products, (product) => ({ ...product, group })),
  );
  const found = yield* read.query.products.findMany({
    where: { id: { in: Array.map(offered, Struct.get("id")) } },
    columns: { id: true, name: true, commission: true, taxable: true },
  });
  const { taxes } = yield* Taxes.of(Store.unknown);
  const { withProduct } = yield* Affiliates.termsNow;
  return yield* Effect.forEach(
    Array.flatMap(offered, ({ group, id, offers: [{ cycle, price }], slug }) =>
      price > 0
        ? Array.map(
            Array.filter(found, (product) => product.id === id),
            (product) => ({ ...product, cycle, group, price, slug }),
          )
        : [],
    ),
    Effect.fnUntraced(function* ({ commission: own, cycle, group, name, price, slug, taxable }) {
      const terms = withProduct({ commission: own });
      // Nobody earns anything with taxes.
      const { subtotal } = Tax.compute(taxes, [{ amount: price, taxable }]);
      const commission = terms === null ? Amount.zero : yield* Currencies.charge(terms.commission, subtotal, currency);
      return {
        group,
        slug,
        name,
        cycle,
        price: yield* accountMoney(price),
        terms: terms === null ? null : yield* told(terms),
        commission: yield* accountMoney(commission),
      } satisfies PromotedProduct;
    }),
  );
});

/** What the account earns with whom it brings, or would earn if it joined. */
export const program = Effect.gen(function* () {
  const { settings } = yield* Office;
  return {
    ...(yield* told((yield* Affiliates.termsNow).usual)),
    remembersFor: rememberedDays,
    maturesAfter: settings.commissionMaturesAfter,
    minimum: yield* accountMoney(yield* Affiliates.minimumNow),
    toBank: settings.commissionToBank,
    products: yield* promoted,
  } satisfies AffiliateProgram;
}).pipe(Effect.withSpan("OwnAffiliate.program"));

/** The commissions as a file for a spreadsheet, all of them at once. */
export const file = Effect.fn("OwnAffiliate.file")(function* (session: CustomerSession) {
  const { settings, today } = yield* Office;
  const entries = yield* Affiliates.allCommissions;
  return yield* OwnFiles.table(session, "commissions", CommissionColumn.literals, (words) =>
    Array.map(entries, (entry): Readonly<Record<CommissionColumn, Cell>> => ({
      day: {
        _tag: "Day",
        value: CalendarDate.ofInstant(DateTime.setZone(entry.createdAt, settings.timeZone)),
      },
      product: { _tag: "Text", value: entry.product ?? "" },
      payment: { _tag: "Money", value: entry.paid },
      share: Predicate.isNull(entry.rate) ? { _tag: "Text", value: "" } : { _tag: "Rate", value: entry.rate },
      status: { _tag: "Text", value: words.messages.vocabulary.commissionState[stateOf(entry, today)] },
      maturesOn: Predicate.isNull(entry.maturesOn)
        ? { _tag: "Text", value: "" }
        : { _tag: "Day", value: entry.maturesOn },
      commission: { _tag: "Money", value: entry.amount },
    })),
  );
});
