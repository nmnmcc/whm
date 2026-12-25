/** The dialog in which whoever is signed in shows again that it is them. It stands in front of every page. */
import { Effect, Redacted, Schema, Stream } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { Command, Component, Subscription, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Button } from "#components/Button";
import { Confirmer } from "#components/Confirming";
import { Dialog } from "#components/Dialog";
import { Failure, isRefusal } from "#components/Failure";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { AskAgain } from "#components/Leave";
import { Purpose } from "#components/Purpose";
import { shared, SharedClient } from "#components/SharedClient";
import { Facts } from "#components/Show";
import { SignOut } from "#components/SignOut";
import { failed, idle, Outcome, pending, Submission } from "#components/Submission";
import { Words } from "#components/Words";
import { Realm } from "#domain/Access";
import { ConfirmationAnswer } from "#domain/Credentials";
import { passwordPolicy } from "#domain/Errors";
import { PasskeyRequest } from "#domain/Passkeys";
import { Password, RecoveryCode, TotpCode } from "#domain/Password";

import { Or } from "./Or.ts";
import { showPasskey } from "./Passkeys.ts";

/** Nothing on the page changes by it. Without anything to show, the server says what it takes. */
class Show extends UiHttpApi.CommandService<Show>()("entrance/Show", {
  ...shared,
  group: "entrance",
  endpoint: "confirm",
}) {}

class ShowPasskey extends Command.Service<ShowPasskey>()("entrance/ShowPasskeyAgain", {
  args: { realm: Realm, request: PasskeyRequest },
  success: Schema.toType(ConfirmationAnswer),
  error: Failure,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const { entrance } = yield* SharedClient;
      return ({ realm, request }) =>
        Effect.gen(function* () {
          const passkey = yield* showPasskey(request);
          return yield* entrance.confirm({ params: { realm }, payload: { passkey } });
        }).pipe(HttpApiClientError.wrap);
    }),
  );
}

class Settle extends Command.Service<Settle>()("entrance/Settle", { args: { isConfirmed: Schema.Boolean } }) {
  static readonly layer = this.toLayer(
    Effect.map(
      Confirmer,
      ({ settle }) =>
        ({ isConfirmed }) =>
          settle(isConfirmed),
    ),
  );
}

const PasswordForm = Form.about("ConfirmingPassword", Realm, {
  input: Schema.Struct({ password: Password }),
  command: Show,
  args: (payload, realm) => ({ params: { realm }, payload }),
  isFleeting: true,
  blames: (failure, whole) =>
    isRefusal(failure, "password_wrong") || (failure._tag === "TooMany" && failure.policy === passwordPolicy)
      ? Form.at(whole, "password")
      : null,
});
const AuthenticatorForm = Form.about("ConfirmingCode", Realm, {
  input: Schema.Struct({ code: TotpCode }),
  command: Show,
  args: (payload, realm) => ({ params: { realm }, payload }),
  isFleeting: true,
  blames: (failure, whole) => (isRefusal(failure, "totp_wrong") ? Form.at(whole, "code") : null),
});
const RecoveryForm = Form.about("ConfirmingRecovery", Realm, {
  input: Schema.Struct({ code: RecoveryCode }),
  command: Show,
  args: (payload, realm) => ({ params: { realm }, payload }),
  isFleeting: true,
  blames: (failure, whole) => (isRefusal(failure, "totp_wrong") ? Form.at(whole, "code") : null),
});

const Question = ConfirmationAnswer;
const Message = UiSchema.TaggedEnum({
  Asked: {},
  Answered: { answer: Schema.toType(Question) },
  PasskeyWanted: { request: PasskeyRequest },
  Turned: {},
  Failed: { failure: Failure },
  Closed: {},
  SignedOut: {},
});

const none = Redacted.make("");

export const Confirm = Html.component({
  name: "Confirm",
  props: Schema.Struct({ realm: Realm }),
  model: Schema.Struct({
    /** What can be shown. It stays while the dialog closes. */
    question: Schema.NullOr(Schema.toType(Question)),
    isOpen: Schema.Boolean,
    /** What they confirm. What they show here is not that. */
    purpose: Purpose.model,
    /** Whether they type a recovery code, as they have nothing else at hand. */
    isRecovering: Schema.Boolean,
    /** How far it is with the passkey. */
    passkey: Submission,
  }),
  message: Message,
  reads: { words: Words, purpose: Purpose },
})
  .make({
    init: () => ({
      question: null,
      isOpen: false,
      purpose: { operation: null, object: null },
      isRecovering: false,
      passkey: idle,
    }),
    update: ($, message) => {
      const settling = (isConfirmed: boolean) =>
        $.set({ ...$.model, isOpen: false }).run(Settle.make({ isConfirmed }).pipe(Command.asNoop));
      const { realm } = $.props;
      return Message.match(message, {
        Asked: () =>
          $.set({ ...$.model, purpose: $.reads.purpose }).run(
            Show.make({ params: { realm }, payload: {} }).pipe(
              Command.match({
                onSuccess: (answer) => Message.Answered({ answer }),
                // Whoever waits is told of what they wanted to do, and not of this.
                onFailure: () => Message.Closed(),
              }),
            ),
          ),
        Answered: ({ answer }) =>
          answer._tag === "Confirmed"
            ? settling(true)
            : {
                ...$.model,
                question: answer,
                isOpen: true,
                isRecovering: answer._tag === "SecondStep" && !(answer.hasAuthenticator || answer.passkey !== null),
                passkey: idle,
              },
        PasskeyWanted: ({ request }) =>
          $.model.passkey._tag === "Pending"
            ? $.model
            : $.set({ ...$.model, passkey: pending }).run(
                ShowPasskey.make({ realm, request }).pipe(
                  Command.match({
                    onSuccess: (answer) => Message.Answered({ answer }),
                    onFailure: (failure) => Message.Failed({ failure }),
                  }),
                ),
              ),
        Turned: () => ({ ...$.model, isRecovering: !$.model.isRecovering }),
        Failed: ({ failure }) => ({ ...$.model, passkey: failed(failure) }),
        Closed: () => settling(false),
        // The server then has them sign in, and leads them back to this page.
        SignedOut: () => $.run(AskAgain.make().pipe(Command.asNoop)),
      });
    },
    subscriptions: () => [
      Subscription.make(
        "asked",
        Stream.unwrap(
          Effect.map(Confirmer, ({ isAsked }) =>
            isAsked.pipe(
              Stream.filter((asked) => asked),
              Stream.map(() => Message.Asked()),
            ),
          ),
        ),
      ),
    ],
    view: (h, { isOpen, isRecovering, passkey, purpose, question }) => {
      const { words } = h.reads;
      const { realm } = h.props;
      const { confirm: own, second, signIn } = words.messages.entrance;

      const back = Button(h, { label: words.messages.common.cancel, onPress: Message.Closed() });
      const turn = (label: string) => h.div(Button(h, { label, look: "text", onPress: Message.Turned() }));

      const shown = ConfirmationAnswer.match({
        Confirmed: () => null,
        Nothing: () =>
          h.div
            .class("finish")
            .children(
              SignOut(h, { props: { subject: realm, label: own.again }, onEmit: { Done: () => Message.SignedOut() } }),
              back,
            ),
        Password: () =>
          PasswordForm(h, {
            props: { subject: realm, success: null, initial: { password: none } },
            onEmit: { Sent: ({ result }) => Message.Answered({ answer: result }) },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                fields.password(fields.cell("password"), {
                  label: signIn.password,
                  autocomplete: "current-password",
                }),
                fields.end(own.confirm, back),
              );
            },
          }),
        SecondStep: ({ hasAuthenticator, passkey: request }) =>
          h.div.class("stack").children(
            request !== null &&
              h.div.class("action").children(
                Button(h, {
                  label: signIn.passkey,
                  icon: "key",
                  isBusy: passkey._tag === "Pending",
                  onPress: Message.PasskeyWanted({ request }),
                }),
                Outcome(h, words, passkey),
              ),
            request !== null && (hasAuthenticator || isRecovering) && Or(h, words),
            isRecovering
              ? RecoveryForm(h, {
                  key: "recovery",
                  props: { subject: realm, success: null, initial: { code: none } },
                  onEmit: { Sent: ({ result }) => Message.Answered({ answer: result }) },
                  view: (form) => {
                    const fields = Fields.of(h, words, form);
                    return fields.form(
                      fields.password(fields.cell("code"), { label: second.recoveryCode, autocomplete: "off" }),
                      hasAuthenticator && turn(second.authenticator),
                      fields.end(own.confirm, back),
                    );
                  },
                })
              : hasAuthenticator
                ? AuthenticatorForm(h, {
                    key: "authenticator",
                    props: { subject: realm, success: null, initial: { code: none } },
                    onEmit: { Sent: ({ result }) => Message.Answered({ answer: result }) },
                    view: (form) => {
                      const fields = Fields.of(h, words, form);
                      return fields.form(
                        fields.digits(fields.cell("code"), { label: second.authenticator }),
                        turn(second.recoveryCode),
                        fields.end(own.confirm, back),
                      );
                    },
                  })
                : h.div.class("stack").children(turn(second.recoveryCode), h.div.class("finish").children(back)),
          ),
      });

      return Dialog(
        h,
        words,
        { title: own.title, isOpen, onClosed: Message.Closed() },
        h.div.class("front-body stack").children(
          Facts(h, [
            [own.operation, purpose.operation],
            [own.object, purpose.object],
          ]),
          question?._tag === "Nothing" && h.p(own.nothing),
          question !== null && isOpen && shown(question),
        ),
      );
    },
  })
  .pipe(Component.provide([Show.layer, ShowPasskey.layer, Settle.layer]));
