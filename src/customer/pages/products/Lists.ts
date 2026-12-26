/** The addresses of the lists of products. All of them show one list: the whole of it, or a part. */
import { Match, Struct } from "effect";

import type { OwnProductFilter, OwnProductPart } from "#domain/OwnProducts";

import { CustomerRoute } from "../../routes.ts";

export const ListRoute = CustomerRoute.subset(["Products", "Sites", "Services", "Domains"]);
export type ListRoute = typeof ListRoute.Type;

type Narrowing = Omit<ListRoute["search"], "offer" | "part">;

/** What narrows a list down, without what stands in front of it. */
export const narrowingOf = (route: ListRoute) =>
  route._tag === "Domains" ? Struct.omit(route.search, ["form", "offer"]) : Struct.omit(route.search, ["form"]);

/** Another place in the same list. */
export const listAt = (route: ListRoute, search: Narrowing): string =>
  Match.value(route).pipe(
    Match.tagsExhaustive({
      Products: ({ search: { part } }) =>
        CustomerRoute.Products.href({ search: { ...search, ...(part === undefined ? {} : { part }) } }),
      Sites: () => CustomerRoute.Sites.href({ search }),
      Services: () => CustomerRoute.Services.href({ search }),
      Domains: () => CustomerRoute.Domains.href({ search }),
    }),
  );

const parts = { Sites: "website", Services: "service", Domains: "domain" } as const;

/** The part of the list that an address shows. Nothing stands for the whole of it. */
export const partAt = (route: ListRoute): OwnProductPart | undefined =>
  route._tag === "Products" ? route.search.part : parts[route._tag];

export const filterAt = (route: ListRoute): OwnProductFilter => {
  const part = partAt(route);
  return { ...narrowingOf(route), ...(part === undefined ? {} : { part }) };
};
