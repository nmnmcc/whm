import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { AddAddon, AddForm, AddonInputs, blank } from "./AddonForm.ts";
import { ListCurrencies, ListProductGroups, ListProducts } from "./Parts.ts";

const { Addons: list } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Added: {} });

export const NewAddon = Html.component({
  name: "NewAddon",
  props: Schema.Struct({ route: StaffRoute.subset(["NewAddon"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    groups: { query: ListProductGroups, args: () => ({}) },
    products: { query: ListProducts, args: () => ({}) },
    currencies: { query: ListCurrencies, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: { Added: ($) => $.run(list.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { currencies, groups, products } = h.queries;
      return Page(h, {
        props: { title: texts.titles.NewAddon },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            Loaded(h, words, AsyncResult.all({ currencies, groups, products }), (data) =>
              AddForm(h, {
                props: { subject: null, initial: blank },
                onEmit: { Sent: () => Message.Added() },
                view: (form) => AddonInputs(h, words, texts, form, data),
              }),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListProductGroups.layer, ListProducts.layer, ListCurrencies.layer, AddAddon.layer]));
