import { Array, Option, pipe, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Words } from "#components/Words";
import { CustomerRoute } from "#customer/routes";
import { ProductId } from "#domain/Ids";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { GetProduct, ProductState } from "./Parts.ts";
import { choiceLayers, choices, choicesIn, EditForm, EditProduct, filledWith, ProductInputs } from "./ProductForm.ts";

class DuplicateProduct extends UiHttpApi.CommandService<DuplicateProduct>()("staff/DuplicateProduct", {
  ...commands,
  group: "catalog",
  endpoint: "duplicateProduct",
}) {}
class RemoveProduct extends UiHttpApi.CommandService<RemoveProduct>()("staff/RemoveProduct", {
  ...commands,
  group: "catalog",
  endpoint: "removeProduct",
}) {}

const args = (id: ProductId) => ({ params: { id } });
const DuplicateButton = Action.make("DuplicateButton", ProductId, { command: DuplicateProduct, args });
const RemoveButton = Action.make("RemoveButton", ProductId, { command: RemoveProduct, needs: "catalog.delete", args });

const { Addons: addons, Product: address, Products: list } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Duplicated: { id: ProductId }, Removed: { isAddon: Schema.Boolean } });

export const Product = Html.component({
  name: "Product",
  props: Schema.Struct({ route: StaffRoute.subset(["Product"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    product: { query: GetProduct, args: ({ props: { route } }) => ({ params: route.params }) },
    ...choices,
  },
})
  .make({
    init: () => null,
    update: {
      Duplicated: ($, { id }) =>
        $.run(address.push({ params: { id }, search: { copied: "yes" } }).pipe(Command.asNoop)),
      Removed: ($, { isAddon }) => $.run((isAddon ? addons : list).push().pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, words } = h.reads;
      const { catalog: common } = texts;
      const own = common.products;
      return LoadedPage(
        h,
        words,
        AsyncResult.all({ product: h.queries.product, data: choicesIn(h.queries) }),
        ({ data, product }) => {
          const name = words.translate(product.name);
          const inStore = pipe(
            data.groups,
            Array.findFirst(({ id }) => id === product.place?.groupId),
            Option.flatMap(({ slug: group }) =>
              product.place === null
                ? Option.none()
                : Option.some(CustomerRoute.Product.href({ params: { group, product: product.place.slug } })),
            ),
            Option.getOrNull,
          );
          return Page(h, {
            props: { title: name },
            view: (page) =>
              h.section
                .key(product.id)
                .class("stack")
                .children(
                  Head(h, {
                    title: page.title(h.h1),
                    state: ProductState(h, texts, product),
                    actions: [
                      inStore !== null &&
                        h.a.class("button").attrs({ href: inStore, rel: "external" }).children(common.view),
                      h.a
                        .class("button")
                        .attr("href", StaffRoute.ProductFields.href({ params: { id: product.id } }))
                        .children(texts.titles.CustomFields),
                      DuplicateButton(h, {
                        props: { subject: product.id, label: own.duplicate },
                        onEmit: { Done: ({ result }) => Message.Duplicated({ id: result }) },
                      }),
                      RemoveButton(h, {
                        props: {
                          subject: product.id,
                          label: words.messages.common.remove,
                          look: "bad",
                          doubt: { question: common.question(name), consequence: common.consequence },
                        },
                        onEmit: { Done: () => Message.Removed({ isAddon: product.place === null }) },
                      }),
                    ],
                  }),
                  product.hidden &&
                    h.props.route.search.copied !== undefined &&
                    h.p.class("notice").attr("role", "status").children(own.copied),
                  EditForm(h, {
                    props: { subject: product.id, initial: filledWith(product) },
                    view: (form) => ProductInputs(h, words, texts, form, data, product),
                  }),
                ),
          });
        },
      );
    },
  })
  .pipe(
    Component.provide([
      GetProduct.layer,
      ...choiceLayers,
      EditProduct.layer,
      DuplicateProduct.layer,
      RemoveProduct.layer,
    ]),
  );
