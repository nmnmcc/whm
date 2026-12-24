/** The second step of a sign-in: a code of the authenticator, a passkey, or a recovery code. */
import { Redacted, Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Button } from "#components/Button";
import { Failure, isRefusal } from "#components/Failure";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { failed, idle, Outcome, pending, Submission } from "#components/Submission";
import { Words } from "#components/Words";
import { Realm } from "#domain/Access";
import { BegunSignIn } from "#domain/Credentials";
import { RecoveryCode, TotpCode } from "#domain/Password";

import { ShowSecondStep } from "./Begun.ts";
import { Or } from "./Or.ts";
import { ProveWithPasskey } from "./Passkeys.ts";
import { Step } from "./Step.ts";
import { Whose } from "./Whose.ts";

const AuthenticatorForm = Form.about("AuthenticatorForm", Realm, {
  input: Schema.Struct({ code: TotpCode }),
  command: ShowSecondStep,
  args: (payload, realm) => ({ params: { realm }, payload }),
  isFleeting: true,
  blames: (failure, whole) => (isRefusal(failure, "totp_wrong") ? Form.at(whole, "code") : null),
});

const RecoveryForm = Form.about("RecoveryForm", Realm, {
  input: Schema.Struct({ code: RecoveryCode }),
  command: ShowSecondStep,
  args: (payload, realm) => ({ params: { realm }, payload }),
  isFleeting: true,
  blames: (failure, whole) => (isRefusal(failure, "totp_wrong") ? Form.at(whole, "code") : null),
});

const Message = UiSchema.TaggedEnum({
  PasskeyWanted: {},
  Turned: {},
  Entered: {},
  Failed: { failure: Failure },
});

const Events = UiSchema.TaggedEnum({ Entered: {} });

const none = Redacted.make("");

export const SecondStep = Html.component({
  name: "SecondStep",
  props: Schema.Struct({
    realm: Realm,
    asked: Schema.toType(BegunSignIn.cases.SecondStep),
    /** Where the way back leads if it stands in front of a page. */
    back: Schema.NullOr(Schema.String),
  }),
  model: Schema.Struct({
    /** Whether they type a recovery code, as they have nothing else at hand. */
    isRecovering: Schema.Boolean,
    /** How far it is with the passkey. */
    passkey: Submission,
  }),
  message: Message,
  events: Events,
  reads: { words: Words },
})
  .make({
    init: ({ props: { asked } }) => ({
      isRecovering: !(asked.hasAuthenticator || asked.hasPasskeys),
      passkey: idle,
    }),
    update: ($, message) =>
      Message.match(message, {
        PasskeyWanted: () =>
          $.set({ ...$.model, passkey: pending }).run(
            ProveWithPasskey.make({ realm: $.props.realm }).pipe(
              Command.match({
                onSuccess: () => Message.Entered(),
                onFailure: (failure) => Message.Failed({ failure }),
              }),
            ),
          ),
        Turned: () => ({ isRecovering: !$.model.isRecovering, passkey: idle }),
        Entered: () => $.emit(Events.Entered()),
        Failed: ({ failure }) => ({ ...$.model, passkey: failed(failure) }),
      }),
    view: (h, { isRecovering, passkey }) => {
      const { words } = h.reads;
      const { asked, back, realm } = h.props;
      const { hasAuthenticator, hasPasskeys } = asked;
      const { second, signIn } = words.messages.entrance;
      const label = words.messages.common.signIn;

      const end = <M, Whole extends object>({ finish, submit }: Fields.Fields<M, Whole>) =>
        back === null ? submit(label) : finish(label, back);

      const form = isRecovering
        ? RecoveryForm(h, {
            key: "recovery",
            props: { success: null, subject: realm, initial: { code: none } },
            onEmit: { Sent: () => Message.Entered() },
            view: (parts) => {
              const fields = Fields.of(h, words, parts);
              return fields.form(
                fields.password(fields.cell("code"), { label: second.recoveryCode, autocomplete: "off" }),
                end(fields),
              );
            },
          })
        : hasAuthenticator &&
          AuthenticatorForm(h, {
            key: "authenticator",
            props: { success: null, subject: realm, initial: { code: none } },
            onEmit: { Sent: () => Message.Entered() },
            view: (parts) => {
              const fields = Fields.of(h, words, parts);
              return fields.form(fields.digits(fields.cell("code"), { label: second.authenticator }), end(fields));
            },
          });

      return Step(h, {
        key: isRecovering ? "recovery" : "device",
        slots: {
          step: h.div.class("stack").children(
            Whose(h, { props: { realm, email: asked.email } }),
            form,
            form !== false && (hasAuthenticator || hasPasskeys) && Or(h, words),
            Outcome(h, words, passkey),
            hasPasskeys &&
              Button(h, {
                label: signIn.passkey,
                icon: "key",
                look: form === false ? "main" : "side",
                isBusy: passkey._tag === "Pending",
                onPress: Message.PasskeyWanted(),
              }),
            !isRecovering
              ? Button(h, { label: second.recoveryCode, icon: "note", onPress: Message.Turned() })
              : hasAuthenticator &&
                  Button(h, { label: second.authenticator, icon: "phone", onPress: Message.Turned() }),
          ),
        },
      });
    },
  })
  .pipe(Component.provide([ShowSecondStep.layer, ProveWithPasskey.layer]));
