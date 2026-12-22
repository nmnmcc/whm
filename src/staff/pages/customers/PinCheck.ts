/** Tells whether somebody on the telephone knows the PIN of the person that they say they are. */
import { Redacted, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { UserId } from "#domain/Ids";
import { HeardPin, PinVerdict } from "#domain/Users";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";

class ComparePin extends UiHttpApi.CommandService<ComparePin>()("staff/ComparePin", {
  ...commands,
  group: "users",
  endpoint: "comparePhonePin",
}) {}

const PinForm = Form.about("PinForm", UserId, {
  input: HeardPin,
  command: ComparePin,
  needs: "customers.access",
  args: (payload, id) => ({ params: { id }, payload }),
  isOnceOnly: true,
  isFleeting: true,
});

const Message = UiSchema.TaggedEnum({ Compared: PinVerdict.fields });

export const PinCheck = Html.component({
  name: "PinCheck",
  props: Schema.Struct({ userId: UserId }),
  model: Schema.Struct({ isRight: Schema.NullOr(Schema.Boolean) }),
  message: Message,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => ({ isRight: null }),
    update: { Compared: (_, { isRight }) => ({ isRight }) },
    view: (h, { isRight }) => {
      const { texts, words } = h.reads;
      const { pin: own } = texts.customers.people;
      return h.section.class("stack").children(
        h.h2(own.title),
        h.p.class("faint small").children(own.intro),
        isRight !== null &&
          h.p
            .class(isRight ? "notice notice-good" : "notice notice-bad")
            .attr("role", "status")
            .children(isRight ? own.right : own.wrong),
        PinForm(h, {
          props: { subject: h.props.userId, initial: { pin: Redacted.make("") } },
          onEmit: { Sent: ({ result }) => Message.Compared(result) },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              fields.password(fields.cell("pin"), { label: own.heard, autocomplete: "off" }),
              fields.submit(own.compare),
            );
          },
        }),
      );
    },
  })
  .pipe(Component.provide(ComparePin.layer));
