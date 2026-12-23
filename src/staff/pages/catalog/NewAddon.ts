import { Schema } from "effect";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";
import { ProductId } from "#domain/Ids";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { AddForm, AddProduct, blankAddon, choiceLayers, choices, choicesIn, ProductInputs } from "./ProductForm.ts";

const { Product: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Added: { id: ProductId } });

export const NewAddon = Html.component({
  name: "NewAddon",
  props: Schema.Struct({ route: StaffRoute.subset(["NewAddon"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: choices,
})
  .make({
    init: () => null,
    update: { Added: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      return Page(h, {
        props: { title: texts.titles.NewAddon },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            Loaded(h, words, choicesIn(h.queries), (data) =>
              AddForm(h, {
                props: { subject: null, initial: blankAddon },
                onEmit: { Sent: ({ result }) => Message.Added({ id: result }) },
                view: (form) => ProductInputs(h, words, texts, form, data),
              }),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([...choiceLayers, AddProduct.layer]));
