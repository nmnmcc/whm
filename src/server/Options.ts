/** The configurable options of products: what staff see and change of them. */
import { and, eq, inArray, notInArray, sql } from "drizzle-orm";
import { Array, Effect, Option, pipe, Predicate, Struct } from "effect";

import { NotFound } from "#domain/Errors";
import type { OptionGroupId, OptionId, OptionValueId } from "#domain/Ids";
import type { OptionGroupInput, OptionGroupView, OptionInput, ValueInput } from "#domain/Options";

import { logged, savePrices, shownPrice } from "./Catalog.ts";
import { Database, Writer } from "./database/Database.ts";
import { optionGroupProducts, optionGroups, options, optionValues } from "./database/schema/index.ts";
import { asked, first, known } from "./Operation.ts";

export const list = Database.use(({ read }) =>
  read
    .select({
      id: optionGroups.id,
      name: optionGroups.name,
      options: read.$count(options, eq(options.groupId, optionGroups.id)),
      products: read.$count(optionGroupProducts, eq(optionGroupProducts.groupId, optionGroups.id)),
    })
    .from(optionGroups)
    .orderBy(optionGroups.id),
).pipe(Effect.withSpan("Options.list"));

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
          ? { minimum: option.minimum, maximum: option.maximum }
          : { minimum: 0, maximum: null }),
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
    options: yield* Effect.forEach(group.options, ({ values, kind, minimum, maximum, ...option }) => {
      const common = Struct.pick(option, ["id", "name", "moduleKey", "hidden"]);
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
          quantity: { ...common, kind: "quantity", minimum, maximum, prices } as const,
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
