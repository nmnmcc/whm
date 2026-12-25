/** Who reads what the operator publishes, and how much of the help they see. */
import { Array, DateTime, Effect, HashMap, Option, Order, Predicate, Result } from "effect";

import type { Publication } from "#domain/Content";
import { NotFound, Unauthorized } from "#domain/Errors";
import type { CategoryId, CustomerId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import { find, type Found, type Translated } from "#domain/Translated";
import { mayRead, Readers } from "#domain/Vocabulary";

import { Database } from "./database/Database.ts";
import type { categories } from "./database/schema/index.ts";
import { Office } from "./Operation.ts";

export interface Reader {
  readonly language: Language;
  /** The account that they are signed in to, and whether they may know its services. */
  readonly customer: { readonly id: CustomerId; readonly seesServices: boolean } | null;
}

/** Whether readers see something already, as far as it depends on the time. */
export const publicationOf = Effect.map(
  Office,
  ({ now }) =>
    ({ publishedAt }: { readonly publishedAt: DateTime.Utc | null }): Publication =>
      publishedAt === null ? "draft" : DateTime.isGreaterThan(publishedAt, now) ? "planned" : "published",
);

/** Chooses for each text the language to show it in. */
export const reading = (language: Language) =>
  Effect.map(
    Office,
    ({ settings }) =>
      (text: Translated): Found =>
        find(text, [language, settings.language]) ?? { text: "", language },
  );

/** Whether a reader sees something. Signing in helps those who would see it then. */
export const admission = (readers: Readers, { customer }: Reader): Result.Result<void, NotFound | Unauthorized> =>
  mayRead(readers, Predicate.isNotNull(customer))
    ? Result.void
    : Result.fail(mayRead(readers, true) ? new Unauthorized() : new NotFound());

/** For whom something has to be that a reader sees. */
export const audiences = (reader: Reader): ReadonlyArray<Readers> =>
  Array.filter(Readers.literals, (readers) => Result.isSuccess(admission(readers, reader)));

/** The fewer readers of two. */
const fewer = Order.max(Order.mapInput(Order.Number, (readers: Readers) => Readers.literals.indexOf(readers)));

type Category = typeof categories.$inferSelect;

export interface PlacedSection extends Category {
  /** The sections that lead to it, the outermost first, and it itself. */
  readonly path: Array.NonEmptyReadonlyArray<Category>;
}

const categoryRecords = Database.use(({ read }) =>
  read.query.categories.findMany({ orderBy: { position: "asc", id: "asc" } }),
);

/** All sections, each with those that lead to it. Nobody sees more of one than of those that it is in. */
export const sections = Effect.map(categoryRecords, (all): ReadonlyArray<PlacedSection> => {
  const byId = HashMap.fromIterable(Array.map(all, (category) => [category.id, category] as const));
  const placed = (category: Category): PlacedSection =>
    Option.fromNullOr(category.parentId).pipe(
      Option.flatMap((id) => HashMap.get(byId, id)),
      Option.map(placed),
      Option.match({
        onNone: () => ({ ...category, path: [category] }),
        onSome: ({ path, readers }) => ({
          ...category,
          readers: fewer(readers, category.readers),
          path: [...path, category],
        }),
      }),
    );
  return Array.map(all, placed);
});

/** The sections that a reader sees. */
export const shownSections = (reader: Reader) =>
  Effect.map(
    sections,
    Array.filter(({ readers }) => Result.isSuccess(admission(readers, reader))),
  );

/** Lets a reader see something in a section, and answers with the section. */
export const admitted = Effect.fnUntraced(function* (
  { categoryId, readers }: { readonly categoryId: CategoryId; readonly readers: Readers },
  reader: Reader,
) {
  const section = yield* Effect.fromOption(Array.findFirst(yield* sections, ({ id }) => id === categoryId)).pipe(
    Effect.mapError(() => new NotFound()),
  );
  yield* Effect.fromResult(admission(fewer(section.readers, readers), reader));
  return section;
});
