/**
 * What staff recommend with a link to the store in an answer: the product or the new domain, what it costs now, and the
 * way to order it. The same link leads there from the mail.
 */
import { Array, Option, pipe, Result, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Button, LinkButton } from "#components/Button";
import { foreign } from "#components/Prose";
import { Status } from "#components/Show";
import { Words } from "#components/Words";
import { KeptDomain } from "#domain/Cart";
import { WantedDomain, wholeName } from "#domain/DomainIdeas";
import { linksOf } from "#domain/Markdown";
import type { SiteView } from "#domain/Site";

import { Basket, Change, changing } from "../../Basket.ts";
import { cartHref } from "../../CartSheet.ts";
import { CustomerRoute, pageAt } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { canOrder, newPrice, StateOf, usualDomain } from "../store/Domains.ts";
import { FollowDomains, lookOf, ShowProduct } from "../store/Queries.ts";
import { priceOf } from "../store/Shelf.ts";

const Place = CustomerRoute.subset(["Product", "DomainSearch"]);
type Place = typeof Place.Type;

/** The whole name that a search for domains is about. */
const nameIn = (place: Place) =>
  place._tag === "DomainSearch"
    ? pipe(
        Schema.decodeUnknownResult(WantedDomain)(place.search.name),
        Result.getSuccess,
        Option.filter((wanted) => Option.isSome(wholeName(wanted))),
      )
    : Option.none();

/** Where in the store the links of an answer lead. */
export const placesIn = (site: Pick<SiteView, "url">, message: string): ReadonlyArray<Place> =>
  Array.filter(
    Array.flatMap(linksOf(message), (link) =>
      Option.toArray(Option.filter(pageAt(link, new URL(site.url)), Schema.is(Place))),
    ),
    (place) => place._tag === "Product" || Option.isSome(nameIn(place)),
  );

const Message = UiSchema.TaggedEnum({ Took: { domain: KeptDomain } });

export const Offered = Html.component({
  name: "Offered",
  props: Schema.Struct({ place: Place }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit, basket: Basket },
  queries: {
    product: {
      query: ShowProduct,
      args: ({ props: { place }, reads }) =>
        place._tag === "Product"
          ? { params: { slug: place.params.product }, query: lookOf(reads.visit.reading) }
          : undefined,
    },
    found: {
      query: FollowDomains,
      args: ({ props: { place }, reads }) =>
        Option.getOrUndefined(Option.map(nameIn(place), (wanted) => ({ ...lookOf(reads.visit.reading), wanted }))),
    },
  },
})
  .make({
    init: () => null,
    update: { Took: ($, { domain }) => $.send(Basket, changing(Change.Added({ items: [], domains: [domain] }))) },
    view: (h) => {
      const { basket, texts, words } = h.reads;
      const { store } = texts;
      const { place } = h.props;

      const product = Option.map(
        AsyncResult.value(h.queries.product),
        ({ currency, group, isSoldOut, name, offers, slug }) => {
          const [first, ...others] = offers;
          const price = priceOf(words, store, currency, first);
          return h.div.class("card row-apart").children(
            h.div(
              h.strong.attr("lang", foreign(words, name)).children(name.text),
              h.div.class("faint small").attr("lang", foreign(words, group.name)).children(group.name.text),
            ),
            h.div.class("row").children(
              h.strong(Array.isReadonlyArrayEmpty(others) ? price : store.from(price)),
              isSoldOut
                ? Status(h, "quiet", store.soldOut)
                : LinkButton(h, {
                    label: store.orderOne(name.text),
                    href: CustomerRoute.Product.href({ params: { group: group.slug, product: slug } }),
                  }),
            ),
          );
        },
      );

      const domain = Option.flatMap(AsyncResult.value(h.queries.found), ({ awaited, currency, domains }) =>
        pipe(
          Option.flatMap(nameIn(place), wholeName),
          Option.filter((name) => !Array.contains(awaited, name)),
          Option.flatMap((name) => Array.findFirst(domains, (found) => found.name === name)),
          Option.map((found) => {
            const price = newPrice(words, store, currency, found);
            return h.div.class("card row-apart").children(
              h.div(
                h.strong(words.format.host(found.name)),
                h.div.class("small").children(StateOf(h, store, found.state)),
              ),
              h.div.class("row").children(
                price !== null && h.strong(price),
                Array.some(basket.contents.domains, ({ name }) => name === found.name)
                  ? h.a.attr("href", cartHref).children(store.cart.inside)
                  : canOrder(found) &&
                      Button(h, {
                        label: store.put,
                        onPress: Message.Took({ domain: usualDomain(found.name, "register") }),
                      }),
              ),
            );
          }),
        ),
      );

      // What the store does not have any more is only a link in the answer.
      return h.div.children(Option.getOrNull(Option.firstSomeOf([product, domain])));
    },
  })
  .pipe(Component.provide([ShowProduct.layer, FollowDomains.layer]));
