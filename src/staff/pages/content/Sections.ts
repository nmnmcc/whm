/** The sections of the help, as staff put them in order. */
import { Array, Option, pipe } from "effect";
import { UiHttpApi } from "effect/ui";

import type { Wording } from "#components/Words";
import type { CategoryRecord } from "#domain/Content";
import type { CategoryId } from "#domain/Ids";
import * as Rate from "#domain/Rate";
import { Readers } from "#domain/Vocabulary";

import { queries } from "../../Client.ts";

export class ListCategories extends UiHttpApi.QueryService<ListCategories>()("staff/ListCategories", {
  ...queries,
  group: "staffContent",
  endpoint: "categories",
}) {}

export class ListDownloads extends UiHttpApi.QueryService<ListDownloads>()("staff/ListDownloads", {
  ...queries,
  group: "staffContent",
  endpoint: "downloads",
}) {}

/** How many of all said that an article has helped, and which part of them that is. */
export const shareOf = ({ format }: Wording, useful: number, all: number): readonly [string, string, string] => [
  format.number(useful),
  format.number(all),
  format.rate(Rate.Rate.make(Math.round((100 * useful) / all) * (Rate.whole / 100))),
];

/** A section with the names of those around it, as the same name may stand in several. */
export interface Place {
  readonly category: CategoryRecord;
  readonly path: string;
  /** How many sections it is within. */
  readonly depth: number;
}

/** All sections, each right below the one that it is in. */
export const placesOf = (
  { translate }: Pick<Wording, "translate">,
  categories: ReadonlyArray<CategoryRecord>,
): ReadonlyArray<Place> => {
  const within = (parentId: CategoryId | null, around: ReadonlyArray<string>): ReadonlyArray<Place> =>
    pipe(
      Array.filter(categories, (category) => category.parentId === parentId),
      Array.flatMap((category): ReadonlyArray<Place> => {
        const names = [...around, translate(category.name)];
        return [{ category, path: Array.join(names, " › "), depth: around.length }, ...within(category.id, names)];
      }),
    );
  return within(null, []);
};

/** The same as choices of a form. */
export const choicesOf = (places: ReadonlyArray<Place>) =>
  Array.map(places, ({ category: { id }, path }) => ({ value: id, label: path }));

/** A section with all that are in it, however deep. It cannot be put into any of them. */
export const inside = (categories: ReadonlyArray<CategoryRecord>, id: CategoryId): ReadonlyArray<CategoryId> => [
  id,
  ...pipe(
    Array.filter(categories, ({ parentId }) => parentId === id),
    Array.flatMap((category) => inside(categories, category.id)),
  ),
];

/** The sections in another order: one of them has taken the place of another one, and its neighbours close up. */
export const arrangedAs = (
  places: ReadonlyArray<Place>,
  from: number,
  to: number,
): Option.Option<ReadonlyArray<CategoryId>> =>
  Option.map(Array.get(places, from), (moved) => {
    const { parentId } = moved.category;
    const others = Array.remove(places, from);
    return pipe(
      [...Array.take(others, to), moved, ...Array.drop(others, to)],
      // Only those of the same section have an order among each other.
      Array.filter(({ category }) => category.parentId === parentId),
      Array.map(({ category }) => category.id),
    );
  });

const width: Readonly<Record<Readers, number>> = { nobody: 0, customers: 1, everyone: 2 };
const narrower = (one: Readers, other: Readers) => (width[one] < width[other] ? one : other);

/** Who sees at most what is in a section, as those around it have their say in that too. */
const limitIn = (categories: ReadonlyArray<CategoryRecord>, section: string | null): Readers =>
  pipe(
    Array.findFirst(categories, ({ id }) => id === section),
    Option.match({
      onNone: (): Readers => "everyone",
      onSome: ({ parentId, readers }) => narrower(readers, limitIn(categories, parentId)),
    }),
  );

/** How many articles and files others than now will see once what is in a section is in another place, or for other readers. */
export const reachedBy = (
  categories: ReadonlyArray<CategoryRecord>,
  section: CategoryRecord,
  next: { readonly parentId: string | null; readonly readers: Readers },
) => {
  const countIn = (part: "articles" | "files", { id, ...own }: CategoryRecord, now: Readers, then: Readers): number =>
    Array.reduce(
      Array.filter(categories, ({ parentId }) => parentId === id),
      Array.reduce(Readers.literals, 0, (sum, each) =>
        narrower(each, now) === narrower(each, then) ? sum : sum + own[part][each],
      ),
      (sum, within) => sum + countIn(part, within, narrower(now, within.readers), narrower(then, within.readers)),
    );
  const now = limitIn(categories, section.id);
  const then = narrower(next.readers, limitIn(categories, next.parentId));
  return { articles: countIn("articles", section, now, then), files: countIn("files", section, now, then) };
};
