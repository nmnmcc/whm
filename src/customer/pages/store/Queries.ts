/** What the pages of the store ask for. */
import { Effect, Option, Stream } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { Query, UiHttpApi } from "effect/ui";

import { known } from "#components/Everything";
import { Failure } from "#components/Failure";
import { WantedDomain } from "#domain/DomainIdeas";
import { ListedNames } from "#domain/DomainList";
import type { Reading } from "#domain/Site";
import { FoundSoFar, joined, type ListLook, Look, Narrowing } from "#domain/Store";

import { CustomerClient, outside, queries } from "../../Client.ts";

const from = { ...queries, group: "store" } as const;

export class ShowFront extends UiHttpApi.QueryService<ShowFront>()("customer/ShowFront", {
  ...from,
  endpoint: "front",
}) {}
export class ShowSection extends UiHttpApi.QueryService<ShowSection>()("customer/ShowSection", {
  ...from,
  endpoint: "section",
}) {}
/** What the account waits for of a product, or what is kept for it. */
export class ShowWait extends UiHttpApi.QueryService<ShowWait>()("customer/ShowWait", {
  ...queries,
  group: "orders",
  endpoint: "stockWait",
}) {}
/** What is kept of a product for whoever has waited for it. */
export class ShowKept extends UiHttpApi.QueryService<ShowKept>()("customer/ShowKept", {
  ...queries,
  group: "store",
  endpoint: "keptStock",
}) {}
export class ShowProduct extends UiHttpApi.QueryService<ShowProduct>()("customer/ShowProduct", {
  ...from,
  endpoint: "product",
}) {}
export class ListExtensions extends UiHttpApi.QueryService<ListExtensions>()("customer/ListExtensions", {
  ...from,
  endpoint: "extensions",
}) {}
/** Domains are registered for someone, who is most likely the customer. */
export class GetBuyer extends UiHttpApi.QueryService<GetBuyer>()("customer/GetBuyer", {
  ...queries,
  group: "account",
  endpoint: "get",
}) {}
/** Each question goes to the registrars, so that it is not asked again for a while. */
const answers = {
  success: FoundSoFar,
  error: Failure,
  tags: known.tags,
  refetchOnVisibility: false,
  refetchOnConnectivity: false,
  server: false,
} as const;

/** All that is known of some names each time that a registry has answered. */
const gathered = <E, R>(told: Effect.Effect<Stream.Stream<FoundSoFar, E, R>, E, R>) =>
  Stream.unwrap(told).pipe(
    Stream.mapAccum(Option.none<FoundSoFar>, (before, news) => {
      const all = Option.match(before, { onNone: () => news, onSome: (those) => joined(those, news) });
      return [Option.some(all), [all]] as const;
    }),
    Stream.concat(Stream.drain(Stream.fromEffect(Effect.sleep("1 minute")))),
    Stream.catch((error) => Stream.fromEffect(HttpApiClientError.wrap(Effect.fail(error)))),
  );

/** Whether a name can be had with each extension. */
export class FollowDomains extends Query.StreamService<FollowDomains>()("customer/FollowDomains", {
  ...answers,
  args: { ...Look.fields, ...Narrowing.fields, wanted: WantedDomain },
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      CustomerClient,
      ({ store }) =>
        (query) =>
          gathered(store.followDomains({ query })),
    ),
  );
}
/** The same for each name of a list. */
export class FollowNames extends Query.StreamService<FollowNames>()("customer/FollowNames", {
  ...answers,
  args: { ...Look.fields, names: ListedNames },
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      CustomerClient,
      ({ store }) =>
        ({ names, ...query }) =>
          gathered(store.followNames({ query, payload: { names } })),
    ),
  );
}
export class SuggestDomains extends UiHttpApi.QueryService<SuggestDomains>()("customer/SuggestDomains", {
  ...outside,
  group: "store",
  endpoint: "suggestDomains",
}) {}
/** Where a domain leads now, which is not in the database of wsctl. */
export class FindDirections extends UiHttpApi.QueryService<FindDirections>()("customer/FindDirections", {
  ...outside,
  group: "store",
  endpoint: "directions",
}) {}
export class LookUpDomain extends UiHttpApi.QueryService<LookUpDomain>()("customer/LookUpDomain", {
  ...outside,
  group: "store",
  endpoint: "whois",
}) {}
export class QuoteCart extends UiHttpApi.QueryService<QuoteCart>()("customer/QuoteCart", {
  ...from,
  endpoint: "quote",
}) {}

/** How the reader of a page looks at the store. */
export const lookOf = ({ country, currency, language }: Reading): Look => ({
  language,
  ...(country === null ? {} : { country }),
  ...(currency === null ? {} : { currency }),
});

/** The same for a list of prices. */
export const listLookOf = (reading: Reading): ListLook => ({
  ...lookOf(reading),
  ...(reading.prices === null ? {} : { prices: reading.prices }),
});
