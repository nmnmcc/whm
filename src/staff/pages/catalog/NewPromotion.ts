import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListProductGroups, ListProducts } from "./Parts.ts";
import { AddForm, AddPromotion, blank, PromotionInputs } from "./PromotionForm.ts";

const { Promotions: list } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Added: {} });

export const NewPromotion = Html.component({
  name: "NewPromotion",
  props: Schema.Struct({ route: StaffRoute.subset(["NewPromotion"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    groups: { query: ListProductGroups, args: () => ({}) },
    products: { query: ListProducts, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: { Added: ($) => $.run(list.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { groups, products } = h.queries;
      return Page(h, {
        props: { title: texts.titles.NewPromotion },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            Loaded(h, words, AsyncResult.all({ groups, products }), (shelves) =>
              AddForm(h, {
                props: { subject: null, initial: blank },
                onEmit: { Sent: () => Message.Added() },
                view: (form) => PromotionInputs(h, words, texts, form, shelves, visit.site.currencies),
              }),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListProductGroups.layer, ListProducts.layer, AddPromotion.layer]));
