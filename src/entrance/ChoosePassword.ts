/** Where the link from a mail leads with which someone chooses a password. */
import { Redacted, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Page } from "#components/Page";
import { shared } from "#components/SharedClient";
import { Words } from "#components/Words";
import { Realm } from "#domain/Access";
import { PasswordReset } from "#domain/Credentials";
import { minimumLength } from "#domain/Password";

class ResetPassword extends UiHttpApi.CommandService<ResetPassword>()("entrance/ResetPassword", {
  ...shared,
  group: "entrance",
  endpoint: "resetPassword",
}) {}

const PasswordForm = Form.make("PasswordForm", {
  input: PasswordReset,
  command: ResetPassword,
  args: (payload) => ({ payload }),
});

const Message = UiSchema.TaggedEnum({ Chose: { realm: Realm } });

export const ChoosePassword = Html.component({
  name: "ChoosePassword",
  props: Schema.Struct({
    token: Schema.String,
    /** Where each side signs in. The link alone does not tell whose it is. */
    signIn: Schema.Record(Realm, Schema.String),
  }),
  model: Schema.Struct({ realm: Schema.NullOr(Realm) }),
  message: Message,
  reads: { words: Words },
})
  .make({
    init: () => ({ realm: null }),
    update: { Chose: (_, { realm }) => ({ realm }) },
    view: (h, { realm }) => {
      const { words } = h.reads;
      const { choose: texts } = words.messages.entrance;
      const { signIn, token } = h.props;
      return Page(h, {
        props: { title: texts.title, isPrivate: true },
        view: (page) =>
          h.section.class("entrance stack").children(
            page.title(h.h1),
            realm === null
              ? PasswordForm(h, {
                  props: {
                    success: null,
                    subject: null,
                    initial: { token: Redacted.make(token), password: Redacted.make("") },
                  },
                  onEmit: { Sent: ({ result }) => Message.Chose(result) },
                  view: (form) => {
                    const fields = Fields.of(h, words, form);
                    return fields.form(
                      fields.password(fields.cell("password"), {
                        label: texts.password,
                        hint: texts.hint(words.format.number(minimumLength)),
                        autocomplete: "new-password",
                      }),
                      fields.submit(texts.save),
                    );
                  },
                })
              : h.div.class("stack").children(
                  h.p.class("notice notice-good").attr("role", "status").children(texts.done),
                  h.p(
                    h.a
                      .class("button button-primary")
                      .attr("href", signIn[realm])
                      // Customers and staff have pages of their own.
                      .attr("rel", "external")
                      .children(words.messages.common.signIn),
                  ),
                ),
          ),
      });
    },
  })
  .pipe(Component.provide(ResetPassword.layer));
