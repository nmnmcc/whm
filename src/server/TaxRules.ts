/** The taxes of countries and their parts: what staff see and change of them. `Taxes.ts` applies them. */
import { count, eq, sql } from "drizzle-orm";
import { Array, Effect, HashMap, Number, Option, Predicate, Record } from "effect";

import { Refused } from "#domain/Errors";
import { database, memberStates, untaxedAreas } from "#domain/EuropeanUnion";
import type { TaxRuleId } from "#domain/Ids";
import { type Rate, zero } from "#domain/Rate";
import { type RateSource, ruleAt, type TaxRuleInput, type TaxRuleView, type UnionRules } from "#domain/TaxRules";
import type { CountryCode } from "#domain/Text";
import { catalogs } from "#localization/Catalogs";

import { logged } from "./Catalog.ts";
import { Database, Writer } from "./database/Database.ts";
import { customers, taxRules } from "./database/schema/index.ts";
import * as Modules from "./Modules.ts";
import { refused } from "./modules/ModuleError.ts";
import { StandardRates } from "./modules/StandardRates.ts";
import { asked, audit, first, inquiry, known, office, operation } from "./Operation.ts";
import { verifyArea } from "./Places.ts";

/** Where a rule has its rate from. */
const sourceOf = ({ follows, rate }: Pick<typeof taxRules.$inferSelect, "follows" | "rate">): RateSource =>
  follows === null ? { _tag: "Fixed", rate } : { _tag: "Published", country: follows };

/** How many accounts are at each place. Those without an address count where the operator is. */
const residents = Database.use(({ read }) => {
  const country = sql<CountryCode | null>`${customers.address} ->> 'country'`;
  const area = sql<string | null>`${customers.address} ->> 'area'`;
  return read.select({ country, area, count: count() }).from(customers).groupBy(country, area);
});

/** All rules, those of a country together, with how many accounts each applies to. */
export const list = Effect.gen(function* () {
  const { read } = yield* Database;
  const { settings } = yield* office;
  const [rules, regions] = yield* Effect.all(
    [read.query.taxRules.findMany({ orderBy: { country: "asc", area: "asc", level: "asc" } }), residents],
    { concurrency: "unbounded" },
  );
  const home = settings.companyAddress ?? { country: null, area: "" };
  return Array.map(rules, ({ follows, ...rule }): TaxRuleView => ({
    ...rule,
    source: sourceOf({ follows, rate: rule.rate }),
    customers: Number.sumAll(
      Array.map(regions, ({ area, count: accounts, country }) =>
        Option.exists(
          ruleAt(rules, country === null ? home : { country, area: area ?? "" }, rule.level),
          ({ id }) => id === rule.id,
        )
          ? accounts
          : 0,
      ),
    ),
  }));
}).pipe(Effect.withSpan("TaxRules.list"));

/** The rates that the member states of the European Union have today. */
const published = Effect.gen(function* () {
  const { on } = yield* StandardRates;
  const { today } = yield* office;
  return yield* on(today).pipe(Modules.logged(database, "rates", today, Modules.nothing));
});

/** The rate that a state has published for today. */
const rateOf = Effect.fnUntraced(function* (country: CountryCode) {
  const found = HashMap.get(yield* published, country);
  return yield* Effect.mapError(Effect.fromOption(found), () => new Refused({ rule: "tax_rate_not_published" }));
});

/** A rule as it is kept, with its country checked with its area, as that of an address is. */
const placed = Effect.fnUntraced(function* ({ source, ...input }: TaxRuleInput) {
  const kept = { ...input, follows: source._tag === "Fixed" ? null : source.country };
  // A rule for everywhere has no area either.
  if (input.country === null) return { ...kept, country: null, area: null };
  const { area, country } = yield* verifyArea({ country: input.country, area: input.area ?? "" });
  return { ...kept, country, area: input.area === null ? null : area };
});

const insert = Effect.fnUntraced(function* (input: TaxRuleInput, rate: Rate) {
  const writer = yield* Writer;
  const rule = yield* placed(input);
  const { id } = yield* known(
    first(
      writer
        .insert(taxRules)
        .values({ ...rule, rate })
        .returning({ id: taxRules.id }),
    ),
  );
  yield* logged("RecordSaved", "taxRule", input.name);
  return id;
});

/** Adds a rule. The rate of one that follows a state is asked for before. */
export const add = Effect.fn("TaxRules.add")(function* (input: TaxRuleInput) {
  const { source } = input;
  const rate = source._tag === "Fixed" ? source.rate : yield* rateOf(source.country);
  return yield* operation(insert(input, rate));
});

export const edit = Effect.fn("TaxRules.edit")(function* (id: TaxRuleId, input: TaxRuleInput) {
  const { source } = input;
  const before = yield* inquiry(Database.use(({ read }) => asked(read.query.taxRules.findFirst({ where: { id } }))));
  const given =
    source._tag === "Fixed"
      ? { rate: source.rate }
      : // The rate of a state that it follows already is left to the daily work.
        before.follows === source.country
        ? {}
        : { rate: yield* rateOf(source.country) };
  yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const rule = { ...(yield* placed(input)), ...given };
      yield* asked(first(writer.update(taxRules).set(rule).where(eq(taxRules.id, id)).returning({ id: taxRules.id })));
      yield* logged("RecordSaved", "taxRule", input.name);
    }),
  );
});

export const remove = Effect.fn("TaxRules.remove")(function* (id: TaxRuleId) {
  const writer = yield* Writer;
  const { name } = yield* asked(
    first(writer.delete(taxRules).where(eq(taxRules.id, id)).returning({ name: taxRules.name })),
  );
  yield* logged("RecordDeleted", "taxRule", name);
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
  insert({ level: 1, name: valueAddedTax, country, area: null, source: { _tag: "Fixed", rate } }, rate);

export const unionProposal = Effect.map(missing, (places) => ({ name: valueAddedTax, ...places })).pipe(
  Effect.withSpan("TaxRules.unionProposal"),
);

/**
 * Adds a rule for every member state of the European Union that has none, with its own rate or for all of them that of
 * one state. Those that are there stay as they are.
 */
export const addUnion = Effect.fn("TaxRules.addUnion")(function* ({ name, rateOf: state }: UnionRules) {
  const rates = yield* published;
  yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const { areas, countries } = yield* missing;
      const states = yield* Effect.forEach(countries, (country) => verifyArea({ country, area: "" }));
      const untaxed = yield* Effect.forEach(areas, (place) => verifyArea(place));
      const rules = [
        ...Array.getSomes(
          Array.map(states, ({ country }) => {
            const follows = state ?? country;
            return Option.map(HashMap.get(rates, follows), (rate) => ({ country, area: null, rate, follows }));
          }),
        ),
        ...Array.map(untaxed, (place) => ({ ...place, rate: zero, follows: null })),
      ];
      if (!Array.isReadonlyArrayNonEmpty(rules)) return;
      yield* writer.insert(taxRules).values(Array.map(rules, (rule) => ({ ...rule, name, level: 1 as const })));
      yield* audit({ _tag: "UnionRulesAdded", rules: rules.length });
    }),
  );
});

/** The rules that follow the published rates. */
export const followers = Database.use(({ read }) =>
  read.query.taxRules.findMany({ where: { follows: { isNotNull: true } }, orderBy: { id: "asc" } }),
);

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
      const states = Array.dedupe(Array.getSomes(Array.map(all, ({ follows }) => Option.fromNullOr(follows))));
      const left = yield* Effect.forEach(states, (country) =>
        Option.match(HashMap.get(rates, country), {
          onNone: () => Effect.succeedSome(country),
          onSome: Effect.fnUntraced(function* (rate) {
            const late = Array.findFirst(all, (rule) => rule.follows === country && rule.rate !== rate);
            if (Option.isNone(late)) return Option.none();
            yield* writer.update(taxRules).set({ rate }).where(eq(taxRules.follows, country));
            yield* audit({ _tag: "TaxRateChanged", country, before: late.value.rate, rate });
            return Option.none();
          }),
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
