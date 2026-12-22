/** The statuses that the operator gives to orders, besides those that wsctl knows. */
import { Array, Number, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Editing, Heading } from "#components/Editing";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Empty } from "#components/Show";
import { OrderBadge } from "#components/Status";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { OrderLabelId } from "#domain/Ids";
import { type OrderLabel, OrderLabelInput } from "#domain/Orders";
import { Hue, OrderStatus } from "#domain/Vocabulary";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { LabelTag, ListLabels } from "./Labels.ts";

class AddLabel extends UiHttpApi.CommandService<AddLabel>()("staff/AddOrderLabel", {
  ...commands,
  group: "staffOrders",
  endpoint: "addLabel",
}) {}
class EditLabel extends UiHttpApi.CommandService<EditLabel>()("staff/EditOrderLabel", {
  ...commands,
  group: "staffOrders",
  endpoint: "editLabel",
}) {}
class RemoveLabel extends UiHttpApi.CommandService<RemoveLabel>()("staff/RemoveOrderLabel", {
  ...commands,
  group: "staffOrders",
  endpoint: "removeLabel",
}) {}

const AddForm = Form.make("AddForm", {
  input: OrderLabelInput,
  command: AddLabel,
  args: (payload) => ({ payload }),
});
const EditForm = Form.about("EditForm", OrderLabelId, {
  input: OrderLabelInput,
  command: EditLabel,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(OrderLabelInput);

const RemoveButton = Action.make("RemoveButton", OrderLabelId, {
  command: RemoveLabel,
  args: (id) => ({ params: { id } }),
});

const Message = UiSchema.TaggedEnum({ Saved: {} });

const { OrderLabels: address } = Router.navigable(StaffRoute);

/** A new one comes last. */
const blankAfter = (labels: ReadonlyArray<OrderLabel>): typeof OrderLabelInput.Encoded => ({
  name: "",
  hue: null,
  status: "pending",
  position: Array.reduce(labels, 0, (last, { position }) => Number.max(last, position)) + 1,
});

export const OrderLabels = Html.component({
  name: "OrderLabels",
  props: Schema.Struct({ route: StaffRoute.subset(["OrderLabels"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { labels: { query: ListLabels, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { common, vocabulary } = words.messages;
      const { labels: own } = texts.sales;
      const { hue, hues } = texts.customers.groups;
      const add = { label: own.add, href: StaffRoute.OrderLabels.href({ search: { edit: "new" } }) };

      const inputs = (fields: Fields.Fields<typeof Message.Type, typeof OrderLabelInput.Encoded>) =>
        fields.form(
          fields.text(fields.cell("name"), { label: own.name }),
          fields.select(fields.cell("status"), {
            label: own.status,
            hint: own.statusHint,
            options: Array.map(OrderStatus.literals, (value) => ({ value, label: vocabulary.orderStatus[value] })),
          }),
          fields.optionalSelect(fields.cell("hue"), {
            label: hue,
            options: Array.map(Hue.literals, (value) => ({ value, label: hues[value] })),
          }),
          fields.integer(fields.cell("position"), { label: own.position, hint: own.positionHint }),
          fields.finish(common.save, StaffRoute.OrderLabels.href()),
        );

      return Page(h, {
        props: { title: texts.titles.OrderLabels },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), add),
            h.p(own.intro),
            Loaded(h, words, h.queries.labels, (labels) =>
              h.div.class("stack").children(
                Editing(h, h.props.route.search.edit, labels, {
                  adding: {
                    title: own.add,
                    form: () =>
                      AddForm(h, {
                        props: { subject: null, initial: blankAfter(labels) },
                        onEmit: { Sent: () => Message.Saved() },
                        view: (form) => inputs(Fields.of(h, words, form)),
                      }),
                  },
                  changing: {
                    title: own.edit,
                    form: (label) =>
                      EditForm(h, {
                        props: { subject: label.id, initial: filled(label) },
                        onEmit: { Sent: () => Message.Saved() },
                        view: (form) => inputs(Fields.of(h, words, form)),
                      }),
                  },
                }),
                Array.isReadonlyArrayEmpty(labels)
                  ? Empty(h, { icon: "label", text: own.none, add })
                  : Table(h, words, {
                      rows: labels,
                      key: ({ id }) => id,
                      columns: [
                        {
                          name: own.name,
                          cell: (label) =>
                            h.a
                              .attr("href", StaffRoute.OrderLabels.href({ search: { edit: label.id } }))
                              .children(LabelTag(h, label)),
                        },
                        { name: own.status, cell: ({ status }) => OrderBadge(h, words, status) },
                        { name: own.position, isNumber: true, cell: ({ position }) => words.format.number(position) },
                        {
                          name: null,
                          cell: ({ id, name }) =>
                            h.div.class("row").children(
                              h.a
                                .attr("href", StaffRoute.Orders.href({ search: { labelId: id } }))
                                .children(own.orders),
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
  .pipe(Component.provide([ListLabels.layer, AddLabel.layer, EditLabel.layer, RemoveLabel.layer]));
