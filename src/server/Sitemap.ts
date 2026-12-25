/** The pages that everyone can read, for search engines. */
import { Array, type DateTime, Effect } from "effect";

import { CustomerRoute } from "#customer/routes";

import * as Announcements from "./Announcements.ts";
import * as Content from "./Content.ts";
import { Database } from "./database/Database.ts";
import { Office } from "./Operation.ts";

interface Place {
  readonly path: string;
  readonly changedAt?: DateTime.Utc;
}

export const places = Effect.gen(function* () {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const groups = yield* read.query.productGroups.findMany({
    columns: { slug: true },
    where: { hidden: false },
    orderBy: { position: "asc", id: "asc" },
    with: {
      products: {
        columns: { slug: true },
        where: { status: "listed" },
        orderBy: { position: "asc", id: "asc" },
      },
    },
  });
  const extension = yield* read.query.tlds.findFirst({ columns: { tld: true }, where: { isOnSale: true } });
  const { articles, sections } = yield* Content.readable;
  const announcements = yield* Announcements.listed;
  const always = [
    CustomerRoute.Home,
    CustomerRoute.Store,
    CustomerRoute.Help,
    CustomerRoute.News,
    CustomerRoute.Status,
  ];
  return [
    ...Array.map(always, ({ href }): Place => ({ path: href() })),
    ...(extension === undefined ? [] : [{ path: CustomerRoute.DomainSearch.href() }]),
    ...(settings.registration ? [{ path: CustomerRoute.Register.href() }] : []),
    ...Array.flatMap(groups, ({ products, slug: group }) => [
      { path: CustomerRoute.ProductGroup.href({ params: { group } }) },
      ...Array.flatMap(products, ({ slug }) =>
        slug === null ? [] : [{ path: CustomerRoute.Product.href({ params: { group, product: slug } }) }],
      ),
    ]),
    ...Array.map(sections, (id) => ({ path: CustomerRoute.HelpCategory.href({ params: { id } }) })),
    ...Array.map(articles, ({ id, updatedAt }) => ({
      path: CustomerRoute.Article.href({ params: { id } }),
      changedAt: updatedAt,
    })),
    ...Array.map(announcements, ({ id, publishedAt }) => ({
      path: CustomerRoute.Announcement.href({ params: { id } }),
      changedAt: publishedAt,
    })),
  ] satisfies ReadonlyArray<Place>;
});
