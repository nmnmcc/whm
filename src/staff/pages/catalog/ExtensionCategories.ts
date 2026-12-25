/** What customers narrow the list of extensions down by. */
import { Array, Schema, String, Struct } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Editing, Heading } from "#components/Editing";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import * as Order from "#components/Order";
import { Page } from "#components/Page";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { ExtensionCategoryInput } from "#domain/Extensions";
import { ExtensionCategoryId } from "#domain/Ids";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class ListExtensionCategories extends UiHttpApi.QueryService<ListExtensionCategories>()(
  "staff/ListExtensionCategories",
  { ...queries, group: "catalog", endpoint: "extensionCategories" },
) {}
class AddExtensionCategory extends UiHttpApi.CommandService<AddExtensionCategory>()("staff/AddExtensionCategory", {
  ...commands,
  group: "catalog",
  endpoint: "addExtensionCategory",
}) {}
class EditExtensionCategory extends UiHttpApi.CommandService<EditExtensionCategory>()("staff/EditExtensionCategory", {
  ...commands,
  group: "catalog",
  endpoint: "editExtensionCategory",
}) {}
class RemoveExtensionCategory extends UiHttpApi.CommandService<RemoveExtensionCategory>()(
  "staff/RemoveExtensionCategory",
  { ...commands, group: "catalog", endpoint: "removeExtensionCategory" },
) {}

const AddForm = Form.make("AddForm", {
  input: ExtensionCategoryInput,
  command: AddExtensionCategory,
  args: (payload) => ({ payload }),
});
const EditForm = Form.about("EditForm", ExtensionCategoryId, {
  input: ExtensionCategoryInput,
  command: EditExtensionCategory,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(ExtensionCategoryInput);

const RemoveButton = Action.make("RemoveButton", ExtensionCategoryId, {
  command: RemoveExtensionCategory,
  args: (id) => ({ params: { id } }),
});

class ArrangeCategories extends UiHttpApi.CommandService<ArrangeCategories>()("staff/ArrangeExtensionCategories", {
  ...commands,
  group: "catalog",
  endpoint: "arrangeExtensionCategories",
}) {}
/** Its place in the filter of the store. */
const CategoryOrder = Order.make(
  "ExtensionCategoryOrder",
  { id: ExtensionCategoryId, about: Schema.Null },
  { command: ArrangeCategories, args: (payload) => ({ payload }) },
);

const Message = UiSchema.TaggedEnum({ Saved: {} });

const { ExtensionCategories: address } = Router.navigable(StaffRoute);

export const ExtensionCategories = Html.component({
  name: "ExtensionCategories",
  props: Schema.Struct({ route: StaffRoute.subset(["ExtensionCategories"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { categories: { query: ListExtensionCategories, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { common } = words.messages;
      const own = texts.catalog.extensions.category;

      const inputs = (fields: Fields.Fields<typeof Message.Type, typeof ExtensionCategoryInput.Encoded>) => {
        const { path, set, value } = fields.cell("extensions");
        return fields.form(
          fields.translated(fields.cell("name"), { label: own.name }),
          fields.names(
            { path, value, set: (next) => set(Array.map(next, String.replace(/^\./u, ""))) },
            { label: texts.titles.Extensions, hint: texts.catalog.extensions.start.hint },
          ),
          fields.finish(common.save, address.href()),
        );
      };

      const add = { label: own.add, href: address.href({ search: { edit: "new" } }) };
      return Page(h, {
        props: { title: texts.titles.ExtensionCategories },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), add),
            h.p(h.a.attr("href", StaffRoute.Extensions.href()).children(texts.titles.Extensions)),
            Loaded(h, words, h.queries.categories, (categories) =>
              h.div.class("stack").children(
                Editing(h, h.props.route.search.edit, categories, {
                  adding: {
                    title: own.add,
                    form: () =>
                      AddForm(h, {
                        props: { subject: null, initial: { name: {}, extensions: [] } },
                        onEmit: { Sent: () => Message.Saved() },
                        view: (form) => inputs(Fields.of(h, words, form)),
                      }),
                  },
                  changing: {
                    title: own.edit,
                    form: (category) =>
                      EditForm(h, {
                        props: { subject: category.id, initial: filled(category) },
                        onEmit: { Sent: () => Message.Saved() },
                        view: (form) => inputs(Fields.of(h, words, form)),
                      }),
                  },
                }),
                Table(h, words, {
                  rows: categories,
                  key: ({ id }) => id,
                  empty: { add },
                  columns: [
                    {
                      name: own.name,
                      cell: ({ id, name }) =>
                        h.a.attr("href", address.href({ search: { edit: id } })).children(words.translate(name)),
                    },
                    {
                      name: texts.titles.Extensions,
                      cell: ({ extensions }) => words.format.list(Array.map(extensions, words.format.host)),
                    },
                    {
                      name: own.order,
                      cell: ({ id, name }) =>
                        CategoryOrder(h, {
                          key: `order-${id}`,
                          props: {
                            id,
                            about: null,
                            all: Array.map(categories, Struct.get("id")),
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
                            label: common.remove,
                            look: "text",
                            doubt: {
                              question: texts.catalog.question(words.translate(name)),
                              consequence: own.consequence,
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
      ListExtensionCategories.layer,
      AddExtensionCategory.layer,
      EditExtensionCategory.layer,
      RemoveExtensionCategory.layer,
      ArrangeCategories.layer,
    ]),
  );
