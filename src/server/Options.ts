/** The configurable options of products: what staff see and change of them. */
import { and, count, countDistinct, eq, inArray, notInArray, sql } from "drizzle-orm";
import { Array, Effect, Number, Option, Order, pipe, Predicate, Record, Struct } from "effect";

import { Amount } from "#domain/Amount";
import { NotFound } from "#domain/Errors";
import type { OptionGroupId, OptionId, OptionValueId } from "#domain/Ids";
import type { Currency } from "#domain/Money";
import {
  highest,
  type OptionGroupEntry,
  type OptionGroupInput,
  type OptionGroupView,
  type OptionInput,
  type ValueInput,
} from "#domain/Options";
import { PaidCycle } from "#domain/Prices";
import { LiveServiceStatus } from "#domain/Vocabulary";

import { logged, savePrices, shownPrice } from "./Catalog.ts";
import * as Currencies from "./Currencies.ts";
import { Database, Writer } from "./database/Database.ts";
import { optionGroupProducts, optionGroups, options, optionValues, services } from "./database/schema/index.ts";
import { asked, first, known } from "./Operation.ts";

type Priced = Effect.Success<typeof pricedGroups>[number];

/** The groups with what can be chosen of them now, and what that costs in the default currency. */
const pricedGroups = Effect.gen(function* () {
  const { read } = yield* Database;
  const { code: currency } = yield* Currencies.standard;
  return yield* read.query.optionGroups.findMany({
    orderBy: { id: "asc" },
    with: {
      products: { columns: { id: true } },
      options: {
        where: { hidden: false },
        orderBy: { position: "asc", id: "asc" },
        with: { values: { where: { hidden: false }, with: { prices: { where: { currency } } } } },
      },
    },
  });
});

const total = (amounts: ReadonlyArray<number>, currency: Currency) => ({
  amount: Amount.make(Number.sumAll(amounts)),
  currency,
});

/** What the options of a group add to a price at least and at most, in the shortest cycle in which one has a price. */
const adds = ({ options: all }: Priced, currency: Currency): OptionGroupEntry["adds"] => {
  const prices = Array.flatMap(all, ({ values }) => Array.flatMap(values, Struct.get("prices")));
  return pipe(
    PaidCycle.literals,
    Array.findFirst((cycle) => Array.some(prices, (price) => price.cycle === cycle)),
    Option.map((cycle) => {
      const each = Array.flatMap(all, ({ kind, values, ...range }) => {
        const costs = Array.map(values, (value) =>
          Option.match(
            Array.findFirst(value.prices, (price) => price.cycle === cycle),
            { onNone: () => 0, onSome: Struct.get("price") },
          ),
        );
        if (!Array.isReadonlyArrayNonEmpty(costs)) return [];
        const [cost] = costs;
        const most = highest(range);
        return [
          {
            select: { least: Array.min(costs, Order.Number), most: Array.max(costs, Order.Number) },
            toggle: { least: 0, most: cost },
            quantity: { least: cost * range.minimum, most: cost === 0 ? 0 : most === null ? null : cost * most },
          }[kind],
        ];
      });
      const limits = Array.map(each, Struct.get("most"));
      return {
        cycle,
        least: total(Array.map(each, Struct.get("least")), currency),
        most: Array.every(limits, Predicate.isNotNull) ? total(limits, currency) : null,
      };
    }),
    Option.getOrNull,
  );
};

export const list = Effect.gen(function* () {
  const { read } = yield* Database;
  const standard = yield* Currencies.standard;
  const groups = yield* pricedGroups;
  const id = sql<OptionGroupId>`${options.groupId}`;
  const having = yield* read
    .select({ id, services: countDistinct(services.id) })
    .from(services)
    .crossJoin(sql`lateral jsonb_array_elements(${services.choices}) as choice`)
    .innerJoin(optionValues, sql`${optionValues.id} = (choice ->> 'value')::uuid`)
    .innerJoin(options, eq(options.id, optionValues.optionId))
    .where(inArray(services.status, LiveServiceStatus.literals))
    .groupBy(id);
  return Array.map(groups, (group) => ({
    ...Struct.pick(group, ["id", "name"]),
    options: Array.map(group.options, Struct.get("name")),
    products: Array.map(group.products, Struct.get("id")),
    services: Option.match(
      Array.findFirst(having, (one) => one.id === group.id),
      { onNone: () => 0, onSome: Struct.get("services") },
    ),
    adds: adds(group, Struct.pick(standard, ["code", "decimals"])),
  })) satisfies ReadonlyArray<OptionGroupEntry>;
}).pipe(Effect.withSpan("Options.list"));

/** An ID for the database to keep, unless it shall make one. */
const kept = <Id>(id: Id | null) => (Predicate.isNull(id) ? {} : { id });

/**
 * Saves the options of a group. One that exists is only changed if it is in
 * this group and of the same kind.
 */
const saveOptions = Effect.fnUntraced(function* (groupId: OptionGroupId, given: ReadonlyArray<OptionInput>) {
  const writer = yield* Writer;
  const ids = Array.filter(Array.map(given, Struct.get("id")), Predicate.isNotNull);
  yield* writer.delete(options).where(and(eq(options.groupId, groupId), notInArray(options.id, ids)));
  if (given.length === 0) return [];
  const saved = yield* writer
    .insert(options)
    .values(
      Array.map(given, (option, position) => ({
        ...kept(option.id),
        ...Struct.pick(option, ["name", "kind", "moduleKey", "hidden"]),
        ...(option.kind === "quantity"
          ? Struct.pick(option, ["minimum", "maximum", "step", "unit", "onlyMore"])
          : { minimum: 0, maximum: null, step: 1, unit: {}, onlyMore: false }),
        groupId,
        position,
      })),
    )
    .onConflictDoUpdate({
      target: options.id,
      set: {
        name: sql`excluded.name`,
        moduleKey: sql`excluded.module_key`,
        hidden: sql`excluded.hidden`,
        minimum: sql`excluded.minimum`,
        maximum: sql`excluded.maximum`,
        step: sql`excluded.step`,
        unit: sql`excluded.unit`,
        onlyMore: sql`excluded.only_more`,
        position: sql`excluded.position`,
      },
      setWhere: sql`${options.groupId} = ${groupId} and ${options.kind} = excluded.kind`,
    })
    .returning({ id: options.id, position: options.position });
  return yield* Effect.forEach(given, (option, position) =>
    Option.match(
      Array.findFirst(saved, (row) => row.position === position),
      { onNone: () => Effect.fail(new NotFound()), onSome: ({ id }) => Effect.succeed({ id, option }) },
    ),
  );
});

interface SavedOption {
  readonly id: OptionId;
  readonly option: OptionInput;
}

/** A feature to be switched on and a quantity have one value, which carries the price. */
const valuesOf = (
  { id, option }: SavedOption,
  stored: ReadonlyArray<{ readonly id: OptionValueId; readonly optionId: OptionId }>,
): ReadonlyArray<ValueInput> =>
  option.kind === "select"
    ? option.values
    : [
        {
          id: pipe(
            Array.findFirst(stored, ({ optionId }) => optionId === id),
            Option.map(Struct.get("id")),
            Option.getOrNull,
          ),
          name: option.name,
          moduleValue: option.kind === "toggle" ? option.moduleValue : "",
          hidden: false,
          prices: option.prices,
        },
      ];

/** Saves the values of options with their prices. One that exists is only changed if it belongs to its option. */
const saveValues = Effect.fnUntraced(function* (saved: ReadonlyArray<SavedOption>) {
  const writer = yield* Writer;
  if (saved.length === 0) return;
  const ofOptions = inArray(optionValues.optionId, Array.map(saved, Struct.get("id")));
  const stored = yield* writer
    .select({ id: optionValues.id, optionId: optionValues.optionId })
    .from(optionValues)
    .where(ofOptions);
  const values = Array.flatMap(saved, (option) =>
    Array.map(valuesOf(option, stored), (value, position) => ({ ...value, optionId: option.id, position })),
  );
  const ids = Array.filter(Array.map(values, Struct.get("id")), Predicate.isNotNull);
  yield* writer.delete(optionValues).where(and(ofOptions, notInArray(optionValues.id, ids)));
  const rows = yield* writer
    .insert(optionValues)
    .values(
      Array.map(values, ({ id, optionId, position, ...value }) => ({
        ...kept(id),
        ...Struct.pick(value, ["name", "moduleValue", "hidden"]),
        optionId,
        position,
      })),
    )
    .onConflictDoUpdate({
      target: optionValues.id,
      set: {
        name: sql`excluded.name`,
        moduleValue: sql`excluded.module_value`,
        hidden: sql`excluded.hidden`,
        position: sql`excluded.position`,
      },
      setWhere: sql`${optionValues.optionId} = excluded.option_id`,
    })
    .returning({ id: optionValues.id, optionId: optionValues.optionId, position: optionValues.position });
  const priced = yield* Effect.forEach(values, ({ optionId, position, prices }) =>
    Option.match(
      Array.findFirst(rows, (row) => row.optionId === optionId && row.position === position),
      {
        onNone: () => Effect.fail(new NotFound()),
        onSome: ({ id: valueId }) => Effect.succeed({ owner: { valueId }, prices }),
      },
    ),
  );
  yield* savePrices(priced);
});

const finish = Effect.fnUntraced(function* (groupId: OptionGroupId, input: OptionGroupInput) {
  const writer = yield* Writer;
  yield* writer.delete(optionGroupProducts).where(eq(optionGroupProducts.groupId, groupId));
  if (input.products.length > 0) {
    yield* writer
      .insert(optionGroupProducts)
      .values(Array.map(input.products, (productId) => ({ groupId, productId })));
  }
  yield* saveValues(yield* saveOptions(groupId, input.options));
  yield* logged("RecordSaved", "optionGroup", input.name);
});

export const add = Effect.fn("Options.add")(function* (input: OptionGroupInput) {
  const writer = yield* Writer;
  const { id } = yield* known(
    first(
      writer
        .insert(optionGroups)
        .values(Struct.pick(input, ["name", "description"]))
        .returning({ id: optionGroups.id }),
    ),
  );
  yield* finish(id, input);
  return id;
});

export const edit = Effect.fn("Options.edit")(function* (id: OptionGroupId, input: OptionGroupInput) {
  const writer = yield* Writer;
  yield* asked(
    first(
      writer
        .update(optionGroups)
        .set(Struct.pick(input, ["name", "description"]))
        .where(eq(optionGroups.id, id))
        .returning({ id: optionGroups.id }),
    ),
  );
  yield* finish(id, input);
});

/** How many services have each of some values. */
const servicesWith = Effect.fnUntraced(function* (values: ReadonlyArray<OptionValueId>) {
  if (values.length === 0) return {};
  const { read } = yield* Database;
  const value = sql<OptionValueId>`choice ->> 'value'`;
  const found = yield* read
    .select({ value, services: count() })
    .from(services)
    .crossJoin(sql`lateral jsonb_array_elements(${services.choices}) as choice`)
    .where(and(inArray(value, values), inArray(services.status, LiveServiceStatus.literals)))
    .groupBy(value);
  return Record.fromEntries(Array.map(found, (one) => [one.value, one.services] as const));
});

/** A group with all its options, and everything that staff edit of them. */
export const view = Effect.fn("Options.view")(function* (id: OptionGroupId) {
  const { read } = yield* Database;
  const group = yield* asked(
    read.query.optionGroups.findFirst({
      where: { id },
      with: {
        products: { columns: { id: true } },
        options: {
          orderBy: { position: "asc", id: "asc" },
          with: {
            values: {
              orderBy: { position: "asc", id: "asc" },
              with: { prices: { orderBy: { currency: "asc", cycle: "asc" } } },
            },
          },
        },
      },
    }),
  );
  return {
    id,
    name: group.name,
    description: group.description,
    products: Array.map(group.products, Struct.get("id")),
    services: yield* servicesWith(Array.flatMap(group.options, ({ values }) => Array.map(values, Struct.get("id")))),
    options: yield* Effect.forEach(group.options, ({ values, kind, ...option }) => {
      const common = Struct.pick(option, ["id", "name", "moduleKey", "hidden"]);
      const counted = Struct.pick(option, ["minimum", "maximum", "step", "unit", "onlyMore"]);
      const shown = Array.map(values, ({ prices, ...value }) => ({
        ...Struct.pick(value, ["id", "name", "moduleValue", "hidden"]),
        prices: Array.map(prices, shownPrice),
      }));
      const [value] = shown;
      // An option is only ever saved together with a value.
      if (!Array.isArrayNonEmpty(shown) || value === undefined) return Effect.die(new NotFound());
      const { moduleValue, prices } = value;
      return Effect.succeed<OptionInput>(
        {
          select: { ...common, kind: "select", values: shown } as const,
          toggle: { ...common, kind: "toggle", moduleValue, prices } as const,
          quantity: { ...common, ...counted, kind: "quantity", prices } as const,
        }[kind],
      );
    }),
  } satisfies OptionGroupView;
});

/** Deletes a group with its options, unless a service has one of them. */
export const remove = Effect.fn("Options.remove")(function* (id: OptionGroupId) {
  const writer = yield* Writer;
  const { name } = yield* asked(
    first(writer.delete(optionGroups).where(eq(optionGroups.id, id)).returning({ name: optionGroups.name })),
  );
  yield* logged("RecordDeleted", "optionGroup", name);
});
