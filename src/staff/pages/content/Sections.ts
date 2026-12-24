/** The sections of the help, as staff put them in order. */
import { Array, pipe } from "effect";
import { UiHttpApi } from "effect/ui";

import type { Wording } from "#components/Words";
import type { CategoryRecord } from "#domain/Content";
import type { CategoryId } from "#domain/Ids";
import * as Rate from "#domain/Rate";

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

type Category = typeof CategoryRecord.Type;

/** A section with the names of those around it, as the same name may stand in several. */
export interface Place {
  readonly category: Category;
  readonly path: string;
}

/** All sections, each right below the one that it is in. */
export const placesOf = ({ translate }: Wording, categories: ReadonlyArray<Category>): ReadonlyArray<Place> => {
  const within = (parentId: CategoryId | null, around: ReadonlyArray<string>): ReadonlyArray<Place> =>
    pipe(
      Array.filter(categories, (category) => category.parentId === parentId),
      Array.flatMap((category): ReadonlyArray<Place> => {
        const names = [...around, translate(category.name)];
        return [{ category, path: Array.join(names, " › ") }, ...within(category.id, names)];
      }),
    );
  return within(null, []);
};

/** The same as choices of a form. */
export const choicesOf = (places: ReadonlyArray<Place>) =>
  Array.map(places, ({ category: { id }, path }) => ({ value: id, label: path }));
