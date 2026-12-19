import { Array, Schema } from "effect";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";
import { ProductId } from "#domain/Ids";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { AddForm, AddProduct, blank, choiceLayers, choices, choicesIn, ProductInputs } from "./ProductForm.ts";

const { Product: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Added: { id: ProductId } });

export const NewProduct = Html.component({
  name: "NewProduct",
  props: Schema.Struct({ route: StaffRoute.subset(["NewProduct"]) }),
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
        props: { title: texts.titles.NewProduct },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            Loaded(h, words, choicesIn(h.queries), (data) =>
              Array.isReadonlyArrayNonEmpty(data.groups)
                ? AddForm(h, {
                    props: { subject: null, initial: blank(data.groups[0].id) },
                    onEmit: { Sent: ({ result }) => Message.Added({ id: result }) },
                    view: (form) => ProductInputs(h, words, texts, form, data),
                  })
                : h.p
                    .class("notice")
                    .children(
                      texts.catalog.products.none,
                      " ",
                      h.a
                        .attr("href", StaffRoute.ProductGroups.href({ search: { edit: "new" } }))
                        .children(texts.catalog.groups.add),
                    ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([...choiceLayers, AddProduct.layer]));
