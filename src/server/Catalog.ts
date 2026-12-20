/** What the parts of the catalogue have in common: their order, their prices and their traces in the log. */
import { type AnyColumn, asc, getColumnTable, inArray, ne, or, sql } from "drizzle-orm";
import { Array, Effect, Option, pipe, Struct } from "effect";

import type { RecordKind } from "#domain/Activity";
import type { CatalogChoices } from "#domain/Catalog";
import type { AddonId, OptionValueId, ProductId } from "#domain/Ids";
import type { Prices } from "#domain/Prices";
import type { Translated } from "#domain/Translated";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Modules from "./Modules.ts";
import { audit, officeWording } from "./Operation.ts";

/** Writes into the log that a record was saved or deleted, under its name in the language of the operator. */
export const logged = Effect.fnUntraced(function* (
  _tag: "RecordDeleted" | "RecordSaved",
  record: RecordKind,
  name: Translated,
) {
  const { translate } = yield* officeWording;
  yield* audit({ _tag, record, name: translate(name) });
});

/** The position after all others. */
export const last = (position: AnyColumn) =>
  sql<number>`(select coalesce(max(${position}), 0) + 1 from ${getColumnTable(position)})`;

/** The place that a record has in a list of IDs. */
export const placeIn = (ids: ReadonlyArray<string>, id: AnyColumn) =>
  sql<number>`array_position(array[${sql.join(
    Array.map(ids, (each) => sql`${each}`),
    sql`, `,
  )}]::text[], ${id}::text)`;

/** Something that has prices: a product, an add-on or a value of an option. */
export interface Owner {
  readonly productId?: ProductId;
  readonly addonId?: AddonId;
  readonly valueId?: OptionValueId;
}

export interface Priced {
  readonly owner: Owner;
  readonly prices: Prices;
}

/** Replaces all prices of some things. */
export const savePrices = Effect.fn("Catalog.savePrices")(function* (priced: ReadonlyArray<Priced>) {
  const writer = yield* Writer;
  const { prices } = tables;
  const idsOf = <Key extends keyof Owner>(key: Key) =>
    pipe(
      priced,
      Array.map(({ owner }) => Option.fromUndefinedOr(owner[key])),
      Array.getSomes,
    );
  yield* writer
    .delete(prices)
    .where(
      or(
        inArray(prices.productId, idsOf("productId")),
        inArray(prices.addonId, idsOf("addonId")),
        inArray(prices.valueId, idsOf("valueId")),
      ),
    );
  const rows = Array.flatMap(priced, ({ owner, prices: own }) => Array.map(own, (price) => ({ ...owner, ...price })));
  if (rows.length > 0) yield* writer.insert(prices).values(rows);
});

/** What a form shows of a price. */
export const shownPrice = (price: typeof tables.prices.$inferSelect) =>
  Struct.pick(price, ["currency", "cycle", "price", "setupFee"]);

/** What can be chosen for a product or an extension. Only staff with other permissions can change these. */
export const choices = Effect.gen(function* () {
  const { read } = yield* Database;
  const { servers } = tables;
  const registrars = yield* Modules.registrarList;
  return {
    serverGroups: yield* read
      .selectDistinct({ name: servers.groupName, module: servers.module })
      .from(servers)
      .where(ne(servers.groupName, ""))
      .orderBy(asc(servers.groupName), asc(servers.module)),
    welcomeTemplates: yield* read.query.welcomeTemplates.findMany({
      columns: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    registrars: pipe(registrars, Array.filter(Struct.get("enabled")), Array.map(Struct.get("name"))),
    customerGroups: yield* read.query.customerGroups.findMany({
      columns: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    extensionCategories: yield* read.query.extensionCategories.findMany({ orderBy: { position: "asc", id: "asc" } }),
  } satisfies CatalogChoices;
}).pipe(Effect.withSpan("Catalog.choices"));
