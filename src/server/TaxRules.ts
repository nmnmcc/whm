/** The taxes of countries and their parts: what staff see and change of them. `Taxes.ts` applies them. */
import { eq } from "drizzle-orm";
import { Array, Effect, HashMap, Option, pipe, Predicate, Record } from "effect";

import { database, memberStates, untaxedAreas } from "#domain/EuropeanUnion";
import type { TaxRuleId } from "#domain/Ids";
import { type Rate, zero } from "#domain/Rate";
import type { TaxRuleInput } from "#domain/TaxRules";
import type { CountryCode } from "#domain/Text";
import type { Translated } from "#domain/Translated";
import { catalogs } from "#localization/Catalogs";

import { logged } from "./Catalog.ts";
import { Database, Writer } from "./database/Database.ts";
import { taxRules } from "./database/schema/index.ts";
import { askTaxRates } from "./Jobs.ts";
import * as Modules from "./Modules.ts";
import { refused } from "./modules/ModuleError.ts";
import { StandardRates } from "./modules/StandardRates.ts";
import { asked, audit, first, inquiry, known, office, operation } from "./Operation.ts";
import { verifyArea } from "./Places.ts";

/** All rules, those of a country together. */
export const list = Database.use(({ read }) =>
  read.query.taxRules.findMany({ orderBy: { country: "asc", area: "asc", level: "asc" } }),
).pipe(Effect.withSpan("TaxRules.list"));

/** A rule that follows the published rate does not keep another one that was typed in. */
const followSoon = ({ follows }: TaxRuleInput) => (follows ? askTaxRates : Effect.void);

/** A rule as it is kept, with its country checked with its area, as that of an address is. */
const placed = Effect.fnUntraced(function* (input: TaxRuleInput) {
  // A rule for everywhere has no area either.
  if (input.country === null) return { ...input, country: null, area: null };
  const { area, country } = yield* verifyArea({ country: input.country, area: input.area ?? "" });
  return { ...input, country, area: input.area === null ? null : area };
});

export const add = Effect.fn("TaxRules.add")(function* (input: TaxRuleInput) {
  const writer = yield* Writer;
  const rule = yield* placed(input);
  const { id } = yield* known(first(writer.insert(taxRules).values(rule).returning({ id: taxRules.id })));
  yield* logged("RecordSaved", "taxRule", input.name);
  yield* followSoon(input);
  return id;
});

export const edit = Effect.fn("TaxRules.edit")(function* (id: TaxRuleId, input: TaxRuleInput) {
  const writer = yield* Writer;
  const rule = yield* placed(input);
  yield* asked(first(writer.update(taxRules).set(rule).where(eq(taxRules.id, id)).returning({ id: taxRules.id })));
  yield* logged("RecordSaved", "taxRule", input.name);
  yield* followSoon(input);
});

export const remove = Effect.fn("TaxRules.remove")(function* (id: TaxRuleId) {
  const writer = yield* Writer;
  const { name } = yield* asked(
    first(writer.delete(taxRules).where(eq(taxRules.id, id)).returning({ name: taxRules.name })),
  );
  yield* logged("RecordDeleted", "taxRule", name);
});

/** The rates that the member states of the European Union have today. */
const published = Effect.gen(function* () {
  const { on } = yield* StandardRates;
  const { today } = yield* office;
  return yield* on(today).pipe(Modules.logged(database, "rates", today, Modules.nothing));
});

/** What the European Union lacks: the states without a rule for their first tax, and the same for its untaxed areas. */
const missing = Database.use(({ read }) =>
  Effect.map(read.query.taxRules.findMany({ where: { level: 1, country: { isNotNull: true } } }), (rules) => ({
    countries: Array.filter(
      memberStates,
      (state) => !Array.some(rules, ({ area, country }) => country === state && Predicate.isNull(area)),
    ),
    areas: Array.filter(
      untaxedAreas,
      (place) => !Array.some(rules, ({ area, country }) => country === place.country && area === place.area),
    ),
  })),
);

/** What the tax is called that most countries have. */
const valueAddedTax = Record.map(catalogs, ({ document }) => document.valueAddedTax);

/** Adds the value added tax of the country in which the operator is. */
export const addOwn = (country: CountryCode, rate: Rate) =>
  add({ level: 1, name: valueAddedTax, country, area: null, rate, follows: false });

export const unionProposal = Effect.map(missing, ({ countries }) => ({
  name: valueAddedTax,
  countries,
})).pipe(Effect.withSpan("TaxRules.unionProposal"));

/** Adds a rule for every member state of the European Union that has none. Those that are there stay as they are. */
export const addUnion = Effect.fn("TaxRules.addUnion")(function* (name: Translated) {
  const rates = yield* published;
  yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const { areas, countries } = yield* missing;
      const states = yield* Effect.forEach(countries, (country) => verifyArea({ country, area: "" }));
      const untaxed = yield* Effect.forEach(areas, (place) => verifyArea(place));
      const rules = [
        ...Array.getSomes(
          Array.map(states, ({ country }) =>
            Option.map(HashMap.get(rates, country), (rate) => ({ country, area: null, rate, follows: true })),
          ),
        ),
        ...Array.map(untaxed, (place) => ({ ...place, rate: zero, follows: false })),
      ];
      if (!Array.isReadonlyArrayNonEmpty(rules)) return;
      yield* writer.insert(taxRules).values(Array.map(rules, (rule) => ({ ...rule, name, level: 1 as const })));
      yield* audit({ _tag: "UnionRulesAdded", rules: rules.length });
    }),
  );
});

/** The rules that follow the published rates. */
export const followers = Database.use(({ read }) => read.query.taxRules.findMany({ where: { follows: true } }));

/**
 * Gives the rules that follow the published rates those of today, and answers how many these are. Nobody is asked if
 * there are none.
 */
export const follow = Effect.gen(function* () {
  const following = (yield* inquiry(followers)).length;
  if (following === 0) return 0;
  const rates = yield* published;
  const without = yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const all = yield* followers;
      const left = yield* Effect.forEach(
        Array.filter(all, (rule): rule is typeof rule & { country: CountryCode } => Predicate.isNotNull(rule.country)),
        ({ country, id, rate: before }) =>
          Option.match(HashMap.get(rates, country), {
            onNone: () => Effect.succeedSome(country),
            onSome: (rate) =>
              rate === before
                ? Effect.succeedNone
                : pipe(
                    writer.update(taxRules).set({ rate }).where(eq(taxRules.id, id)),
                    Effect.andThen(audit({ _tag: "TaxRateChanged", country, before, rate })),
                    Effect.as(Option.none()),
                  ),
          }),
      );
      return Array.getSomes(left);
    }),
  );
  yield* Effect.when(
    refused(`TEDB does not tell the usual rate of ${Array.join(without, ", ")}.`),
    Effect.succeed(without.length > 0),
  );
  return following;
}).pipe(Effect.withSpan("TaxRules.follow"));
