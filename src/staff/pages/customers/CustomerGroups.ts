/** Groups of customers who get the same discount. */
import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Editing, Heading } from "#components/Editing";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { GroupInput } from "#domain/Accounts";
import { CustomerGroupId } from "#domain/Ids";
import { Hue } from "#domain/Vocabulary";

import { commands } from "../../Client.ts";
import { GroupTag } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { ListGroups } from "./Groups.ts";

class AddGroup extends UiHttpApi.CommandService<AddGroup>()("staff/AddCustomerGroup", {
  ...commands,
  group: "customers",
  endpoint: "addGroup",
}) {}
class EditGroup extends UiHttpApi.CommandService<EditGroup>()("staff/EditCustomerGroup", {
  ...commands,
  group: "customers",
  endpoint: "editGroup",
}) {}
class RemoveGroup extends UiHttpApi.CommandService<RemoveGroup>()("staff/RemoveCustomerGroup", {
  ...commands,
  group: "customers",
  endpoint: "removeGroup",
}) {}

const AddForm = Form.make("AddForm", { input: GroupInput, command: AddGroup, args: (payload) => ({ payload }) });
const EditForm = Form.about("EditForm", CustomerGroupId, {
  input: GroupInput,
  command: EditGroup,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(GroupInput);

const RemoveButton = Action.make("RemoveButton", CustomerGroupId, {
  command: RemoveGroup,
  needs: "customers.delete",
  args: (id) => ({ params: { id } }),
});

const Message = UiSchema.TaggedEnum({ Saved: {} });

const { CustomerGroups: address } = Router.navigable(StaffRoute);

export const CustomerGroups = Html.component({
  name: "CustomerGroups",
  props: Schema.Struct({ route: StaffRoute.subset(["CustomerGroups"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { groups: { query: ListGroups, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { common, vocabulary } = words.messages;
      const { term } = vocabulary;
      const { groups: own } = texts.customers;

      const inputs = (fields: Fields.Fields<typeof Message.Type, typeof GroupInput.Encoded>) =>
        fields.form(
          fields.text(fields.cell("name"), { label: own.name }),
          fields.optionalSelect(fields.cell("hue"), {
            label: own.hue,
            hint: own.hueHint,
            options: Array.map(Hue.literals, (value) => ({ value, label: own.hues[value] })),
          }),
          fields.rate(fields.cell("discount"), { label: own.discount, hint: own.discountHint }),
          fields.checkbox(fields.cell("overdueExempt"), { label: term.overdueExempt }),
          fields.checkbox(fields.cell("separateInvoices"), { label: term.separateInvoices }),
          fields.checkbox(fields.cell("separateLines"), { label: term.separateLines }),
          fields.finish(common.save, StaffRoute.CustomerGroups.href()),
        );

      const add = {
        label: own.add,
        href: StaffRoute.CustomerGroups.href({ search: { edit: "new" } }),
      };
      return Page(h, {
        props: { title: texts.titles.CustomerGroups },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), add),
            h.p(own.intro),
            Loaded(h, words, h.queries.groups, (groups) =>
              h.div.class("stack").children(
                Editing(h, h.props.route.search.edit, groups, {
                  adding: {
                    title: own.add,
                    form: () =>
                      AddForm(h, {
                        props: {
                          subject: null,
                          initial: {
                            name: "",
                            hue: null,
                            discount: 0,
                            overdueExempt: false,
                            separateInvoices: false,
                            separateLines: false,
                          },
                        },
                        onEmit: { Sent: () => Message.Saved() },
                        view: (form) => inputs(Fields.of(h, words, form)),
                      }),
                  },
                  changing: {
                    title: own.edit,
                    form: (group) =>
                      EditForm(h, {
                        props: { subject: group.id, initial: filled(group) },
                        onEmit: { Sent: () => Message.Saved() },
                        view: (form) => inputs(Fields.of(h, words, form)),
                      }),
                  },
                }),
                Table(h, words, {
                  rows: groups,
                  key: ({ id }) => id,
                  empty: { add },
                  columns: [
                    {
                      name: own.name,
                      cell: (group) =>
                        h.a
                          .attr("href", StaffRoute.CustomerGroups.href({ search: { edit: group.id } }))
                          .children(GroupTag(h, group)),
                    },
                    { name: own.discount, cell: ({ discount }) => words.format.rate(discount), isNumber: true },
                    {
                      name: null,
                      cell: ({ id, name }) =>
                        h.div.class("row").children(
                          h.a
                            .attr("href", StaffRoute.Customers.href({ search: { groupId: id } }))
                            .children(own.customers),
                          RemoveButton(h, {
                            key: id,
                            props: {
                              subject: id,
                              label: common.remove,
                              look: "plain",
                              doubt: { question: own.question(name), consequence: own.consequence },
                            },
                          }),
                        ),
                    },
                  ],
                }),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListGroups.layer, AddGroup.layer, EditGroup.layer, RemoveGroup.layer]));
