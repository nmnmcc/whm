/** How customers, contacts and staff sign in: on a page for it, or as a part of another one. */
import { Button } from "@nmnmcc/material/Button";
import { Redacted, Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Failure } from "#components/Failure";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Page } from "#components/Page";
import { busy, failed, idle, Outcome, pending, Submission } from "#components/Submission";
import { Words } from "#components/Words";
import { Realm } from "#domain/Access";
import { SignIn as Credentials, SignInAnswer } from "#domain/Credentials";

import { Answer, Enter, EnterWithPasskey, ShowPasskey } from "./Passkeys.ts";

const { code, email, password } = Credentials.fields;

const SignInForm = Form.about("SignInForm", Realm, {
  input: Schema.Struct({ email, password }),
  command: Enter,
  args: (known, realm) => ({ realm, credentials: { ...known, code: null } }),
  isFleeting: true,
});

/** Who has shown that they know the password, and has to show more. */
const Known = Schema.Struct({
  credentials: Schema.toType(Credentials),
  asked: SignInAnswer.cases.SecondStep,
});

const CodeForm = Form.about("CodeForm", Schema.Struct({ realm: Realm, credentials: Schema.toType(Credentials) }), {
  input: Schema.Struct({ code: code.members[0] }),
  command: Enter,
  args: (typed, { credentials, realm }) => ({ realm, credentials: { ...credentials, ...typed } }),
  isFleeting: true,
});

const Message = UiSchema.TaggedEnum({
  Answered: Answer.fields,
  PasskeyWanted: {},
  PasskeyAlone: {},
  Entered: {},
  Failed: { failure: Failure },
});

const Events = UiSchema.TaggedEnum({
  /** They are known from now on, which only a page learns that is loaded anew. */
  Entered: {},
});

const none = Redacted.make("");

export const SignIn = Html.component({
  name: "SignIn",
  props: Schema.Struct({
    realm: Realm,
    /** Where the way back leads if it stands in front of a page, which has a title of its own. */
    back: Schema.NullOr(Schema.String),
    /** Where they can have a link sent to choose another password, if they can. */
    forgotten: Schema.NullOr(Schema.String),
    /** Where strangers make an account, if they can. */
    register: Schema.NullOr(Schema.String),
  }),
  model: Schema.Struct({
    known: Schema.NullOr(Known),
    /** How far it is with the passkey. */
    passkey: Submission,
  }),
  message: Message,
  events: Events,
  reads: { words: Words },
})
  .make({
    init: () => ({ known: null, passkey: idle }),
    update: ($, message) => {
      const { realm } = $.props;
      const { known } = $.model;
      const asking = (credentials: Credentials, asked: (typeof Known.Type)["asked"]) =>
        asked.passkey === null
          ? { known: { credentials, asked }, passkey: idle }
          : $.set({ known: { credentials, asked }, passkey: pending }).run(
              ShowPasskey.make({ realm, credentials, request: asked.passkey }).pipe(
                Command.match({
                  onSuccess: Message.Answered,
                  onFailure: (failure) => Message.Failed({ failure }),
                }),
              ),
            );
      const entered = () => $.emit(Events.Entered());
      return Message.match(message, {
        Answered: ({ answer, credentials }) => (answer._tag === "Entered" ? entered() : asking(credentials, answer)),
        PasskeyWanted: () =>
          known === null || $.model.passkey._tag === "Pending" ? $.model : asking(known.credentials, known.asked),
        PasskeyAlone: () =>
          $.model.passkey._tag === "Pending"
            ? $.model
            : $.set({ known: null, passkey: pending }).run(
                EnterWithPasskey.make({ realm }).pipe(
                  Command.match({
                    onSuccess: () => Message.Entered(),
                    onFailure: (failure) => Message.Failed({ failure }),
                  }),
                ),
              ),
        Entered: entered,
        Failed: ({ failure }) => ({ ...$.model, passkey: failed(failure) }),
      });
    },
    view: (h, { known, passkey }) => {
      const { words } = h.reads;
      const { back, forgotten, realm, register } = h.props;
      const texts = words.messages.entrance.signIn;

      const end = <M, Whole extends object>({ finish, submit }: Fields.Fields<M, Whole>) => {
        const label = words.messages.common.signIn;
        return back === null ? submit(label) : finish(label, back);
      };

      const passkeyButton = (label: string, message: typeof Message.Type) =>
        h.div.class("action").children(
          Button(h, {
            label,
            icon: "passkey",
            color: "tonal",
            disabled: passkey._tag === "Pending",
            softDisabled: true,
            onPress: message,
          }).attr("aria-busy", busy(passkey)),
          Outcome(h, words, passkey),
        );

      const secondStep = ({ asked: { hasAuthenticator, passkey: request }, credentials }: typeof Known.Type) =>
        h.div
          .key("second")
          .class("stack")
          .children(
            request !== null && passkeyButton(texts.orPasskey, Message.PasskeyWanted()),
            CodeForm(h, {
              props: { subject: { realm, credentials }, initial: { code: none } },
              onEmit: { Sent: ({ result }) => Message.Answered(result) },
              view: (form) => {
                const fields = Fields.of(h, words, form);
                return fields.form(
                  fields.code(fields.cell("code"), {
                    label: texts.code,
                    hint: hasAuthenticator ? texts.codeHint : texts.recoveryHint,
                  }),
                  end(fields),
                );
              },
            }),
          );

      const firstStep = () =>
        h.div
          .key("first")
          .class("stack")
          .children(
            SignInForm(h, {
              props: { subject: realm, initial: { email: "", password: none } },
              onEmit: { Sent: ({ result }) => Message.Answered(result) },
              view: (form) => {
                const fields = Fields.of(h, words, form);
                return fields.form(
                  fields.text(fields.cell("email"), { label: texts.email, type: "email", autocomplete: "username" }),
                  fields.password(fields.cell("password"), { label: texts.password, autocomplete: "current-password" }),
                  end(fields),
                );
              },
            }),
            passkeyButton(texts.withPasskey, Message.PasskeyAlone()),
            forgotten !== null && h.p(h.a.attr("href", forgotten).children(texts.forgotten)),
            register !== null && h.p(h.a.attr("href", register).children(texts.register)),
          );

      if (back !== null) {
        return h.div
          .class("stack")
          .children(...(known === null ? [firstStep()] : [h.h2(texts.secondTitle), secondStep(known)]));
      }
      return Page(h, {
        props: { title: known === null ? texts.title : texts.secondTitle },
        view: (page) =>
          h.section
            .class("entrance stack")
            .children(page.title(h.h1), known === null ? firstStep() : secondStep(known)),
      });
    },
  })
  .pipe(Component.provide([Enter.layer, ShowPasskey.layer, EnterWithPasskey.layer]));
