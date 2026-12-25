/** The labels that staff give to orders, each for those of one status. They are changed together, in front of the list. */
import { Array, Effect, Number, Option, Schema, Struct } from "effect";
import { Command, Component, Mount, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { IconButton } from "#components/Button";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Close } from "#components/Front";
import { Sorting } from "#components/Sorting";
import { Words } from "#components/Words";
import { OrderLabelId } from "#domain/Ids";
import { OrderLabelDraft, OrderLabelView } from "#domain/Orders";
import { OrderStatus } from "#domain/Vocabulary";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class SaveLabels extends UiHttpApi.CommandService<SaveLabels>()("staff/SaveOrderLabels", {
  ...commands,
  group: "staffOrders",
  endpoint: "saveLabels",
}) {}

const Drafts = Schema.Struct({
  /** Those that there were when the form was opened. Of them alone it can say that they are gone. */
  known: Schema.Array(OrderLabelId),
  /** Each has a number that it keeps, wherever it goes. */
  rows: Schema.Array(Schema.Struct({ ...OrderLabelDraft.fields, row: Schema.Int })),
});

const LabelsForm = Form.make("OrderLabelsForm", {
  input: Drafts,
  command: SaveLabels,
  args: ({ known, rows }) => ({
    payload: {
      labels: Array.map(rows, Struct.omit(["row"])),
      removed: Array.filter(known, (id) => !Array.some(rows, (row) => row.id === id)),
    },
  }),
});

/** Whoever adds a row goes on with its name. */
const Begin = Mount.make("Begin", {}, (row: HTMLDivElement) =>
  Effect.as(
    Effect.sync(() => row.querySelector("input")?.focus()),
    Component.noop,
  ),
);

const Message = UiSchema.TaggedEnum({ Saved: {} });

export const OrderLabels = Html.component({
  name: "OrderLabels",
  props: Schema.Struct({
    labels: Schema.Array(OrderLabelView),
    /** Where the way back leads. */
    back: Schema.String,
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(Close.make({ name: "form" }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { common, vocabulary } = words.messages;
      const { labels: own } = texts.sales;
      const { back, labels } = h.props;
      const options = Array.map(OrderStatus.literals, (value) => ({ value, label: vocabulary.orderStatus[value] }));

      return LabelsForm(h, {
        props: {
          subject: null,
          initial: {
            known: Array.map(labels, Struct.get("id")),
            rows: Array.map(labels, ({ id, name, status }, row) => ({ id, name, status, row })),
          },
        },
        onEmit: { Sent: () => Message.Saved() },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          const rows = fields.cell("rows");
          const last = Array.reduce(rows.value, 0, (most, { row }) => Number.max(most, row));
          return fields.form(
            h.div.class("order-labels unlabelled").children(
              Array.isReadonlyArrayNonEmpty(rows.value) &&
                h.div
                  .class("order-label task-heads")
                  .attr("aria-hidden", "true")
                  .children(
                    h.span(own.name),
                    h.span(own.status),
                    h.span.class("order-label-count").children(texts.titles.Orders),
                  ),
              form.control(h, rows.path, (within, tell) => {
                const inner = Fields.of(within, words, form);
                const entries = Form.entriesOf(rows);
                return Sorting(within, words, {
                  rows: Array.map(rows.value, ({ name, row }) => ({
                    id: `${row}`,
                    name: name === "" ? own.add : name,
                  })),
                  moved: (from, to) => tell(Form.arranged(rows, from, to)),
                  row: (index) => {
                    const entry = entries[index];
                    if (entry === undefined) return null;
                    const { id } = entry.value;
                    const orders = Option.match(
                      Array.findFirst(labels, (label) => label.id === id),
                      { onNone: () => 0, onSome: Struct.get("orders") },
                    );
                    const place = within.div.class("order-label");
                    return (id === null ? place.onMount(Begin()) : place).children(
                      inner.text(Form.at(entry, "name"), { label: own.name, none: own.name }),
                      inner.select(Form.at(entry, "status"), { label: own.status, options }),
                      within.span.class("order-label-count").children(words.format.number(orders)),
                      (id === null || visit.may("settings.delete")) &&
                        form.changes(
                          IconButton(within, {
                            icon: "delete",
                            label: common.about(common.remove, entry.value.name || own.add),
                            isBare: true,
                          }),
                          Form.removed(rows, index),
                        ),
                    );
                  },
                });
              }),
            ),
            h.div(
              fields.changes(
                own.add,
                Form.added(rows, { id: null, name: "", status: "pending", row: last + 1 }),
                "add",
              ),
            ),
            fields.finish(common.save, back),
          );
        },
      });
    },
  })
  .pipe(Component.provide([SaveLabels.layer, Close.layer]));
