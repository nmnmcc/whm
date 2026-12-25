/**
 * Tells whether somebody on the telephone is the person that they say they are: they know the PIN of that person, or a
 * code that a mail brings there while they speak.
 */
import { Redacted, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { UserId } from "#domain/Ids";
import type { Need } from "#domain/Permission";
import type { StaffVisit } from "#domain/Site";
import { HeardPin, PinVerdict } from "#domain/Users";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";

class ComparePin extends UiHttpApi.CommandService<ComparePin>()("staff/ComparePin", {
  ...commands,
  group: "users",
  endpoint: "comparePhonePin",
}) {}
class SendCode extends UiHttpApi.CommandService<SendCode>()("staff/SendPhoneCode", {
  ...commands,
  group: "users",
  endpoint: "sendPhoneCode",
}) {}

const PinForm = Form.about("PinForm", UserId, {
  input: HeardPin,
  command: ComparePin,
  needs: "customers.access",
  args: (payload, id) => ({ params: { id }, payload }),
  isOnceOnly: true,
  isFleeting: true,
});
const CodeButton = Action.make("PhoneCodeButton", UserId, {
  command: SendCode,
  needs: "customers.access",
  args: (id) => ({ params: { id } }),
});

/** Whether there are PINs at all, and whoever looks may help with them. */
export const mayCheckCallers = ({
  may,
  site,
}: {
  readonly may: (needed: Need) => boolean;
  readonly site: Pick<typeof StaffVisit.Type.site, "phonePin">;
}): boolean => site.phonePin && may("customers.access");

const Message = UiSchema.TaggedEnum({ Compared: PinVerdict.fields });

export const PinCheck = Html.component({
  name: "PinCheck",
  props: Schema.Struct({ userId: UserId }),
  model: Schema.Struct({ verdict: Schema.NullOr(PinVerdict) }),
  message: Message,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => ({ verdict: null }),
    update: { Compared: (_, { shown }) => ({ verdict: { shown } }) },
    view: (h, { verdict }) => {
      const { texts, words } = h.reads;
      const { pin: own } = texts.customers.people;
      const { userId } = h.props;
      return h.div.class("stack").children(
        PinForm(h, {
          props: { subject: userId, initial: { pin: Redacted.make("") } },
          onEmit: { Sent: ({ result }) => Message.Compared(result) },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              fields.password(fields.cell("pin"), { label: own.heard, autocomplete: "off" }),
              h.div
                .class("row")
                .children(
                  fields.submit(own.compare, "side"),
                  CodeButton(h, { props: { subject: userId, label: own.sendCode, success: own.codeSent } }),
                ),
            );
          },
        }),
        verdict !== null &&
          h.p
            .class(verdict.shown === null ? "notice notice-bad" : "notice notice-good")
            .attr("role", "status")
            .children(verdict.shown === null ? own.wrong : { pin: own.right, code: own.codeRight }[verdict.shown]),
      );
    },
  })
  .pipe(Component.provide([ComparePin.layer, SendCode.layer]));
