/** The sections of the help, in which articles and files stand. */
import { count, eq, inArray } from "drizzle-orm";
import { Array, Effect } from "effect";

import type { Activity, RecordKind } from "#domain/Activity";
import type { CategoryInput, CategoryRecord } from "#domain/Content";
import type { CategoryId } from "#domain/Ids";
import type { Translated } from "#domain/Translated";
import type { Readers } from "#domain/Vocabulary";

import { Database, Writer } from "./database/Database.ts";
import { placeIn } from "./database/Position.ts";
import { articles, categories, downloads } from "./database/schema/index.ts";
import { readersOf } from "./Downloads.ts";
import { asked, audit, first, known, officeWording } from "./Operation.ts";

const log = Effect.fnUntraced(function* (
  change: Extract<Activity, { readonly record: RecordKind; readonly name: string }>["_tag"],
  name: Translated,
) {
  const { translate } = yield* officeWording;
  yield* audit({ _tag: change, record: "category", name: translate(name) });
});

export const add = Effect.fn("Categories.add")(function* (input: CategoryInput) {
  const writer = yield* Writer;
  const { id } = yield* known(first(writer.insert(categories).values(input).returning({ id: categories.id })));
  yield* log("RecordSaved", input.name);
  return id;
});

export const edit = Effect.fn("Categories.edit")(function* (id: CategoryId, input: CategoryInput) {
  const writer = yield* Writer;
  yield* asked(
    first(writer.update(categories).set(input).where(eq(categories.id, id)).returning({ id: categories.id })),
  );
  yield* log("RecordSaved", input.name);
});

/** Puts sections of the same place into an order. */
export const arrange = Effect.fn("Categories.arrange")(function* (ids: ReadonlyArray<CategoryId>) {
  const writer = yield* Writer;
  yield* writer
    .update(categories)
    .set({ position: placeIn(ids, categories.id) })
    .where(inArray(categories.id, [...ids]));
  yield* audit({ _tag: "RecordsArranged", record: "category" });
});

/** Removes a section. What is in it goes to another one, as nothing that somebody has written is lost with it. */
export const remove = Effect.fn("Categories.remove")(function* (id: CategoryId, into?: CategoryId) {
  const writer = yield* Writer;
  if (into !== undefined) {
    yield* asked(first(writer.select({ id: categories.id }).from(categories).where(eq(categories.id, into))));
    yield* writer.update(articles).set({ categoryId: into }).where(eq(articles.categoryId, id));
    yield* writer.update(downloads).set({ categoryId: into }).where(eq(downloads.categoryId, id));
    yield* writer.update(categories).set({ parentId: into }).where(eq(categories.parentId, id));
  }
  const { name } = yield* asked(
    first(writer.delete(categories).where(eq(categories.id, id)).returning({ name: categories.name })),
  );
  yield* log("RecordDeleted", name);
});

/** How much there is in a section, by whom it is for. */
const countIn = (
  id: CategoryId,
  some: ReadonlyArray<{ readonly categoryId: CategoryId; readonly readers: Readers; readonly many: number }>,
) => {
  const forThem = (readers: Readers) =>
    Array.reduce(some, 0, (sum, each) => sum + (each.categoryId === id && each.readers === readers ? each.many : 0));
  return { everyone: forThem("everyone"), customers: forThem("customers"), nobody: forThem("nobody") };
};

/** All sections for staff, and how much there is in each of them. */
export const list = Effect.gen(function* () {
  const { read } = yield* Database;
  const all = yield* read.query.categories.findMany({ orderBy: { position: "asc", id: "asc" } });
  const written = yield* read
    .select({ categoryId: articles.categoryId, readers: articles.readers, many: count() })
    .from(articles)
    .groupBy(articles.categoryId, articles.readers);
  const files = yield* read
    .select({ categoryId: downloads.categoryId, access: downloads.access, many: count() })
    .from(downloads)
    .groupBy(downloads.categoryId, downloads.access);
  const offered = Array.map(files, ({ access, ...file }) => ({ ...file, readers: readersOf[access] }));
  return Array.map(all, (category): CategoryRecord => ({
    ...category,
    articles: countIn(category.id, written),
    files: countIn(category.id, offered),
  }));
}).pipe(Effect.withSpan("Categories.list"));
