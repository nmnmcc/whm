import { Effect, Stream, Struct } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { CurrentVisitor } from "#domain/api/Access";
import { Api } from "#domain/api/Api";
import type { ListLook } from "#domain/Store";

import { directions } from "../Directions.ts";
import { inquiry } from "../Operation.ts";
import * as StockWaits from "../StockWaits.ts";
import * as Store from "../Store.ts";
import * as TaxIds from "../TaxIds.ts";

/** Whoever looks at the store, and how. */
const visitorWith = (look: ListLook) =>
  Effect.map(CurrentVisitor, ({ customer }) => ({
    ...Struct.pick(look, ["language", "currency", "country", "prices"]),
    customerId: customer?.id ?? null,
  }));

export const StoreLive = HttpApiBuilder.group(Api, "store", (handlers) =>
  handlers.handleAll({
    front: ({ query }) => Effect.flatMap(visitorWith(query), (visitor) => inquiry(Store.front(visitor))),
    section: ({ params, query }) =>
      Effect.flatMap(visitorWith(query), (visitor) => inquiry(Store.section(params.slug, visitor))),
    product: ({ params, query }) =>
      Effect.flatMap(visitorWith(query), (visitor) => inquiry(Store.product(params.slug, visitor))),
    directions: ({ params, query }) => directions(params.id, query.name),
    extensions: ({ query }) => Effect.flatMap(visitorWith(query), (visitor) => inquiry(Store.extensions(visitor))),
    findDomains: ({ query }) => Effect.flatMap(visitorWith(query), (visitor) => Store.findDomains(query, visitor)),
    followDomains: Effect.fnUntraced(function* ({ query }) {
      const services = yield* Effect.context<Effect.Services<ReturnType<typeof Store.findDomains>>>();
      return Stream.provideContext(yield* Store.followDomains(query, yield* visitorWith(query)), services);
    }),
    followNames: Effect.fnUntraced(function* ({ payload: { names }, query }) {
      const services = yield* Effect.context<Effect.Services<ReturnType<typeof Store.findDomains>>>();
      return Stream.provideContext(yield* Store.followNames(names, yield* visitorWith(query)), services);
    }),
    suggestDomains: ({ query }) =>
      Effect.flatMap(visitorWith(query), (visitor) => Store.suggestDomains(query, visitor)),
    whois: ({ params }) => Store.whois(params.name),
    awaitStock: ({ params, payload }) => StockWaits.invite(params.id, payload),
    confirmWait: ({ payload }) => StockWaits.confirm(payload.token),
    keptStock: ({ params }) => inquiry(StockWaits.kept(params.id)),
    quote: ({ payload: { stranger, ...cart }, query }) =>
      Effect.gen(function* () {
        const visitor = yield* visitorWith(query);
        // An account says who has it, whatever a page still tells besides.
        const taxed =
          stranger === undefined || visitor.customerId !== null
            ? {}
            : yield* TaxIds.vouch({ address: stranger, taxId: stranger.taxId });
        return yield* inquiry(Store.quote(cart, { ...visitor, ...taxed }));
      }),
  }),
);
