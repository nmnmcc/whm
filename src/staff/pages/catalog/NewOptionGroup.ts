import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { AddForm, AddOptionGroup, blank, OptionGroupInputs } from "./OptionGroupForm.ts";
import { GetCatalogChoices, ListCurrencies, ListProductGroups, ListProducts } from "./Parts.ts";

const { OptionGroups: list } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Added: {}, Toggled: { id: Schema.String } });

export const NewOptionGroup = Html.component({
  name: "NewOptionGroup",
  props: Schema.Struct({ route: StaffRoute.subset(["NewOptionGroup"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    groups: { query: ListProductGroups, args: () => ({}) },
    products: { query: ListProducts, args: () => ({}) },
    currencies: { query: ListCurrencies, args: () => ({}) },
    others: { query: GetCatalogChoices, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: {
      Added: ($) => $.run(list.push().pipe(Command.asNoop)),
      // Everything is new here, and open.
      Toggled: ($) => $.model,
    },
    view: (h) => {
      const { texts, words } = h.reads;
      const { currencies, groups, others, products } = h.queries;
      return Page(h, {
        props: { title: texts.titles.NewOptionGroup },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            Loaded(h, words, AsyncResult.all({ currencies, groups, others, products }), (data) =>
              AddForm(h, {
                props: { subject: null, initial: blank },
                onEmit: { Sent: () => Message.Added() },
                view: (form) =>
                  OptionGroupInputs(h, words, texts, form, data, {
                    open: [],
                    toggled: (id) => Message.Toggled({ id }),
                  }),
              }),
            ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      ListProductGroups.layer,
      ListProducts.layer,
      ListCurrencies.layer,
      GetCatalogChoices.layer,
      AddOptionGroup.layer,
    ]),
  );
