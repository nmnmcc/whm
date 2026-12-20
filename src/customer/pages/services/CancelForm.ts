/** How a customer ends a service. Each way says what becomes of it. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { CalendarDate } from "#domain/CalendarDate";
import { ServiceId } from "#domain/Ids";
import { Cancellation } from "#domain/Services";
import { CancelKind } from "#domain/Vocabulary";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";

class CancelService extends UiHttpApi.CommandService<CancelService>()("customer/CancelService", {
  ...commands,
  group: "services",
  endpoint: "cancel",
}) {}

const CancellationForm = Form.about("CancellationForm", ServiceId, {
  input: Cancellation,
  command: CancelService,
  args: (payload, id) => ({ params: { id }, payload }),
});

export const CancelForm = Html.component({
  name: "CancelForm",
  /** The day until which the service is paid for, if it is billed by time. */
  props: Schema.Struct({ id: ServiceId, nextDue: Schema.NullOr(CalendarDate) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { cancel: own } = texts.services;
      const { id, nextDue } = h.props;
      // Without an end that it is paid for, there is only one way to end it.
      const kinds = nextDue === null ? CancelKind.pick(["immediate"]).literals : CancelKind.literals;
      const consequence = (kind: CancelKind) =>
        kind === "immediate" || nextDue === null ? own.immediate : own.endOfPeriod(words.format.day(nextDue));
      return CancellationForm(h, {
        props: {
          success: null,
          subject: id,
          initial: { kind: nextDue === null ? "immediate" : "end_of_period", reason: "" },
        },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          const kind = fields.cell("kind");
          return fields.form(
            fields.select(kind, {
              label: own.kind,
              hint: consequence(kind.value),
              options: Array.map(kinds, (value) => ({ value, label: words.messages.vocabulary.cancelKind[value] })),
            }),
            fields.area(fields.cell("reason"), { label: own.reason }),
            fields.submit(own.submit),
          );
        },
      });
    },
  })
  .pipe(Component.provide(CancelService.layer));
