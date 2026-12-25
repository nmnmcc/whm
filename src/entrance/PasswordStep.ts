/** The beginning of a sign-in: the password, or a passkey or a code from a mail in place of it. */
import { Option, Redacted, Schema, Stream } from "effect";
import { Command, Component, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Button } from "#components/Button";
import { Failure, isRefusal } from "#components/Failure";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { failed, idle, Outcome, pending, Submission } from "#components/Submission";
import { Words } from "#components/Words";
import { Realm } from "#domain/Access";
import { SignIn, SignInAnswer } from "#domain/Credentials";
import { passwordPolicy } from "#domain/Errors";
import { Email } from "#domain/Text";

import { EnterPassword, SendCode } from "./Begun.ts";
import { Or } from "./Or.ts";
import { enterWithOffered, EnterWithPasskey } from "./Passkeys.ts";

const PasswordForm = Form.about("PasswordForm", Realm, {
  input: SignIn,
  command: EnterPassword,
  args: (payload, realm) => ({ params: { realm }, payload }),
  isFleeting: true,
  blames: (failure, whole) =>
    isRefusal(failure, "credentials_wrong") || (failure._tag === "TooMany" && failure.policy === passwordPolicy)
      ? Form.at(whole, "password")
      : null,
});

const Message = UiSchema.TaggedEnum({
  Answered: { answer: Schema.toType(SignInAnswer) },
  PasskeyWanted: {},
  CodeWanted: { typed: Schema.String },
  CodeSent: {},
  Entered: {},
  Failed: { failure: Failure },
});

const Events = UiSchema.TaggedEnum({
  /** They are known from now on, which only a page learns that is loaded anew. */
  Entered: {},
  /** They go on with a code from a mail. It was sent already if they had typed where to. */
  CodeWanted: {},
});

const readEmail = Schema.decodeOption(Email);

export const PasswordStep = Html.component({
  name: "PasswordStep",
  props: Schema.Struct({
    realm: Realm,
    /** Where the way back leads if it stands in front of a page. */
    back: Schema.NullOr(Schema.String),
    /** Their address, if they have written it somewhere already. */
    email: Schema.optionalKey(Schema.String),
  }),
  /** How far it is with what is there in place of the password. */
  model: Schema.Struct({ otherwise: Submission }),
  message: Message,
  events: Events,
  reads: { words: Words },
})
  .make({
    init: () => ({ otherwise: idle }),
    subscriptions: ({ model: { otherwise }, props }) => [
      otherwise._tag === "Idle" &&
        Subscription.make("offered", props.realm, (realm) =>
          Stream.fromEffect(enterWithOffered(realm)).pipe(
            Stream.map(() => Message.Entered()),
            Stream.catch((failure) => Stream.succeed(Message.Failed({ failure }))),
          ),
        ),
    ],
    update: ($, message) =>
      Message.match(message, {
        // Whatever comes after the password is known to the server, and the page around this one shows it.
        Answered: ({ answer }) => (answer._tag === "Entered" ? $.emit(Events.Entered()) : $.model),
        PasskeyWanted: () =>
          $.set({ otherwise: pending }).run(
            EnterWithPasskey.make({ realm: $.props.realm }).pipe(
              Command.match({
                onSuccess: () => Message.Entered(),
                onFailure: (failure) => Message.Failed({ failure }),
              }),
            ),
          ),
        CodeWanted: ({ typed }) =>
          Option.match(readEmail(typed), {
            onNone: () => $.emit(Events.CodeWanted()),
            onSome: (email) =>
              $.set({ otherwise: pending }).run(
                SendCode.make({ email, purpose: "sign_in", language: $.reads.words.language }).pipe(
                  Command.match({
                    onSuccess: () => Message.CodeSent(),
                    onFailure: (failure) => Message.Failed({ failure }),
                  }),
                  // The next step is known by then, so that nobody is asked for the address once more in between.
                  Command.afterRefetch("5 seconds"),
                ),
              ),
          }),
        CodeSent: () => $.emit(Events.CodeWanted()),
        Entered: () => $.emit(Events.Entered()),
        Failed: ({ failure }) => ({ otherwise: failed(failure) }),
      }),
    view: (h, { otherwise }) => {
      const { words } = h.reads;
      const { back, email = "", realm } = h.props;
      const { signIn } = words.messages.entrance;
      const isBusy = otherwise._tag === "Pending";
      return PasswordForm(h, {
        props: { success: null, subject: realm, initial: { email, password: Redacted.make("") } },
        onEmit: { Sent: ({ result }) => Message.Answered({ answer: result }) },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          const label = words.messages.common.signIn;
          return h.div.class("stack").children(
            fields.form(
              fields.text(fields.cell("email"), {
                label: signIn.email,
                type: "email",
                // The browser offers passkeys there as well.
                autocomplete: "username webauthn",
              }),
              fields.password(fields.cell("password"), { label: signIn.password, autocomplete: "current-password" }),
              back === null ? fields.submit(label) : fields.finish(label, back),
            ),
            Or(h, words),
            Outcome(h, words, otherwise),
            h.div.class("even").children(
              Button(h, { label: signIn.passkey, icon: "key", isBusy, onPress: Message.PasskeyWanted() }),
              realm === "customer" &&
                Button(h, {
                  label: signIn.mailCode,
                  icon: "mail",
                  isBusy,
                  onPress: Message.CodeWanted({ typed: form.whole.value.email }),
                }),
            ),
          );
        },
      });
    },
  })
  .pipe(Component.provide([EnterPassword.layer, EnterWithPasskey.layer, SendCode.layer]));
