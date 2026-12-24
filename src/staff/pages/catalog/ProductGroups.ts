import { Array, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Editing, Heading } from "#components/Editing";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import * as Order from "#components/Order";
import { Page } from "#components/Page";
import { Status } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { ProductGroupId } from "#domain/Ids";
import { ProductGroupInput } from "#domain/ProductGroups";
import type { ProductEntry } from "#domain/Products";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { searchFields } from "../../SearchFields.ts";
import { Texts } from "../../Texts.ts";
import { followingSlug, ListProductGroups, ListProducts } from "./Parts.ts";

class AddGroup extends UiHttpApi.CommandService<AddGroup>()("staff/AddProductGroup", {
  ...commands,
  group: "catalog",
  endpoint: "addGroup",
}) {}
class EditGroup extends UiHttpApi.CommandService<EditGroup>()("staff/EditProductGroup", {
  ...commands,
  group: "catalog",
  endpoint: "editGroup",
}) {}
class ArrangeGroups extends UiHttpApi.CommandService<ArrangeGroups>()("staff/ArrangeProductGroups", {
  ...commands,
  group: "catalog",
  endpoint: "arrangeGroups",
}) {}
class RemoveGroup extends UiHttpApi.CommandService<RemoveGroup>()("staff/RemoveProductGroup", {
  ...commands,
  group: "catalog",
  endpoint: "removeGroup",
}) {}

const AddForm = Form.make("AddForm", {
  input: ProductGroupInput,
  command: AddGroup,
  args: (payload) => ({ payload }),
});
const EditForm = Form.about("EditForm", ProductGroupId, {
  input: ProductGroupInput,
  command: EditGroup,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(ProductGroupInput);
type Values = typeof ProductGroupInput.Encoded;

const blank: Values = { name: {}, slug: "", headline: {}, hidden: false, traits: [], recommendation: null };

const GroupOrder = Order.make(
  "GroupOrder",
  { id: ProductGroupId, about: Schema.Null },
  { command: ArrangeGroups, args: (payload) => ({ payload }) },
);
const RemoveButton = Action.make("RemoveButton", ProductGroupId, {
  command: RemoveGroup,
  needs: "catalog.delete",
  args: (id) => ({ params: { id } }),
});

const Message = UiSchema.TaggedEnum({ Saved: {} });

const { ProductGroups: address } = Router.navigable(StaffRoute);

export const ProductGroups = Html.component({
  name: "ProductGroups",
  props: Schema.Struct({ route: StaffRoute.subset(["ProductGroups"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    groups: { query: ListProductGroups, args: () => ({}) },
    products: { query: ListProducts, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { catalog: common, titles } = texts;
      const own = common.groups;

      const inputs = (form: Fields.Parts<Values>, isNew: boolean, products: ReadonlyArray<ProductEntry>) => {
        const fields = Fields.of(h, words, form);
        const name = fields.cell("name");
        const { recommendation } = form.whole.value;
        return fields.form(
          fields.translated(
            isNew
              ? {
                  ...name,
                  set: (next) => ({
                    ...form.whole.value,
                    name: next,
                    slug: followingSlug(form.whole.value.slug, { from: name.value, to: next }, words),
                  }),
                }
              : name,
            { label: common.name },
          ),
          fields.translated(fields.cell("headline"), { label: own.headline, rows: 3 }),
          fields.entries(fields.cell("traits"), {
            label: own.traits,
            hint: own.traitsHint,
            add: own.addTrait,
            blank: { id: null, name: {} },
            isOrdered: true,
            entry: (trait) => fields.translated(Form.at(trait, "name"), { label: own.trait }),
          }),
          Array.isReadonlyArrayNonEmpty(products) &&
            fields.optionalSelect(
              {
                path: "recommendation",
                value: recommendation?.productId ?? null,
                set: (productId) => ({
                  ...form.whole.value,
                  recommendation: productId === null ? null : { productId, text: recommendation?.text ?? {} },
                }),
              },
              {
                label: own.recommended,
                options: Array.map(products, ({ id, name: called }) => ({
                  value: id,
                  label: words.translate(called),
                })),
              },
            ),
          recommendation !== null &&
            fields.translated(
              {
                path: "recommendation.text",
                value: recommendation.text,
                set: (text) => ({ ...form.whole.value, recommendation: { ...recommendation, text } }),
              },
              { label: own.recommendedText },
            ),
          fields.text(fields.cell("slug"), { label: common.address }),
          searchFields(fields, common, fields.cell("searchTexts")),
          fields.checkbox(fields.cell("hidden"), { label: common.status.unlisted }),
          fields.finish(words.messages.common.save, StaffRoute.ProductGroups.href()),
        );
      };

      const add = {
        label: own.add,
        href: StaffRoute.ProductGroups.href({ search: { edit: "new" } }),
      };
      return Page(h, {
        props: { title: titles.ProductGroups },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), add),
            Loaded(
              h,
              words,
              AsyncResult.all({ groups: h.queries.groups, products: h.queries.products }),
              ({ groups, products }) =>
                h.div.class("stack").children(
                  Editing(h, h.props.route.search.edit, groups, {
                    adding: {
                      title: own.add,
                      form: () =>
                        AddForm(h, {
                          props: { subject: null, initial: blank },
                          onEmit: { Sent: () => Message.Saved() },
                          view: (form) => inputs(form, true, []),
                        }),
                    },
                    changing: {
                      title: own.edit,
                      form: (group) =>
                        EditForm(h, {
                          props: { subject: group.id, initial: filled(group) },
                          onEmit: { Sent: () => Message.Saved() },
                          view: (form) =>
                            inputs(
                              form,
                              false,
                              Array.filter(products, ({ place }) => place?.groupId === group.id),
                            ),
                        }),
                    },
                  }),
                  Table(h, words, {
                    rows: groups,
                    key: ({ id }) => id,
                    empty: { add },
                    columns: [
                      {
                        name: common.name,
                        cell: ({ id, name }) =>
                          h.a
                            .attr("href", StaffRoute.ProductGroups.href({ search: { edit: id } }))
                            .children(words.translate(name)),
                      },
                      {
                        name: common.state,
                        cell: ({ hidden }) =>
                          hidden ? Status(h, "warn", common.status.unlisted) : Status(h, "good", common.status.listed),
                      },
                      {
                        name: titles.Products,
                        isNumber: true,
                        cell: (group) => words.format.number(group.products),
                      },
                      {
                        name: words.messages.common.places.name,
                        cell: ({ id, name }) =>
                          GroupOrder(h, {
                            key: id,
                            props: {
                              id,
                              about: null,
                              all: Array.map(groups, (group) => group.id),
                              label: words.translate(name),
                            },
                          }),
                      },
                      {
                        name: null,
                        cell: ({ id, name }) =>
                          RemoveButton(h, {
                            key: id,
                            props: {
                              subject: id,
                              label: words.messages.common.remove,
                              look: "text",
                              doubt: {
                                question: common.question(words.translate(name)),
                                consequence: common.consequence,
                              },
                            },
                          }),
                      },
                    ],
                  }),
                ),
            ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      ListProductGroups.layer,
      ListProducts.layer,
      AddGroup.layer,
      EditGroup.layer,
      ArrangeGroups.layer,
      RemoveGroup.layer,
    ]),
  );
