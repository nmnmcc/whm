/** Which taxes someone pays, and what comes off the prices that contain others. */
import { Array, Effect, Option, pipe, Predicate, Record, Struct } from "effect";

import { Amount } from "#domain/Amount";
import type { ContactId, CustomerId } from "#domain/Ids";
import * as Tax from "#domain/Tax";
import { taxation, type Taxed, type TaxRuleView } from "#domain/TaxRules";
import { catalogs } from "#localization/Catalogs";

import { remembering } from "./database/Changes.ts";
import { Database } from "./database/Database.ts";
import * as Issuing from "./Issuing.ts";
import { Office } from "./Operation.ts";

const rules = remembering<ReadonlyArray<TaxRuleView>>()(
  "rules",
  Database.use(({ read }) => read.query.taxRules.findMany()).pipe(Effect.orDie, Effect.withSpan("Taxes.rules")),
);

const reverseCharge = Record.map(catalogs, ({ document }) => document.reverseCharge);

/** How the operator charges taxes now. */
export const now = Effect.gen(function* () {
  const { settings } = yield* Office;
  return taxation(yield* rules, settings, reverseCharge);
});

/** The taxes that the prices of domains contain. Nothing if they come on top, or if there are none on domains. */
export const inDomains = Effect.gen(function* () {
  const { settings } = yield* Office;
  return settings.taxDomains ? (yield* now).contained : null;
});

/** The taxes that someone pays now, and those that prices contain without them paying any. */
export const of = (who: Taxed) =>
  Effect.map(now, ({ policyFor, reliefFor }) => {
    const taxes = policyFor(who);
    return { taxes, relief: reliefFor(taxes) };
  });

type Payer = Issuing.Payer & Taxed & { readonly payerId: ContactId | null };

/**
 * What decides the taxes of an account, which follow whoever pays for it. The number of a
 * contact who pays counts as confirmed if it is the one that was confirmed for the account.
 */
export const taxedOf = Effect.fn("Taxes.taxedOf")(function* (customer: Payer) {
  const { address, taxId } = yield* Issuing.payerOf(customer);
  return { ...customer, address, taxId };
});

/** The taxes of an account. */
export const ofAccount = Effect.fn("Taxes.ofAccount")(function* (customer: Payer) {
  return yield* of(yield* taxedOf(customer));
});

/** The customers who do not pay the taxes that prices contain, and the share of such a price that they pay. */
export interface Relieved {
  readonly customers: ReadonlyArray<CustomerId>;
  readonly share: number;
}

export const nobody: Relieved = { customers: [], share: 1 };

/** Everybody to whom that applies now. */
export const relieved = Effect.gen(function* () {
  const { read } = yield* Database;
  const { contained, policyFor } = yield* now;
  if (Predicate.isNull(contained)) return nobody;
  const customers = yield* read.query.customers.findMany({
    columns: { id: true, address: true, taxExempt: true, taxId: true, confirmedTaxId: true, payerId: true },
  });
  // The taxes of an account follow the contact who pays for it, if there is one.
  const payers = yield* read.query.contacts.findMany({
    where: { id: { in: Array.filter(Array.map(customers, Struct.get("payerId")), Predicate.isNotNull) } },
    columns: { id: true, address: true, taxId: true },
  });
  const paying = (customer: (typeof customers)[number]): Taxed =>
    Option.match(
      Array.findFirst(payers, ({ id }) => id === customer.payerId),
      { onNone: () => customer, onSome: ({ address, taxId }) => ({ ...customer, address, taxId }) },
    );
  const much = Amount.make(1_000_000_000);
  return {
    customers: pipe(
      customers,
      Array.filter((customer) => Tax.isFree(policyFor(paying(customer)))),
      Array.map(Struct.get("id")),
    ),
    share: Tax.net(contained, much) / much,
  } satisfies Relieved;
}).pipe(Effect.withSpan("Taxes.relieved"));
