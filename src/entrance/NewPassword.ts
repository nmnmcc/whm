/** Chooses a password, with the link from a mail or right after a code, and signs in with it. */
import { Redacted, Schema } from "effect";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Countdown } from "#components/Countdown";
import { isRefusal } from "#components/Failure";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { LinkToken, PasswordChoice, PasswordReset, SignInAnswer } from "#domain/Credentials";

import { ChoosePassword } from "./Begun.ts";
import { Step } from "./Step.ts";

const PasswordForm = Form.make("NewPasswordForm", {
  input: PasswordReset,
  command: ChoosePassword,
  args: (payload) => ({ payload }),
  blames: (failure, whole) =>
    isRefusal(failure, "password_short", "password_leaked", "password_used") ? Form.at(whole, "password") : null,
});

const Events = UiSchema.TaggedEnum({ Chosen: { answer: Schema.toType(SignInAnswer) } });

export const NewPassword = Html.component({
  name: "NewPassword",
  props: Schema.Struct({
    choice: Schema.toType(PasswordChoice),
    /** That of the link from a mail. Without one, the browser has just shown a code. */
    token: Schema.toType(Schema.NullOr(LinkToken)),
    /** Where the way back leads if it stands in front of a page. */
    back: Schema.NullOr(Schema.String),
  }),
  model: Schema.Null,
  message: Events,
  events: Events,
  reads: { words: Words },
})
  .make({
    init: () => null,
    update: { Chosen: ($, chosen) => $.emit(chosen) },
    view: (h) => {
      const { words } = h.reads;
      const { format, messages } = words;
      const { choose, code } = messages.entrance;
      const {
        back,
        choice: { devices, email, expiresAt },
        token,
      } = h.props;
      return Step(h, {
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
                subject: null,
                initial: { token, password: Redacted.make(""), endsOthers: true },
              },
              onEmit: { Sent: ({ result }) => Events.Chosen({ answer: result }) },
              view: (form) => {
                const fields = Fields.of(h, words, form, "rows");
                return fields.form(
                  fields.newPassword(fields.cell("password"), choose.password),
                  devices > 0 &&
                    fields.checkbox(fields.cell("endsOthers"), { label: choose.others(format.number(devices)) }),
                  back === null ? fields.submit(choose.save) : fields.finish(choose.save, back),
                );
              },
            }),
          ),
        },
      });
    },
  })
  .pipe(Component.provide(ChoosePassword.layer));
