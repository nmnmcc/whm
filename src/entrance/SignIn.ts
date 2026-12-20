/** The form with which customers, contacts and staff sign in. */
import { Array, Redacted, Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Leave } from "#components/Leave";
import { Page } from "#components/Page";
import { shared } from "#components/SharedClient";
import type { Submission } from "#components/Submission";
import { Words } from "#components/Words";
import { Realm } from "#domain/Access";
import { SignIn as Credentials } from "#domain/Credentials";
import { Refused } from "#domain/Errors";

class Enter extends UiHttpApi.CommandService<Enter>()("entrance/Enter", {
  ...shared,
  group: "entrance",
  endpoint: "signIn",
}) {}

const SignInForm = Form.about("SignInForm", Realm, {
  input: Credentials,
  command: Enter,
  args: (payload, realm) => ({ params: { realm }, payload }),
});

const isRefused = Schema.is(Refused);

/** Whether the server wants the code of an authenticator. */
const asksCode = (submission: Submission): boolean =>
  submission._tag === "Failed" &&
  isRefused(submission.failure) &&
  Array.contains(["totp_required", "totp_wrong"], submission.failure.rule);

const Message = UiSchema.TaggedEnum({ Entered: {} });

export const SignIn = Html.component({
  name: "SignIn",
  props: Schema.Struct({
    realm: Realm,
    /** Where they wanted to go. */
    next: Schema.String,
    forgotten: Schema.String,
    /** Where strangers make an account, if they can. */
    register: Schema.NullOr(Schema.String),
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words },
})
  .make({
    init: () => null,
    update: { Entered: ($) => $.run(Leave.make({ to: $.props.next }).pipe(Command.asNoop)) },
    view: (h) => {
      const { words } = h.reads;
      const { forgotten, realm, register } = h.props;
      const texts = words.messages.entrance.signIn;
      return Page(h, {
        props: { title: texts.title },
        view: (page) =>
          h.section.class("entrance").children(
            page.title(h.h1),
            SignInForm(h, {
              props: { success: null, subject: realm, initial: { email: "", password: Redacted.make(""), code: null } },
              onEmit: { Sent: () => Message.Entered() },
              view: (form) => {
                const fields = Fields.of(h, words, form);
                const code = fields.cell("code");
                return fields.form(
                  fields.text(fields.cell("email"), { label: texts.email, type: "email", autocomplete: "username" }),
                  fields.password(fields.cell("password"), { label: texts.password, autocomplete: "current-password" }),
                  (code.value !== null || asksCode(form.submission)) &&
                    fields.code(code, { label: texts.code, hint: texts.codeHint }),
                  fields.submit(words.messages.common.signIn),
                );
              },
            }),
            h.p(h.a.attr("href", forgotten).children(texts.forgotten)),
            register !== null && h.p(h.a.attr("href", register).children(texts.register)),
          ),
      });
    },
  })
  .pipe(Component.provide(Enter.layer));
