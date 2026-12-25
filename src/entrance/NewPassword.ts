/** Chooses a password, with the link from a mail or right after a code, or a passkey instead, and signs in with it. */
import { Array, Redacted, Schema } from "effect";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Button } from "#components/Button";
import { Countdown } from "#components/Countdown";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { LinkToken, PasswordChoice, PasswordChosen, SignInAnswer } from "#domain/Credentials";
import { RecoveryCodes } from "#domain/Password";

import { ChoosePassword } from "./Begun.ts";
import { blamed, KeyInput } from "./FirstKey.ts";
import { FreshCodes } from "./FreshCodes.ts";
import { Step } from "./Step.ts";

const PasswordForm = Form.about("NewPasswordForm", Schema.NullOr(LinkToken), {
  input: Schema.Struct({ password: KeyInput, endsOthers: Schema.Boolean }),
  command: ChoosePassword,
  args: (input, token) => ({ ...input, token }),
  blames: (failure, whole) => blamed(failure, Form.at(whole, "password")),
});

const Message = UiSchema.TaggedEnum({ Sent: { chosen: Schema.toType(PasswordChosen) }, Kept: {} });
const Events = UiSchema.TaggedEnum({ Chosen: { answer: Schema.toType(SignInAnswer) } });

export const NewPassword = Html.component({
  name: "NewPassword",
  props: Schema.Struct({
    choice: Schema.toType(PasswordChoice),
    /** That of the link from a mail. Without one, the browser has just shown a code. */
    token: Schema.toType(Schema.NullOr(LinkToken)),
    /** Where the way back leads if it stands in front of a page. */
    back: Schema.NullOr(Schema.String),
    /** Where they sign in, as recovery codes that are kept have to say that. */
    company: Schema.String,
  }),
  /** The recovery codes for the passkey that they have chosen, until they are kept. */
  model: Schema.Struct({ codes: RecoveryCodes }),
  message: Message,
  events: Events,
  reads: { words: Words },
})
  .make({
    init: () => ({ codes: [] }),
    update: {
      Sent: ($, { chosen: { answer, codes } }) =>
        Array.isReadonlyArrayEmpty(codes) ? $.emit(Events.Chosen({ answer })) : { codes },
      Kept: ($) => $.emit(Events.Chosen({ answer: { _tag: "Entered" } })),
    },
    view: (h, { codes }) => {
      const { words } = h.reads;
      const { format, messages } = words;
      const { choose, code, security, signIn } = messages.entrance;
      const {
        back,
        choice: { devices, email, expiresAt, hasSecondStep },
        company,
        token,
      } = h.props;
      if (Array.isReadonlyArrayNonEmpty(codes)) {
        return Step(h, {
          key: "codes",
          slots: {
            step: h.div.class("stack").children(
              h.h2(security.codes.title),
              FreshCodes(h, {
                props: { codes, company, email, instead: null, isBusy: false },
                onEmit: { Kept: () => Message.Kept() },
              }),
            ),
          },
        });
      }
      return Step(h, {
        key: "key",
        slots: {
          step: h.div.class("stack").children(
            h.div.class("whose").children(
              h.span(email),
              Countdown(h, {
                props: { until: expiresAt },
                view: ({ seconds }) =>
                  h.span
                    .class("faint")
                    .children(
                      seconds !== null &&
                        (seconds === 0 ? code.isOver : code.left(format.minutes(Math.ceil(seconds / 60)))),
                    ),
              }),
            ),
            PasswordForm(h, {
              props: {
                success: null,
                subject: token,
                initial: { password: Redacted.make(""), endsOthers: true },
              },
              onEmit: { Sent: ({ result }) => Message.Sent({ chosen: result }) },
              view: (form) => {
                const fields = Fields.of(h, words, form, "rows");
                const password = fields.cell("password");
                return fields.form(
                  password.value !== null &&
                    fields.newPassword({ ...password, value: password.value }, choose.password),
                  devices > 0 &&
                    fields.checkbox(fields.cell("endsOthers"), { label: choose.others(format.number(devices)) }),
                  back === null ? fields.submit(choose.save) : fields.finish(choose.save, back),
                  !hasSecondStep && form.sends(Button(h, { label: signIn.passkey, icon: "key" }), password.set(null)),
                );
              },
            }),
          ),
        },
      });
    },
  })
  .pipe(Component.provide(ChoosePassword.layer));
