/** The services that can be paid for one period more before they are invoiced, each with what brings it into the cart. */
import { Button } from "@nmnmcc/material/Button";
import { Array, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { ServiceId } from "#domain/Ids";
import type { RenewalOffer } from "#domain/Renewals";
import { counted } from "#localization/Counted";

import { Basket, Change, changing } from "../../Basket.ts";
import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class ListRenewals extends UiHttpApi.QueryService<ListRenewals>()("customer/ListRenewals", {
  ...queries,
  group: "services",
  endpoint: "renewals",
}) {}

const Message = UiSchema.TaggedEnum({ Chosen: { change: Change } });

export const RenewalOffers = Html.component({
  name: "RenewalOffers",
  props: Schema.Struct({
    /** The only one that is asked about, or nothing for all. */
    service: Schema.NullOr(ServiceId),
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, basket: Basket },
  queries: {
    offers: {
      query: ListRenewals,
      args: ({ props: { service } }) => ({ query: service === null ? {} : { service } }),
    },
  },
})
  .make({
    init: () => null,
    update: { Chosen: ($, { change }) => $.send(Basket, changing(change)) },
    view: (h) => {
      const { basket, texts, words } = h.reads;
      const { format } = words;
      const { renewals: own, list } = texts.services;
      const { contents } = basket;
      const isSingle = h.props.service !== null;

      const nameOf = ({ quantity, service: { domain, product } }: RenewalOffer) => {
        const name = counted(words, words.translate(product), quantity);
        return domain === null ? name : texts.services.title(name, format.host(domain));
      };
      const isIn = ({ service }: RenewalOffer) => Array.some(contents.renewedServices, ({ id }) => id === service.id);
      const putting = (offers: ReadonlyArray<RenewalOffer>) =>
        Message.Chosen({
          change: Change.ServicesRenewed({
            services: Array.map(offers, (offer) => ({ id: offer.service.id, name: nameOf(offer) })),
          }),
        });

      return Loaded(h, words, h.queries.offers, (offers) => {
        const rest = Array.filter(offers, (offer) => !isIn(offer));
        if (isSingle && Array.isReadonlyArrayEmpty(offers)) return h.section.attr("hidden", "");
        return h.section.class("stack").children(
          isSingle && h.h2(own.title),
          h.p(own.hint),
          Table(h, words, {
            rows: offers,
            key: ({ service }) => service.id,
            empty: { text: own.empty, add: null },
            columns: [
              {
                name: list.service,
                cell: (offer) =>
                  isSingle
                    ? nameOf(offer)
                    : h.a
                        .attr("href", CustomerRoute.Service.href({ params: { id: offer.service.id } }))
                        .children(nameOf(offer)),
              },
              { name: own.period, needsName: true, cell: ({ period }) => format.period(period) },
              { name: list.price, cell: ({ price }) => format.money(price), isNumber: true },
              {
                name: null,
                cell: (offer) =>
                  isIn(offer)
                    ? h.a.attr("href", CustomerRoute.Cart.href()).children(texts.store.cart.inside)
                    : Button(h, { label: texts.store.put, color: "outlined", onPress: putting([offer]) }).attr(
                        "aria-label",
                        own.put(nameOf(offer)),
                      ),
              },
            ],
          }),
          rest.length > 1 && h.div.children(Button(h, { label: own.all, color: "tonal", onPress: putting(rest) })),
        );
      });
    },
  })
  .pipe(Component.provide(ListRenewals.layer));
