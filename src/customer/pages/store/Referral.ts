/** Where the link of an affiliate leads: it is remembered who brought the visitor, who goes on to the store. */
import { DateTime, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Page } from "#components/Page";
import { Words } from "#components/Words";
import { rememberedDays } from "#domain/Affiliates";
import { NotFound } from "#domain/Errors";

import { Basket, Change, changing } from "../../Basket.ts";
import { commands } from "../../Client.ts";
import { CustomerRoute, type ProductPath } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class CountVisit extends UiHttpApi.CommandService<CountVisit>()("customer/CountVisit", {
  ...commands,
  group: "affiliateLinks",
  endpoint: "visit",
  invalidates: () => [],
}) {}

const Message = UiSchema.TaggedEnum({
  Counted: {},
  /** Nobody has the code. Whoever brought the visitor before still counts. */
  Unknown: {},
});

const { Product, Store } = Router.navigable(CustomerRoute);

const productAt = ([group, , product]: ProductPath) => Product.replace({ params: { group, product } });

export const Referral = Html.component({
  name: "Referral",
  props: Schema.Struct({ route: CustomerRoute.subset(["Referral"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit, basket: Basket },
})
  .make({
    init: ($) =>
      $.set(null).run(
        // The visitor does not have to know if the visit could not be counted.
        CountVisit.make({ params: $.props.route.params }).pipe(
          Command.match({
            onSuccess: () => Message.Counted(),
            onFailure: (failure) => (Schema.is(NotFound)(failure) ? Message.Unknown() : Message.Counted()),
          }),
        ),
      ),
    update: ($, message) => {
      const { params, search } = $.props.route;
      const onward = (search.to === undefined ? Store.replace() : productAt(search.to)).pipe(Command.asNoop);
      return Message.match(message, {
        Counted: () => {
          const referral = {
            code: params.code,
            until: DateTime.add($.reads.visit.openedAt, { days: rememberedDays }),
          };
          return $.send(Basket, changing(Change.Referred({ referral }))).run(onward);
        },
        Unknown: () => $.run(onward),
      });
    },
    view: (h) => {
      const { texts, words } = h.reads;
      return Page(h, {
        props: { title: texts.titles.Referral, isPrivate: true },
        view: (page) =>
          h.section
            .class("stack")
            .children(
              page.title(h.h1),
              h.p.class("loading").attr("role", "status").children(words.messages.common.loading),
              h.p(h.a.attr("href", CustomerRoute.Store.href()).children(texts.store.cart.toStore)),
            ),
      });
    },
  })
  .pipe(Component.provide(CountVisit.layer));
