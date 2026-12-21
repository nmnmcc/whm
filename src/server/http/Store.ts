import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { CurrentVisitor } from "#domain/api/Access";
import { Api } from "#domain/api/Api";
import type { Look } from "#domain/Store";

import { inquiry } from "../Operation.ts";
import * as Store from "../Store.ts";

/** Whoever looks at the store, and how. */
const visitorWith = ({ language, currency }: Look) =>
  Effect.map(CurrentVisitor, ({ customer }) => ({
    language,
    ...(currency === undefined ? {} : { currency }),
    customerId: customer?.id ?? null,
  }));

export const StoreLive = HttpApiBuilder.group(Api, "store", (handlers) =>
  handlers.handleAll({
    front: ({ query }) => Effect.flatMap(visitorWith(query), (visitor) => inquiry(Store.front(visitor))),
    section: ({ params, query }) =>
      Effect.flatMap(visitorWith(query), (visitor) => inquiry(Store.section(params.slug, visitor))),
    product: ({ params, query }) =>
      Effect.flatMap(visitorWith(query), (visitor) => inquiry(Store.product(params.slug, visitor))),
    extensions: ({ query }) => Effect.flatMap(visitorWith(query), (visitor) => inquiry(Store.extensions(visitor))),
    findDomains: ({ query }) => Effect.flatMap(visitorWith(query), (visitor) => Store.findDomains(query, visitor)),
    suggestDomains: ({ query }) =>
      Effect.flatMap(visitorWith(query), (visitor) => Store.suggestDomains(query, visitor)),
    whois: ({ params }) => Store.whois(params.name),
    quote: ({ payload, query }) =>
      Effect.flatMap(visitorWith(query), (visitor) => inquiry(Store.quote(payload, visitor))),
  }),
);
