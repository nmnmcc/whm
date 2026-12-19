/** The form with which customers, contacts and staff sign in. */
import { Redacted, Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Failure } from "#components/Failure";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Leave } from "#components/Leave";
import { Page } from "#components/Page";
import { shared } from "#components/SharedClient";
import { failed, idle, Outcome, pending, Submission, Submit } from "#components/Submission";
import { Words } from "#components/Words";
import { Realm } from "#domain/Access";
import { SignIn as Credentials } from "#domain/Credentials";

class Enter extends UiHttpApi.CommandService<Enter>()("entrance/Enter", {
  ...shared,
  group: "entrance",
  endpoint: "signIn",
}) {}

const CredentialsForm = Form.make("Credentials", Credentials);

const Message = UiSchema.TaggedEnum({
  Submitted: { credentials: Credentials },
  Entered: {},
  Failed: { failure: Failure },
});

export const SignInNoDeps = Html.component({
  name: "SignIn",
  props: Schema.Struct({
    realm: Realm,
    /** Where they wanted to go. */
    next: Schema.String,
    forgotten: Schema.String,
  }),
  model: Schema.Struct({ submission: Submission, asksCode: Schema.Boolean }),
  message: Message,
  reads: { words: Words },
}).make({
  init: () => ({ submission: idle, asksCode: false }),
  update: {
    Submitted: ($, { credentials }) =>
      $.evolve({ submission: pending }).run(
        Enter.make({ params: { realm: $.props.realm }, payload: credentials }).pipe(
          Command.match({
            onSuccess: () => Message.Entered(),
            onFailure: (failure) => Message.Failed({ failure }),
          }),
        ),
      ),
    Entered: ($) => $.run(Leave.make({ to: $.props.next }).pipe(Command.asNoop)),
    Failed: ($, { failure }) =>
      failure._tag === "Refused" && failure.rule === "totp_required" && !$.model.asksCode
        ? { submission: idle, asksCode: true }
        : $.evolve({ submission: failed(failure) }),
  },
  view: (h, { asksCode, submission }) => {
    const { words } = h.reads;
    const texts = words.messages.entrance.signIn;
    return Page(h, {
      props: { title: texts.title },
      view: (page) =>
        h.section.class("entrance").children(
          page.title(h.h1),
          CredentialsForm(h, {
            props: {
              initial: { email: "", password: Redacted.make(""), code: null },
              pending: submission._tag === "Pending",
            },
            onEmit: { Submitted: ({ input }) => Message.Submitted({ credentials: input }) },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return form
                .root(h.form)
                .children(
                  fields.text(fields.cell("email"), { label: texts.email, type: "email", autocomplete: "username" }),
                  fields.password(fields.cell("password"), { label: texts.password, autocomplete: "current-password" }),
                  asksCode && fields.code(fields.cell("code"), { label: texts.code, hint: texts.codeHint }),
                  Outcome(h, words, submission),
                  Submit(h, words.messages.common.signIn, submission),
                );
            },
          }),
          h.p(h.a.attr("href", h.props.forgotten).children(texts.forgotten)),
        ),
    });
  },
});

export const SignIn = SignInNoDeps.pipe(Component.provide(Enter.layer));
