/** How a customer ends a service. Each way says what becomes of it. */
import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { CalendarDate } from "#domain/CalendarDate";
import { ServiceId } from "#domain/Ids";
import { Cancellation } from "#domain/Services";
import { HostName } from "#domain/Text";
import { CancelKind } from "#domain/Vocabulary";

import { commands } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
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

const { Service: page } = Router.navigable(CustomerRoute);

const Message = UiSchema.TaggedEnum({ Cancelled: {} });

export const CancelForm = Html.component({
  name: "CancelForm",
  props: Schema.Struct({
    id: ServiceId,
    /** The day until which the service is paid for, if it is billed by time. */
    nextDue: Schema.NullOr(CalendarDate),
    /** Its domain, if that renews itself and the reader may change it. */
    renewedDomain: Schema.NullOr(HostName),
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: { Cancelled: ($) => $.run(page.push({ params: { id: $.props.id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { cancel: own } = texts.services;
      const { id, nextDue, renewedDomain } = h.props;
      // Without an end that it is paid for, there is only one way to end it.
      const kinds = nextDue === null ? CancelKind.pick(["immediate"]).literals : CancelKind.literals;
      const consequence = (kind: CancelKind) =>
        kind === "immediate" || nextDue === null ? own.immediate : own.endOfPeriod(words.format.day(nextDue));
      return CancellationForm(h, {
        props: {
          success: null,
          subject: id,
          initial: { kind: nextDue === null ? "immediate" : "end_of_period", reason: "", stopDomain: false },
        },
        onEmit: { Sent: () => Message.Cancelled() },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          const kind = fields.cell("kind");
          return fields.form(
            fields.select(kind, {
              label: own.kind,
              hint: consequence(kind.value),
              options: Array.map(kinds, (value) => ({ value, label: words.messages.vocabulary.cancelKind[value] })),
            }),
            renewedDomain !== null &&
              fields.checkbox(fields.cell("stopDomain"), {
                label: own.stopDomain(words.format.host(renewedDomain)),
                hint: own.stopDomainHint,
              }),
            fields.area(fields.cell("reason"), { label: own.reason }),
            fields.finish(own.submit, CustomerRoute.Service.href({ params: { id } })),
          );
        },
      });
    },
  })
  .pipe(Component.provide(CancelService.layer));
