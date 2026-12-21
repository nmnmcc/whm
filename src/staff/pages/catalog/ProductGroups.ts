import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Editing, Heading } from "#components/Editing";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Badge } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { ProductGroupId } from "#domain/Ids";
import { ProductGroupInput } from "#domain/ProductGroups";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { searchFields } from "../../SearchFields.ts";
import { Texts } from "../../Texts.ts";
import * as Order from "./Order.ts";
import { followingSlug, ListProductGroups } from "./Parts.ts";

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

const GroupOrder = Order.make("GroupOrder", ProductGroupId, ArrangeGroups);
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
  queries: { groups: { query: ListProductGroups, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { catalog: common, titles } = texts;
      const own = common.groups;

      const inputs = (form: Fields.Parts<Values>, isNew: boolean) => {
        const fields = Fields.of(h, words, form);
        const name = fields.cell("name");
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
          fields.translated(fields.cell("headline"), { label: own.headline, hint: own.headlineHint, rows: 3 }),
          fields.text(fields.cell("slug"), { label: common.address, hint: common.addressHint }),
          searchFields(fields, common, fields.cell("searchTexts")),
          fields.checkbox(fields.cell("hidden"), { label: common.hidden, hint: own.hiddenHint }),
          fields.finish(words.messages.common.save, StaffRoute.ProductGroups.href()),
        );
      };

      return Page(h, {
        props: { title: titles.ProductGroups },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), {
              label: own.add,
              href: StaffRoute.ProductGroups.href({ search: { edit: "new" } }),
            }),
            Loaded(h, words, h.queries.groups, (groups) =>
              h.div.class("stack").children(
                Editing(h, h.props.route.search.edit, groups, {
                  adding: {
                    title: own.add,
                    form: () =>
                      AddForm(h, {
                        props: { subject: null, initial: { name: {}, slug: "", headline: {}, hidden: false } },
                        onEmit: { Sent: () => Message.Saved() },
                        view: (form) => inputs(form, true),
                      }),
                  },
                  changing: {
                    title: own.edit,
                    form: (group) =>
                      EditForm(h, {
                        props: { subject: group.id, initial: filled(group) },
                        onEmit: { Sent: () => Message.Saved() },
                        view: (form) => inputs(form, false),
                      }),
                  },
                }),
                Table(h, words, {
                  rows: groups,
                  key: ({ id }) => id,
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
                        hidden ? Badge(h, "warn", common.hidden) : Badge(h, "good", common.onSale),
                    },
                    {
                      name: titles.Products,
                      isNumber: true,
                      cell: ({ products }) => words.format.number(products),
                    },
                    {
                      name: common.order.name,
                      cell: ({ id, name }) =>
                        GroupOrder(h, {
                          key: id,
                          props: { id, all: Array.map(groups, (group) => group.id), label: words.translate(name) },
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
                            look: "plain",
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
      AddGroup.layer,
      EditGroup.layer,
      ArrangeGroups.layer,
      RemoveGroup.layer,
    ]),
  );
