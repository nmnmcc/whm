/** The form in front of an invoice that moves its next automatic charge to another day. */
import { Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Effects } from "#components/Effects";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Day, Facts } from "#components/Show";
import { Words } from "#components/Words";
import { CalendarDate } from "#domain/CalendarDate";
import { InvoiceId } from "#domain/Ids";
import { Charge, ChargeSpan } from "#domain/Invoices";
import { Money } from "#domain/Money";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { methodName } from "./Charged.ts";

class MoveCharge extends UiHttpApi.CommandService<MoveCharge>()("customer/MoveCharge", {
  ...commands,
  group: "billing",
  endpoint: "moveCharge",
}) {}

const ChargeDayForm = Form.about("ChargeDayForm", InvoiceId, {
  input: Schema.Struct({ on: CalendarDate }),
  command: MoveCharge,
  args: (payload, id) => ({ params: { id }, payload }),
});

const Message = UiSchema.TaggedEnum({ Moved: {} });
const Events = UiSchema.TaggedEnum({ Saved: {} });

export const ChargeDay = Html.component({
  name: "ChargeDay",
  props: Schema.Struct({
    id: InvoiceId,
    balance: Money,
    charge: Charge,
    movable: ChargeSpan,
    /** The page that this is in front of. */
    back: Schema.String,
  }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: { Moved: ($) => $.emit(Events.Saved()) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { format, messages } = words;
      const { invoice: own } = texts.billing;
      const { back, balance, charge, id, movable } = h.props;
      return ChargeDayForm(h, {
        props: { success: null, subject: id, initial: { on: charge.day } },
        onEmit: { Sent: () => Message.Moved() },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          const { on } = form.whole.value;
          return fields.form(
            Facts(h, [
              [own.later.planned, Day(h, words, charge.day)],
              [messages.document.method, methodName(charge.method)],
            ]),
            fields.day(fields.cell("on"), {
              label: own.later.day,
              hint: own.later.span(format.day(movable.from), format.day(movable.until)),
            }),
            // An empty field has no day.
            Schema.is(CalendarDate)(on) &&
              Effects(h, words, [{ icon: "schedule", name: own.chargeOn(format.day(on)), end: format.money(balance) }]),
            fields.finish(messages.common.save, back),
          );
        },
      });
    },
  })
  .pipe(Component.provide(MoveCharge.layer));
