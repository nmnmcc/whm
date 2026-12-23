/** The form with which staff remind customers of invoices: one mail for each of them, and what comes of it. */
import { Array, Option, Order, Schema, Struct } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import * as Amount from "#domain/Amount";
import { Reminder } from "#domain/Debtors";
import { InvoiceId } from "#domain/Ids";
import { StaffInvoiceEntry } from "#domain/Invoices";
import { Refusals } from "#domain/Several";

import { commands, queries } from "../../Client.ts";
import { Consequences } from "../../Consequences.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class Remind extends UiHttpApi.CommandService<Remind>()("staff/Remind", {
  ...commands,
  group: "staffBilling",
  endpoint: "remind",
}) {}
class ForeseeReminders extends UiHttpApi.QueryService<ForeseeReminders>()("staff/ForeseeReminders", {
  ...queries,
  group: "staffBilling",
  endpoint: "foreseeReminders",
}) {}

const Asked = Schema.Struct({ invoices: Schema.Array(InvoiceId), ...Reminder.fields });

const ReminderForm = Form.about("ReminderForm", Schema.Array(InvoiceId), {
  input: Reminder,
  command: Remind,
  args: (reminder, invoices) => ({ payload: { invoices, ...reminder } }),
});

const Effects = Html.component({
  name: "ReminderEffects",
  props: Schema.Struct({ asked: Schema.NullOr(Asked) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    found: {
      query: ForeseeReminders,
      args: ({ props: { asked } }) => (asked === null ? undefined : { payload: asked }),
      debounce: "400 millis",
    },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => h.div.attr("role", "status").children(Consequences(h, h.reads.words, h.reads.texts, h.queries.found)),
});

const read = Schema.decodeOption(Reminder);

const Refused = { refused: Refusals(Schema.String) };
const Message = UiSchema.TaggedEnum({ Sent: Refused });

export const Reminders = Html.component({
  name: "Reminders",
  props: Schema.Struct({ chosen: Schema.NonEmptyArray(StaffInvoiceEntry), back: Schema.String }),
  model: Schema.Null,
  message: Message,
  events: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: ($, sent) => $.set(null).emit(sent),
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { reminder: own } = texts.billing;
      const { back, chosen } = h.props;
      const invoices = Array.map(chosen, Struct.get("id"));
      const mails = Array.groupWith(
        Array.sortWith(chosen, ({ customer }) => customer.id, Order.String),
        (one, other) => one.customer.id === other.customer.id,
      );
      return ReminderForm(h, {
        props: {
          subject: invoices,
          initial: { until: null, hasLink: true, isEnclosed: visit.mailsCarryDocuments },
          success: null,
        },
        onEmit: { Sent: ({ result }) => Message.Sent({ refused: result }) },
        view: (within) => {
          const fields = Fields.of(h, words, within);
          const draft = Option.getOrNull(read(within.whole.value));
          return fields.form(
            Table(h, words, {
              rows: mails,
              key: ([{ customer }]) => customer.id,
              columns: [
                { name: own.to, cell: ([{ customer }]) => customer.name },
                {
                  name: texts.titles.Invoices,
                  cell: (all) => words.format.list(Array.map(all, ({ number }) => number ?? "")),
                },
                {
                  name: words.messages.document.balance,
                  isNumber: true,
                  cell: (all) =>
                    words.format.money({
                      amount: Amount.sumAll(Array.map(all, ({ balance }) => balance.amount)),
                      currency: all[0].balance.currency,
                    }),
                },
              ],
            }),
            fields.optionalDay(fields.cell("until"), { label: own.until, hint: own.untilHint }),
            fields.checkbox(fields.cell("hasLink"), { label: own.link }),
            fields.checkbox(fields.cell("isEnclosed"), { label: own.files }),
            Effects(h, { props: { asked: draft === null ? null : { invoices, ...draft } } }),
            fields.finish(own.send(words.format.count(mails.length)), back),
          );
        },
      });
    },
  })
  .pipe(Component.provide([Remind.layer, ForeseeReminders.layer]));
