/**
 * Names for which registries want more than for others. What a registrar asks
 * for one is written down when somebody looks for it. With the margin of the
 * operator, that is what its customer pays.
 */
import { and, eq, inArray, ne } from "drizzle-orm";
import { Array, DateTime, Effect, Equal, HashMap, Option, pipe, Predicate, Struct } from "effect";

import type { Amount } from "#domain/Amount";
import { type Cost, type PremiumCosts, premiumMarkup, stepsOf } from "#domain/Costs";
import { agree } from "#domain/Discount";
import type { Quoted } from "#domain/Money";
import type { HostName } from "#domain/Text";

import * as Currencies from "./Currencies.ts";
import { Database, Writer } from "./database/Database.ts";
import { domains, premiumNames } from "./database/schema/index.ts";
import type * as Domains from "./Domains.ts";
import { Account, Office, operation } from "./Operation.ts";
import * as Taxes from "./Taxes.ts";

/** What a year costs whoever orders such a name, before any discount. */
export interface PremiumPrices {
  readonly register: Amount;
  readonly renew: Amount;
}

/** Tells what premium names cost in a currency. Nothing as long as the operator does not sell them. */
export const pricer = Effect.gen(function* () {
  const { premiumDomains } = (yield* Office).settings;
  const own = yield* Currencies.standard;
  const exchange = Currencies.exchange(yield* Currencies.list);
  const contained = yield* Taxes.inDomains;
  const inOne = (cost: Cost, to: Quoted): Amount | null => {
    const usual = exchange(cost, own);
    const there = exchange(cost, to);
    return Predicate.isNull(premiumDomains) || Predicate.isNull(usual) || Predicate.isNull(there)
      ? null
      : stepsOf(there, { markup: premiumMarkup(usual, premiumDomains), ending: null }, { contained, own, to }).price;
  };
  return (costs: PremiumCosts, to: Quoted): PremiumPrices | null => {
    const register = inOne(costs.register, to);
    const renew = inOne(costs.renew, to);
    return Predicate.isNull(register) || Predicate.isNull(renew) ? null : { register, renew };
  };
});

/** Prices that were found before this are forgotten. Each is asked for again before the name is ordered. */
export const outdated = DateTime.subtract({ days: 30 });

/** What registrars asked for some names when somebody looked for them last. */
export const recent = Effect.fnUntraced(function* (names: ReadonlyArray<HostName>) {
  const { read } = yield* Database;
  const { now } = yield* Office;
  const found =
    names.length === 0
      ? []
      : yield* read.query.premiumNames.findMany({
          where: { name: { in: [...names] }, foundAt: { gt: outdated(now) } },
        });
  return HashMap.fromIterable(Array.map(found, ({ costs, name }) => [name, costs] as const));
});

interface Answer {
  readonly name: HostName;
  readonly costs: PremiumCosts | null;
}

/** Writes down what registrars ask for names now. Gives those for which they asked something else before. */
export const note = (answers: ReadonlyArray<Answer>) =>
  operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const { now } = yield* Office;
      const names = Array.map(answers, Struct.get("name"));
      const before = yield* recent(names);
      yield* writer.delete(premiumNames).where(inArray(premiumNames.name, names));
      const premium = Array.flatMap(answers, ({ costs, name }) =>
        Predicate.isNull(costs) ? [] : [{ name, costs, foundAt: now }],
      );
      if (premium.length > 0) yield* writer.insert(premiumNames).values(premium).onConflictDoNothing();
      return pipe(
        answers,
        Array.filter(({ costs, name }) => !Equal.equals(Option.getOrNull(HashMap.get(before, name)), costs)),
        Array.map(Struct.get("name")),
      );
    }),
  );

/** Makes the price of a domain's renewals from what its registrar asks, by the margin and the rates of today. */
export const reprice = Effect.fn("Premiums.reprice")(function* ({
  id,
  premium,
}: Pick<Domains.Domain, "id" | "premium">) {
  const writer = yield* Writer;
  const { currency } = yield* Account;
  const prices = Predicate.isNull(premium) ? null : (yield* pricer)(premium, currency);
  if (Predicate.isNull(prices)) return;
  const recurringAmount = agree(prices.renew);
  yield* writer
    .update(domains)
    .set({ recurringAmount })
    .where(and(eq(domains.id, id), ne(domains.recurringAmount, recurringAmount)));
});
