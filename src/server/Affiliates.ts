/** Customers who bring others and earn a share of what those pay. */
import {
  and,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  or,
  type SQL,
  sql,
  type SQLWrapper,
} from "drizzle-orm";
import { Array, DateTime, Effect, Option, pipe, Predicate, Struct } from "effect";

import type {
  AffiliateChange,
  AffiliateChoice,
  AffiliateEntry,
  AffiliateFigures,
  AffiliateFilter,
  AffiliateStanding,
  AffiliateTerms,
  BroughtEntry,
  BroughtFilter,
  CommissionEntry,
  CommissionFilter,
  CommissionPayout,
  CommissionPayouts,
  PayoutEntry,
  PayoutFilter,
  PayoutToCredit,
  ProductCommission,
  StaffAffiliateView,
  StaffCommissionEntry,
  TransferFile,
} from "#domain/Affiliates";
import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import { restOf } from "#domain/Corrections";
import { isIban } from "#domain/Electronic";
import type { AffiliateId, CommissionId, CustomerId, ServiceId } from "#domain/Ids";
import { convert, type Money } from "#domain/Money";
import { inDefault } from "#domain/OwnAmount";
import { pageOf, size } from "#domain/Page";
import { endingOf } from "#domain/Payouts";
import type { Settings } from "#domain/Settings";
import { type Span, usualSpans } from "#domain/Spans";
import * as Tax from "#domain/Tax";

import { Actor, asCustomer, columns } from "./Actor.ts";
import { billedOf, policyOf } from "./Corrections.ts";
import * as Currencies from "./Currencies.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after, given, matching, searchable, within } from "./database/Search.ts";
import type { Transfer } from "./documents/Sepa.ts";
import { mailCustomer } from "./Jobs.ts";
import * as Ledger from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import {
  Account,
  accountMoney,
  asked,
  auditAccount,
  first,
  inquiry,
  known,
  Office,
  operation,
  withAccount,
} from "./Operation.ts";
import { ofCustomer, ofInvoice, ofService, serviceName } from "./Reference.ts";
import * as Tokens from "./security/Tokens.ts";
import * as Several from "./Several.ts";
import { affiliateLink } from "./Site.ts";

/** Takes the account into the affiliate programme, with a code that nobody can guess unless they choose one. */
export const join = Effect.fn("Affiliates.join")(function* (chosen?: AffiliateChoice) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { settings } = yield* Office;
  if (!settings.affiliates) return yield* Ledger.refuse("affiliates_disabled");
  const code = chosen?.code ?? (yield* Tokens.text(10, Tokens.lettersAndDigits));
  const { id } = yield* known(
    first(
      writer
        .insert(tables.affiliates)
        .values({ customerId: customer.id, code })
        .returning({ id: tables.affiliates.id }),
    ),
  );
  yield* auditAccount({ _tag: "AffiliateJoined" });
  return id;
});

/** Has the link of the affiliate end with another code. Whoever follows the old one was brought by nobody. */
export const rename = Effect.fn("Affiliates.rename")(function* ({ code }: AffiliateChoice) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { affiliates } = tables;
  const { code: before, id } = yield* asked(
    writer.query.affiliates.findFirst({ where: { customerId: customer.id }, columns: { id: true, code: true } }),
  );
  if (code === before) return;
  yield* writer.update(affiliates).set({ code }).where(eq(affiliates.id, id));
  yield* auditAccount({ _tag: "AffiliateCodeChanged", from: before, to: code });
});

/** The affiliate whose link led to an order, unless whoever orders owns that account as well. */
export const referrerOf = Effect.fn("Affiliates.referrerOf")(function* (code: string | null) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const { settings } = yield* Office;
  if (!settings.affiliates || Predicate.isNull(code)) return undefined;
  return yield* read.query.affiliates.findFirst({ where: { code, customer: { ownerId: { ne: customer.ownerId } } } });
});

export const refer = Effect.fn("Affiliates.refer")(function* (affiliateId: AffiliateId, ids: ReadonlyArray<ServiceId>) {
  const writer = yield* Writer;
  if (!Array.isReadonlyArrayNonEmpty(ids)) return;
  yield* writer.insert(tables.referrals).values(Array.map(ids, (serviceId) => ({ affiliateId, serviceId })));
});

/** What was agreed with an affiliate, or else what affiliates earn in general, which is nothing for renewals. */
const termsOf = (
  { commission, recurring }: Pick<typeof tables.affiliates.$inferSelect, "commission" | "recurring">,
  settings: Pick<Settings, "commission">,
): AffiliateTerms => ({ commission: commission ?? settings.commission, recurring });

/**
 * What an affiliate earns with a product, or nothing. What was agreed with them
 * comes first, then what is said of the product, and then what holds in general.
 */
const termsFor = (
  affiliate: Parameters<typeof termsOf>[0],
  product: { readonly commission: ProductCommission | null } | null,
  settings: Pick<Settings, "commission">,
): AffiliateTerms | null => {
  const own = affiliate.commission === null ? (product?.commission ?? null) : null;
  if (own === null) return termsOf(affiliate, settings);
  return own._tag === "None" ? null : Struct.pick(own, ["commission", "recurring"]);
};

/**
 * Gives the affiliate who brought a service the commission on what is left of
 * its lines on a paid invoice without their taxes, in the currency of the
 * affiliate. Renewals earn only if that was agreed or the product says so.
 */
export const earn = Effect.fn("Affiliates.earn")(function* (invoice: Ledger.Invoice, serviceId: ServiceId) {
  const lines = pipe(
    billedOf(invoice),
    Array.filter((item) => item.serviceId === serviceId),
    Array.map((item) => ({ amount: restOf(item), taxable: item.taxable })),
  );
  const price = Amount.sumAll(Array.map(lines, Struct.get("amount")));
  const writer = yield* Writer;
  const { customer, currency } = yield* Account;
  const { settings, today } = yield* Office;
  const referral = yield* writer.query.referrals.findFirst({
    where: { serviceId },
    with: {
      affiliate: { with: { customer: { with: { money: true } } } },
      commissions: true,
      service: { columns: {}, with: { product: { columns: { commission: true } } } },
    },
  });
  if (!settings.affiliates || price <= 0 || referral === undefined) return;
  const { affiliate, commissions, service } = referral;
  // They may have taken over the service, and nobody earns by paying.
  if (affiliate.customer.ownerId === customer.ownerId) return;
  const terms = termsFor(affiliate, service?.product ?? null, settings);
  if (terms === null) return;
  // Where the payment was taken back, this one is the first.
  const others = Array.filter(
    commissions,
    ({ invoiceId, maturesOn }) => invoiceId !== invoice.id && maturesOn !== null,
  );
  if (Array.isReadonlyArrayNonEmpty(others) && !terms.recurring) return;
  const own = affiliate.customer.money;
  const untaxed = Tax.compute(policyOf(invoice), lines).subtotal;
  const earned = yield* Currencies.charge(terms.commission, convert(untaxed, currency, own), own);
  if (earned <= 0) return;
  const maturesOn = CalendarDate.addDays(today, settings.commissionMaturesAfter);
  const values = {
    earned,
    ...(terms.commission._tag === "Share" ? { price, rate: terms.commission.rate } : { price: null, rate: null }),
  };
  yield* (
    writer
      .insert(tables.commissions)
      .values({ ...values, affiliateId: affiliate.id, referralId: referral.id, invoiceId: invoice.id, maturesOn })
      // An invoice that is paid for the second time earns nothing more. If the first payment was none, the waiting begins now.
      .onConflictDoUpdate({
        target: [tables.commissions.referralId, tables.commissions.invoiceId],
        set: { ...values, maturesOn: sql`coalesce(${tables.commissions.maturesOn}, ${maturesOn})` },
      })
  );
});

/** Takes back what a service has earned with an invoice, as its payment turned out to be none. */
export const forfeit = Effect.fn("Affiliates.forfeit")(function* (
  { id }: Pick<Ledger.Invoice, "id">,
  serviceId: ServiceId,
) {
  const writer = yield* Writer;
  const { commissions, referrals } = tables;
  const own = writer.select({ id: referrals.id }).from(referrals).where(eq(referrals.serviceId, serviceId));
  yield* writer
    .update(commissions)
    .set({ maturesOn: null })
    .where(and(eq(commissions.invoiceId, id), inArray(commissions.referralId, own)));
});

/** The affiliate that another customer is. */
export const asAffiliate = Effect.fn("Affiliates.asAffiliate")(function* (customerId: CustomerId) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const { settings } = yield* Office;
  if (!settings.affiliates) return yield* Ledger.refuse("affiliates_disabled");
  if (customerId === customer.id) return yield* Ledger.refuse("affiliate_is_customer");
  const affiliate = yield* read.query.affiliates.findFirst({
    where: { customerId },
    columns: { id: true },
    with: { customer: { columns: { name: true } } },
  });
  return affiliate === undefined
    ? yield* Ledger.refuse("affiliate_unknown")
    : { id: affiliate.id, name: affiliate.customer.name };
});

/**
 * Says who has brought services: one affiliate, or nobody. Others lose what
 * they have earned with them; if it was paid out already, their next
 * commissions make up for it. Answers those that the affiliate did not have.
 */
export const attribute = Effect.fn("Affiliates.attribute")(function* (
  ids: ReadonlyArray<ServiceId>,
  affiliateId: AffiliateId | null,
) {
  const writer = yield* Writer;
  const { referrals } = tables;
  yield* writer
    .delete(referrals)
    .where(
      and(inArray(referrals.serviceId, ids), affiliateId === null ? undefined : ne(referrals.affiliateId, affiliateId)),
    );
  if (affiliateId === null || !Array.isReadonlyArrayNonEmpty(ids)) return [];
  const added = yield* writer
    .insert(referrals)
    .values(Array.map(ids, (serviceId) => ({ affiliateId, serviceId })))
    .onConflictDoNothing()
    .returning({ serviceId: referrals.serviceId });
  return Array.flatMap(added, ({ serviceId }) => Array.fromNullishOr(serviceId));
});

/** What affiliates have earned and got, as far as it was not taken back, for the queries that list them. */
const sums = (today: CalendarDate.CalendarDate) => {
  const { affiliateVisits, commissions, payoutRequests, payouts, referrals, services } = tables;
  const totalOf = ({ amount }: typeof commissions | typeof payoutRequests | typeof payouts, from: SQL) =>
    sql`(select coalesce(sum(${amount}), 0) ${from})`.mapWith(amount);
  const earned = ({ id }: typeof tables.affiliates, until: SQL) =>
    totalOf(
      commissions,
      sql`from ${commissions} where ${commissions.affiliateId} = ${id} and not ${commissions.reversed} and ${until}`,
    );
  return {
    matured: (affiliate: typeof tables.affiliates) => earned(affiliate, lte(commissions.maturesOn, today)),
    maturing: (affiliate: typeof tables.affiliates) => earned(affiliate, gt(commissions.maturesOn, today)),
    paidOut: ({ id }: typeof tables.affiliates) =>
      totalOf(payouts, sql`from ${payouts} where ${payouts.affiliateId} = ${id}`),
    /** What waits to be sent to their bank account. */
    requested: ({ customerId }: typeof tables.affiliates) =>
      totalOf(
        payoutRequests,
        sql`from ${payoutRequests} where ${payoutRequests.customerId} = ${customerId}
          and ${payoutRequests.source} = 'commission' and ${payoutRequests.outcome} is null`,
      ),
    customers: ({ id }: typeof tables.affiliates) =>
      sql`(select count(distinct ${services.customerId}) from ${referrals}
        join ${services} on ${services.id} = ${referrals.serviceId}
        where ${referrals.affiliateId} = ${id})`.mapWith(Number),
    visitors: ({ id }: typeof tables.affiliates) =>
      sql`(select coalesce(sum(${affiliateVisits.visitors}), 0) from ${affiliateVisits}
        where ${affiliateVisits.affiliateId} = ${id})`.mapWith(affiliateVisits.visitors),
  };
};

/** What can be paid out to an affiliate now, where the database is asked for it. */
const payableIn = (affiliate: typeof tables.affiliates, today: CalendarDate.CalendarDate) => {
  const { matured, paidOut, requested } = sums(today);
  return sql`(${matured(affiliate)} - ${paidOut(affiliate)} - ${requested(affiliate)})`;
};

/** Whether an affiliate can be paid as much as the operator pays at least, in the currency of their account. */
const stands = Effect.gen(function* () {
  const { settings, today } = yield* Office;
  const { customers } = tables;
  const least = yield* Effect.forEach(yield* Currencies.list, (currency) =>
    Effect.map(
      Currencies.local(settings.minimumPayout, currency),
      (amount) => sql`(${currency.code}, ${amount}::bigint)`,
    ),
  );
  return (affiliate: typeof tables.affiliates, standing: AffiliateStanding): SQL => {
    const payable = payableIn(affiliate, today);
    const hasReached = sql`(${payable} > 0 and ${payable} >= (select least.amount from ${customers}
      join (values ${sql.join(least, sql`, `)}) as least (code, amount) on least.code = ${customers.currency}
      where ${customers.id} = ${affiliate.customerId}))`;
    return standing === "reached" ? hasReached : sql`not ${hasReached}`;
  };
});

const select = Effect.fnUntraced(function* ({
  id,
  ...filter
}: AffiliateFilter & { readonly id?: AffiliateId; readonly customerId?: CustomerId }) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const { before, customerId, search, standing } = filter;
  const has = yield* stands;
  return yield* read.query.affiliates.findMany({
    where: {
      AND: [
        { id: given(id) },
        { id: after(before) },
        { RAW: (affiliate) => given(standing === undefined ? undefined : has(affiliate, standing)) },
      ],
      customerId: given(customerId),
      OR: [
        { RAW: (affiliate) => given(matching(search, searchable.affiliate(affiliate))) },
        { customer: { RAW: (customer) => given(matching(search, searchable.customer(customer))) } },
      ],
    },
    with: { customer: { ...ofCustomer, columns: { ...ofCustomer.columns, payoutAccount: true } } },
    extras: sums(today),
    orderBy: { id: "desc" },
    limit: size + 1,
  });
});
type Found = Effect.Success<ReturnType<typeof select>>[number];

/** What can be paid out now. Negative if commission was taken back after it was paid out. */
const payableOf = ({ matured, paidOut, requested }: Pick<Found, "matured" | "paidOut" | "requested">) =>
  Amount.subtract(matured, Amount.sum(paidOut, requested));

/** Whether a transfer between two accounts is one of SEPA. */
const isSepa = (from: string, to: string, currency: Pick<Money["currency"], "code">) =>
  currency.code === "EUR" && isIban(from) && isIban(to);

const entryOf = (
  { customer: { money: currency, payoutAccount, ...customer }, ...affiliate }: Found,
  settings: Pick<Settings, "bankAccount" | "commissionToBank">,
): AffiliateEntry => ({
  ...Struct.pick(affiliate, ["id", "code", "customers", "visitors"]),
  customer,
  payable: { amount: payableOf(affiliate), currency },
  maturing: { amount: affiliate.maturing, currency },
  paidOut: { amount: affiliate.paidOut, currency },
  account:
    payoutAccount === null || !settings.commissionToBank
      ? null
      : { ...endingOf(payoutAccount), isSepa: isSepa(settings.bankAccount, payoutAccount.number, currency) },
});

/** The affiliates that match, the newest first. */
export const staffList = Effect.fn("Affiliates.staffList")(function* (filter: AffiliateFilter) {
  const { settings } = yield* Office;
  return pageOf(Array.map(yield* select(filter), (found) => entryOf(found, settings)));
});

/** What all of them have earned, in each currency, and how many can be paid. */
export const figures = Effect.gen(function* () {
  const { read } = yield* Database;
  const { settings, today } = yield* Office;
  const { affiliates, commissions, customers, invoiceItems, invoices, payouts, referrals } = tables;
  const year = CalendarDate.startOfYear(today);
  const has = yield* stands;
  const currencies = Array.map(yield* Currencies.list, Struct.pick(["code", "decimals"]));
  const total = (value: SQL) => sql`coalesce(sum(${value}), 0)`.mapWith(payouts.amount);
  const earned = yield* read
    .select({
      code: customers.currency,
      // Whoever is in the minus makes up for it with what comes, and takes nothing from the others.
      payable: total(sql`greatest(${payableIn(affiliates, today)}, 0)`),
      maturing: total(sums(today).maturing(affiliates)),
      paidOut: total(sql`(select sum(${payouts.amount}) from ${payouts}
        where ${payouts.affiliateId} = ${affiliates.id} and ${payouts.paidOn} >= ${year})`),
    })
    .from(affiliates)
    .innerJoin(customers, eq(customers.id, affiliates.customerId))
    .groupBy(customers.currency);
  const brought = yield* read
    .select({
      code: customers.currency,
      amount: total(sql`${invoiceItems.amount} - ${invoiceItems.credited}`),
    })
    .from(commissions)
    .innerJoin(referrals, eq(referrals.id, commissions.referralId))
    .innerJoin(
      invoiceItems,
      and(
        eq(invoiceItems.invoiceId, commissions.invoiceId),
        eq(invoiceItems.serviceId, referrals.serviceId),
        eq(invoiceItems.standing, "billed"),
      ),
    )
    .innerJoin(invoices, eq(invoices.id, commissions.invoiceId))
    .innerJoin(customers, eq(customers.id, invoices.customerId))
    .where(and(isNotNull(commissions.maturesOn), gte(invoices.paidOn, year)))
    .groupBy(customers.currency);
  const all = yield* read.$count(affiliates);
  const reached = yield* read.$count(affiliates, has(affiliates, "reached"));
  const { code, decimals } = yield* Currencies.standard;
  return {
    isOn: settings.affiliates,
    commission: settings.commission,
    minimum: { amount: inDefault(settings.minimumPayout), currency: { code, decimals } },
    counts: { all, reached, below: all - reached },
    money: Array.flatMap(currencies, (currency) => {
      const theirs = Array.findFirst(earned, (sum) => sum.code === currency.code);
      const from = Array.findFirst(brought, (sum) => sum.code === currency.code);
      if (Option.isNone(theirs) && Option.isNone(from)) return [];
      const money = (amount: Amount.Amount): Money => ({ amount, currency });
      const { maturing, paidOut, payable } = Option.getOrElse(theirs, () => ({
        payable: Amount.zero,
        maturing: Amount.zero,
        paidOut: Amount.zero,
      }));
      return [
        {
          payable: money(payable),
          maturing: money(maturing),
          paidOut: money(paidOut),
          brought: money(Option.match(from, { onNone: () => Amount.zero, onSome: Struct.get("amount") })),
        },
      ];
    }),
  } satisfies AffiliateFigures;
}).pipe(Effect.withSpan("Affiliates.figures"));

/** So many days on which more can be paid out are shown beforehand. */
const shownDays = 3;

/** An affiliate as staff see them. */
export const staffView = Effect.fn("Affiliates.staffView")(function* (id: AffiliateId) {
  const { read } = yield* Database;
  const { settings, today } = yield* Office;
  const { commissions } = tables;
  const affiliate = yield* asked(first(select({ id })));
  const { maturesOn } = commissions;
  const ahead = yield* read
    .select({
      on: sql`${maturesOn}`.mapWith(maturesOn),
      amount: sql`sum(${commissions.amount})`.mapWith(commissions.amount),
    })
    .from(commissions)
    .where(and(eq(commissions.affiliateId, id), eq(commissions.reversed, false), gt(maturesOn, today)))
    .groupBy(maturesOn)
    .orderBy(maturesOn)
    .limit(shownDays);
  return {
    ...entryOf(affiliate, settings),
    ...termsOf(affiliate, settings),
    link: yield* affiliateLink(affiliate.code),
    isAgreed: affiliate.commission !== null,
    ahead: Array.map(ahead, ({ amount, on }) => ({ on, amount: { amount, currency: affiliate.customer.money } })),
    createdAt: affiliate.createdAt,
  } satisfies StaffAffiliateView;
});

/** The least that the account can have paid out. */
export const minimumNow = Effect.gen(function* () {
  const { currency } = yield* Account;
  const { settings } = yield* Office;
  return yield* Currencies.local(settings.minimumPayout, currency);
});

/** The account as an affiliate, if it is one. */
export const current = Effect.gen(function* () {
  const { customer } = yield* Account;
  const { settings } = yield* Office;
  const affiliate = yield* first(select({ customerId: customer.id }));
  return affiliate === undefined ? undefined : entryOf(affiliate, settings);
});

/** What the account earns with a product, or with those of which nothing is said. It need not be an affiliate yet. */
export const termsNow = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const { settings } = yield* Office;
  const agreed = (yield* read.query.affiliates.findFirst({
    where: { customerId: customer.id },
    columns: { commission: true, recurring: true },
  })) ?? { commission: null, recurring: false };
  return {
    usual: termsOf(agreed, settings),
    withProduct: (product: { readonly commission: ProductCommission | null }) => termsFor(agreed, product, settings),
  };
});

const selectCommissions = Effect.fnUntraced(function* (
  affiliate: { readonly id?: AffiliateId; readonly customerId?: CustomerId },
  { before }: CommissionFilter,
  limit?: number,
) {
  const { read } = yield* Database;
  const { invoiceItems, referrals } = tables;
  const found = yield* read.query.commissions.findMany({
    where: { id: after(before), affiliate: { id: given(affiliate.id), customerId: given(affiliate.customerId) } },
    with: {
      affiliate: { columns: {}, with: { customer: ofCustomer } },
      invoice: { ...ofInvoice, with: { customer: ofCustomer } },
      referral: {
        columns: {},
        with: { service: ofService },
      },
    },
    extras: {
      isRenewal: (commission) => sql<boolean>`exists (select from ${tables.commissions} as earlier
        where earlier.referral_id = ${commission.referralId} and earlier.id < ${commission.id})`,
      /** What is left of its lines, or what they were at first if they do not tell any more what they were for. */
      rest: (commission) =>
        sql`(select coalesce(sum(${invoiceItems.amount} - ${invoiceItems.credited}), ${commission.price}, 0)
          from ${invoiceItems} join ${referrals} on ${referrals.serviceId} = ${invoiceItems.serviceId}
          where ${referrals.id} = ${commission.referralId} and ${invoiceItems.invoiceId} = ${commission.invoiceId}
            and ${invoiceItems.standing} = 'billed')`.mapWith(invoiceItems.amount),
    },
    orderBy: { id: "desc" },
    ...(limit === undefined ? {} : { limit }),
  });
  return Array.map(found, ({ affiliate: { customer }, amount, invoice, referral: { service }, ...commission }) => {
    const named = service === null ? null : serviceName(service);
    const { money: currency, ...payer } = invoice.customer;
    const entry: CommissionEntry = {
      id: commission.id,
      maturesOn: amount > 0 ? commission.maturesOn : null,
      ...Struct.pick(commission, ["isRenewal", "rate", "reversed", "createdAt"]),
      product: named?.product ?? null,
      paid: { amount: commission.maturesOn === null ? Amount.zero : commission.rest, currency },
      amount: { amount, currency: customer.money },
    };
    const details: StaffCommissionEntry = {
      ...entry,
      service: named,
      invoice: Struct.omit(invoice, ["customer"]),
      customer: payer,
    };
    return { entry, details };
  });
});

/** What the account has earned, the latest first. */
export const commissionList = Effect.fn("Affiliates.commissionList")(function* (filter: CommissionFilter) {
  const { customer } = yield* Account;
  const found = yield* selectCommissions({ customerId: customer.id }, filter, size + 1);
  return pageOf(Array.map(found, Struct.get("entry")));
});

/** All that the account has ever earned, the latest first. */
export const allCommissions = Effect.gen(function* () {
  const { customer } = yield* Account;
  return Array.map(yield* selectCommissions({ customerId: customer.id }, {}), Struct.get("entry"));
}).pipe(Effect.withSpan("Affiliates.allCommissions"));

/** What an affiliate has earned, and from whom, the latest first. */
export const staffCommissionList = Effect.fn("Affiliates.staffCommissionList")(function* (
  id: AffiliateId,
  filter: CommissionFilter,
) {
  return pageOf(Array.map(yield* selectCommissions({ id }, filter, size + 1), Struct.get("details")));
});

const selectPayouts = Effect.fnUntraced(function* (
  affiliate: { readonly id?: AffiliateId; readonly customerId?: CustomerId },
  { before }: PayoutFilter,
) {
  const { read } = yield* Database;
  const found = yield* read.query.payouts.findMany({
    where: { id: after(before), affiliate: { id: given(affiliate.id), customerId: given(affiliate.customerId) } },
    with: { affiliate: { columns: {}, with: { customer: ofCustomer } } },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  return pageOf(
    Array.map(found, ({ affiliate: { customer }, amount, id, paidOn, reference }): PayoutEntry => ({
      id,
      amount: { amount, currency: customer.money },
      reference,
      paidOn,
    })),
  );
});

/** What the account got as an affiliate, the latest first. */
export const payoutList = Effect.fn("Affiliates.payoutList")(function* (filter: PayoutFilter) {
  const { customer } = yield* Account;
  return yield* selectPayouts({ customerId: customer.id }, filter);
});

/** What an affiliate got, the latest first. */
export const staffPayoutList = Effect.fn("Affiliates.staffPayoutList")((id: AffiliateId, filter: PayoutFilter) =>
  selectPayouts({ id }, filter),
);

/** What was bought through an affiliate, the latest first, and what it has brought them. */
export const brought = Effect.fn("Affiliates.brought")(function* (id: AffiliateId, { before }: BroughtFilter) {
  const { read } = yield* Database;
  const { commissions } = tables;
  const found = yield* read.query.referrals.findMany({
    where: { id: after(before), affiliateId: id },
    with: {
      affiliate: { columns: {}, with: { customer: ofCustomer } },
      service: { ...ofService, with: { ...ofService.with, customer: ofCustomer } },
    },
    extras: {
      payments: (referral) =>
        sql`(select count(*) from ${commissions} where ${commissions.referralId} = ${referral.id}
          and ${commissions.amount} > 0)`.mapWith(Number),
      commission: (referral) =>
        sql`(select coalesce(sum(${commissions.amount}), 0) from ${commissions}
          where ${commissions.referralId} = ${referral.id} and not ${commissions.reversed})`.mapWith(
          commissions.amount,
        ),
    },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  return pageOf(
    Array.map(found, ({ affiliate, commission, createdAt, id: referralId, payments, service }): BroughtEntry => ({
      id: referralId,
      bought:
        service === null ? null : { customer: Struct.omit(service.customer, ["money"]), service: serviceName(service) },
      payments,
      commission: { amount: commission, currency: affiliate.customer.money },
      createdAt,
    })),
  );
});

/** Counts someone who has followed the link of an affiliate: once a day for each of them, and only while there is a programme. */
export const visit = Effect.fn("Affiliates.visit")(function* (code: string) {
  const { read } = yield* Database;
  const { ip } = columns(yield* Actor);
  const { id } = yield* asked(
    Effect.orDie(read.query.affiliates.findFirst({ where: { code }, columns: { id: true } })),
  );
  const { settings } = yield* inquiry(Office);
  if (!settings.affiliates || !(yield* Limits.isFirst(["affiliate", id, Limits.visitorOf(ip)], "1 day"))) return;
  yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const { today } = yield* Office;
      const { affiliateVisits } = tables;
      yield* writer
        .insert(affiliateVisits)
        .values({ affiliateId: id, month: CalendarDate.startOfMonth(today), visitors: 1 })
        .onConflictDoUpdate({
          target: [affiliateVisits.affiliateId, affiliateVisits.month],
          set: { visitors: sql`${affiliateVisits.visitors} + 1` },
        });
    }),
  );
});

/** Runs an effect on the locked account of an affiliate. */
export const withAffiliate =
  (id: AffiliateId) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.gen(function* () {
      const writer = yield* Writer;
      const { customerId } = yield* asked(
        writer.query.affiliates.findFirst({ where: { id }, columns: { customerId: true } }),
      );
      return yield* withAccount(customerId)(effect);
    });

/** Runs an effect on the locked account of the affiliate who earned a commission. */
export const withEarnerOf =
  (id: CommissionId) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.gen(function* () {
      const writer = yield* Writer;
      const { affiliateId } = yield* asked(
        writer.query.commissions.findFirst({ where: { id }, columns: { affiliateId: true } }),
      );
      return yield* withAffiliate(affiliateId)(effect);
    });

/** Agrees with the affiliate of the account on what they earn from now on. Without terms, it is what all others earn. */
export const agree = Effect.fn("Affiliates.agree")(function* (terms: AffiliateTerms | null) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { affiliates } = tables;
  const { code } = yield* known(
    first(
      writer
        .update(affiliates)
        .set(terms ?? { commission: null, recurring: false })
        .where(eq(affiliates.customerId, customer.id))
        .returning({ code: affiliates.code }),
    ),
  );
  yield* auditAccount({ _tag: "RecordSaved", record: "affiliate", name: code });
});

/** Changes what an affiliate has with the operator: the code of the link, and what they earn. */
export const change = Effect.fn("Affiliates.change")(function* ({ code, terms }: AffiliateChange) {
  yield* rename({ code });
  yield* agree(terms);
});

/** Lets the affiliate have a commission at once, also one that staff have taken back. */
export const approve = Effect.fn("Affiliates.approve")(function* (id: CommissionId) {
  const writer = yield* Writer;
  const { today } = yield* Office;
  const { commissions } = tables;
  const commission = yield* asked(writer.query.commissions.findFirst({ where: { id } }));
  const { amount, maturesOn } = commission;
  if (amount <= 0 || maturesOn === null) return yield* Ledger.refuse("commission_worthless");
  yield* writer
    .update(commissions)
    .set({ maturesOn: CalendarDate.min(maturesOn, today), reversed: false })
    .where(eq(commissions.id, id));
  return yield* auditAccount({ _tag: "CommissionApproved", amount: yield* accountMoney(amount) });
});

/** Takes a commission back. If it was paid out already, the next ones make up for it. */
export const reverse = Effect.fn("Affiliates.reverse")(function* (id: CommissionId) {
  const writer = yield* Writer;
  const { commissions } = tables;
  const { amount } = yield* asked(
    first(
      writer
        .update(commissions)
        .set({ reversed: true })
        .where(eq(commissions.id, id))
        .returning({ amount: commissions.amount }),
    ),
  );
  yield* auditAccount({ _tag: "CommissionReversed", amount: yield* accountMoney(amount) });
});

/** What the account can have paid out as an affiliate. */
export const payableNow = Effect.gen(function* () {
  const { customer } = yield* Account;
  const affiliate = yield* asked(first(select({ customerId: customer.id })));
  return { affiliateId: affiliate.id, payable: payableOf(affiliate) };
});

/** Pays what the account has earned as an affiliate into its credit, or a part of it. Only staff pay out less than the minimum. */
export const payOut = Effect.fn("Affiliates.payOut")(function* (part?: PayoutToCredit) {
  const writer = yield* Writer;
  const actor = yield* Actor;
  const { today } = yield* Office;
  const { customer } = yield* Account;
  const { affiliateId, payable } = yield* payableNow;
  const minimum = actor._tag === "Admin" && !asCustomer(actor) ? Amount.zero : yield* minimumNow;
  const wanted = part?.amount ?? payable;
  if (wanted <= 0 || wanted < minimum) return yield* Ledger.refuse("payout_below_minimum");
  if (wanted > payable) return yield* Ledger.refuse("payout_exceeds_commission");
  yield* writer.insert(tables.payouts).values({ affiliateId, amount: wanted, paidOn: today });
  yield* Ledger.grant(wanted, { _tag: "Commission" });
  const amount = yield* accountMoney(wanted);
  yield* mailCustomer(customer.id, { _tag: "CommissionPaid", amount });
  return yield* auditAccount({ _tag: "CommissionPaid", amount });
});

/** Whether something has happened within some days, as the clocks of the operator count them. */
export const during = (span: Span) =>
  Effect.map(
    Office,
    ({ settings }) =>
      ({ createdAt }: { readonly createdAt: SQLWrapper }) =>
        within(createdAt, { ...span, zone: DateTime.zoneToString(settings.timeZone) }),
  );

/** The affiliates who were not told yet what the last month has brought, as far as it has brought anything. */
export const untold = Effect.gen(function* () {
  const { read } = yield* Database;
  const { settings, today } = yield* Office;
  if (!settings.affiliates) return [];
  const span = usualSpans(today).last_month;
  const isThen = yield* during(span);
  const { affiliates, commissions, customers, payouts, referrals } = tables;
  const has = (table: typeof commissions | typeof payouts | typeof referrals, condition?: SQL) =>
    sql`exists (select from ${table} where ${and(eq(table.affiliateId, affiliates.id), isThen(table), condition)})`;
  return yield* read
    .select({ id: affiliates.id, customerId: affiliates.customerId })
    .from(affiliates)
    .innerJoin(customers, and(eq(customers.id, affiliates.customerId), ne(customers.status, "closed")))
    .where(
      and(
        or(isNull(affiliates.toldUntil), lt(affiliates.toldUntil, span.until)),
        or(
          has(referrals),
          has(commissions, and(eq(commissions.reversed, false), gt(commissions.amount, Amount.zero))),
          has(payouts),
        ),
      ),
    );
}).pipe(Effect.withSpan("Affiliates.untold"));

/** Tells the affiliate of the account what the last month has brought. */
export const tellMonth = Effect.fn("Affiliates.tellMonth")(function* (id: AffiliateId) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { today } = yield* Office;
  const { affiliates } = tables;
  const span = usualSpans(today).last_month;
  yield* writer.update(affiliates).set({ toldUntil: span.until }).where(eq(affiliates.id, id));
  yield* mailCustomer(customer.id, { _tag: "AffiliateMonthly", affiliateId: id, span });
});

/** What was ordered through an affiliate in some days, and earned and paid out, beside what they have now. */
export const figuresOf = Effect.fn("Affiliates.figuresOf")(function* (id: AffiliateId, span: Span) {
  const { read } = yield* Database;
  const isThen = yield* during(span);
  const { commissions, payouts, referrals } = tables;
  const affiliate = yield* asked(first(select({ id })));
  const { customer, maturing } = affiliate;
  const currency = customer.money;
  const totalOf = ({ amount }: typeof commissions | typeof payouts) => sql`coalesce(sum(${amount}), 0)`.mapWith(amount);
  const earned = yield* known(
    first(
      read
        .select({ amount: totalOf(commissions) })
        .from(commissions)
        .where(and(eq(commissions.affiliateId, id), eq(commissions.reversed, false), isThen(commissions))),
    ),
  );
  const paidOut = yield* known(
    first(
      read
        .select({ amount: totalOf(payouts) })
        .from(payouts)
        .where(and(eq(payouts.affiliateId, id), isThen(payouts))),
    ),
  );
  return {
    referred: yield* read.$count(referrals, and(eq(referrals.affiliateId, id), isThen(referrals))),
    earned: { ...earned, currency },
    paidOut: { ...paidOut, currency },
    payable: { amount: payableOf(affiliate), currency },
    maturing: { amount: maturing, currency },
  };
});

/** Notes what staff have paid to the affiliate of the account by themselves. */
export const note = Effect.fn("Affiliates.note")(function* ({
  amount,
  paidOn,
  reference,
}: Pick<CommissionPayout, "amount"> & Pick<CommissionPayouts, "paidOn" | "reference">) {
  const writer = yield* Writer;
  const { today } = yield* Office;
  if (paidOn > today) return yield* Ledger.refuse("payment_in_future");
  const { affiliateId, payable } = yield* payableNow;
  if (amount > payable) return yield* Ledger.refuse("payout_exceeds_commission");
  yield* writer.insert(tables.payouts).values({ affiliateId, amount, reference, paidOn });
  return yield* auditAccount({ _tag: "CommissionSettled", amount: yield* accountMoney(amount), reference });
});

/** Pays the affiliate of the account in one way or another. Whoever gets a transfer is told where to look for it. */
const pay = Effect.fn("Affiliates.pay")(function* (
  { amount, way }: Omit<CommissionPayout, "id">,
  { paidOn, reference }: Pick<CommissionPayouts, "paidOn" | "reference">,
) {
  if (way === "credit") return yield* payOut({ amount });
  const { customer } = yield* Account;
  const { payoutAccount } = customer;
  if (way === "bank" && payoutAccount === null) return yield* Ledger.refuse("payout_without_account");
  yield* note({ amount, paidOn, reference });
  if (way === "bank" && payoutAccount !== null) {
    const money = yield* accountMoney(amount);
    yield* mailCustomer(customer.id, {
      _tag: "PayoutSent",
      amount: money,
      account: endingOf(payoutAccount),
      reference,
    });
  }
  return undefined;
});

/** Pays several affiliates at once, and answers who was refused. */
export const paySeveral = Effect.fn("Affiliates.paySeveral")(function* ({ payouts, ...paid }: CommissionPayouts) {
  const refused = yield* Several.each(payouts, ({ id, ...payout }) => operation(withAffiliate(id)(pay(payout, paid))));
  return Array.map(refused, ({ id: { id }, ...refusal }) => ({ id, ...refusal }));
});

/** What some affiliates are to have sent to their accounts, which is no more than they can have paid out now. */
export const transfers = Effect.fn("Affiliates.transfers")(function* ({
  affiliates: ids,
  amounts,
}: Pick<TransferFile, "affiliates" | "amounts">) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const found = yield* read.query.affiliates.findMany({
    where: { id: { in: [...ids] } },
    with: { customer: { columns: { payoutAccount: true }, with: { money: true } } },
    extras: sums(today),
  });
  return yield* Effect.forEach(
    Array.zip(ids, amounts),
    Effect.fnUntraced(function* ([id, amount]) {
      const { customer, ...affiliate } = yield* asked(
        Effect.succeed(Option.getOrUndefined(Array.findFirst(found, (one) => one.id === id))),
      );
      const { money: currency, payoutAccount: account } = customer;
      if (account === null) return yield* Ledger.refuse("payout_without_account");
      if (amount > payableOf(affiliate)) return yield* Ledger.refuse("payout_exceeds_commission");
      return { account, amount: { amount, currency } } satisfies Transfer;
    }),
  );
});
