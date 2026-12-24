/** What the products of a section are compared by, and how much each has of it, in the words of every language. */
import { Array, DateTime, Effect, Option, Predicate, Record, Struct } from "effect";

import type { ProductGroupId, ProductId } from "#domain/Ids";
import type { Measure } from "#domain/Packages";
import type { MaybeLine } from "#domain/Translated";
import { catalogs, inEachLanguage } from "#localization/Catalogs";
import * as Format from "#localization/Format";
import { limitText } from "#localization/Measures";

import { Database } from "./database/Database.ts";
import * as PanelPackages from "./PanelPackages.ts";

type Amount = typeof MaybeLine.Type;

/** How much a package holds. What it holds nothing of, a product has not. */
const amountOf = (measure: Measure, most: number | null | undefined): Option.Option<Amount> =>
  most === undefined || most === 0
    ? Option.none()
    : Option.some(
        Record.map(catalogs, (messages, language) =>
          limitText(
            { messages, format: Format.make({ language, region: null, timeZone: DateTime.zoneMakeOffset(0) }) },
            measure,
            most,
          ),
        ),
      );

/** What some sections compare their products by, in the order of the store. */
export const inGroups = Effect.fn("Traits.inGroups")(function* (groupIds: ReadonlyArray<ProductGroupId>) {
  const { read } = yield* Database;
  const traits = yield* read.query.traits.findMany({
    where: { groupId: { in: [...groupIds] } },
    columns: { id: true, groupId: true, name: true, measure: true },
    with: { values: { columns: { productId: true, value: true } } },
    orderBy: { position: "asc" },
  });
  const packages = Array.some(traits, ({ measure }) => measure !== null) ? yield* PanelPackages.inGroups(groupIds) : {};
  return Array.map(traits, ({ groupId, id, measure, name, values }) => {
    const given: Readonly<Record<ProductId, Amount>> = Record.fromIterableWith(values, ({ productId, value }) => [
      productId,
      value,
    ]);
    if (measure === null) return { id, groupId, name, had: given };
    return {
      id,
      groupId,
      name: Struct.keys(name).length > 0 ? name : inEachLanguage(({ vocabulary }) => vocabulary.metric[measure]),
      had: {
        // Where the package says it, nothing else counts.
        ...Record.filter(given, (_, productId) => packages[productId]?.[measure] === undefined),
        ...Record.getSomes(Record.map(packages, (limits) => amountOf(measure, limits[measure]))),
      },
    };
  });
});

/** The same of the sections in which some products stand, as far as one of these has it. */
export const ofProducts = Effect.fn("Traits.ofProducts")(function* (ids: ReadonlyArray<ProductId>) {
  const { read } = yield* Database;
  const found = yield* read.query.products.findMany({
    where: { id: { in: [...ids] }, groupId: { isNotNull: true } },
    columns: { groupId: true },
  });
  const all = yield* inGroups(Array.dedupe(Array.filter(Array.map(found, Struct.get("groupId")), Predicate.isNotNull)));
  return Array.filter(all, ({ had }) => Array.some(ids, (id) => Record.has(had, id)));
});

/** Has the servers asked for what a section compares by and does not know yet. */
export const learn = Effect.fn("Traits.learn")(function* (groupId: ProductGroupId) {
  const { read } = yield* Database;
  const measured = yield* read.query.traits.findFirst({
    where: { groupId, measure: { isNotNull: true } },
    columns: { id: true },
  });
  if (measured !== undefined) yield* PanelPackages.ask(groupId);
});
