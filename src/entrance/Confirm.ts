/** The dialog in which whoever is signed in shows again that it is them. It stands in front of every page. */
import { Button } from "@nmnmcc/material/Button";
import { Dialog } from "@nmnmcc/material/Dialog";
import { Effect, Redacted, Schema, Stream } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { Command, Component, Subscription, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Confirmer } from "#components/Confirming";
import { Failure } from "#components/Failure";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { AskAgain } from "#components/Leave";
import { shared, SharedClient } from "#components/SharedClient";
import { SignOut } from "#components/SignOut";
import { busy, failed, idle, Outcome, pending, Submission, Submit } from "#components/Submission";
import { Words } from "#components/Words";
import { Realm } from "#domain/Access";
import { ConfirmationAnswer } from "#domain/Credentials";
import { PasskeyRequest } from "#domain/Passkeys";
import { Password, SecondCode } from "#domain/Password";

import { showBesides } from "./Passkeys.ts";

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
          const passkey = yield* showBesides(request);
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
});
const CodeForm = Form.about("ConfirmingCode", Realm, {
  input: Schema.Struct({ code: SecondCode }),
  command: Show,
  args: (payload, realm) => ({ params: { realm }, payload }),
  isFleeting: true,
});

const Question = ConfirmationAnswer;
const Message = UiSchema.TaggedEnum({
  Asked: {},
  Answered: { answer: Schema.toType(Question) },
  PasskeyWanted: { request: PasskeyRequest },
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
    /** How far it is with the passkey. */
    passkey: Submission,
  }),
  message: Message,
  reads: { words: Words },
})
  .make({
    init: () => ({ question: null, isOpen: false, passkey: idle }),
    update: ($, message) => {
      const settling = (isConfirmed: boolean) =>
        $.set({ ...$.model, isOpen: false }).run(Settle.make({ isConfirmed }).pipe(Command.asNoop));
      const { realm } = $.props;
      return Message.match(message, {
        Asked: () =>
          $.run(
            Show.make({ params: { realm }, payload: {} }).pipe(
              Command.match({
                onSuccess: (answer) => Message.Answered({ answer }),
                // Whoever waits is told of what they wanted to do, and not of this.
                onFailure: () => Message.Closed(),
              }),
            ),
          ),
        Answered: ({ answer }) =>
          answer._tag === "Confirmed" ? settling(true) : { question: answer, isOpen: true, passkey: idle },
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
    view: (h, { isOpen, passkey, question }) => {
      const { words } = h.reads;
      const { realm } = h.props;
      const { confirm: own, signIn } = words.messages.entrance;

      const back = Button(h, { label: words.messages.common.cancel, color: "text", onPress: Message.Closed() });
      /** The end of a form: one way on, and one back. */
      const finish = (submission: Submission) =>
        h.div
          .class("stack")
          .children(
            Outcome(h, words, submission),
            h.div.class("finish").children(back, Submit(h, own.confirm, submission)),
          );

      const shown = ConfirmationAnswer.match({
        Confirmed: () => null,
        Nothing: () =>
          h.div
            .class("finish")
            .children(
              back,
              SignOut(h, { props: { subject: realm, label: own.again }, onEmit: { Done: () => Message.SignedOut() } }),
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
                finish(form.submission),
              );
            },
          }),
        SecondStep: ({ hasAuthenticator, passkey: request }) =>
          h.div.class("stack").children(
            request !== null &&
              h.div.class("action").children(
                Button(h, {
                  label: signIn.orPasskey,
                  icon: "passkey",
                  color: "tonal",
                  disabled: passkey._tag === "Pending",
                  softDisabled: true,
                  onPress: Message.PasskeyWanted({ request }),
                }).attr("aria-busy", busy(passkey)),
                Outcome(h, words, passkey),
              ),
            CodeForm(h, {
              props: { subject: realm, success: null, initial: { code: none } },
              onEmit: { Sent: ({ result }) => Message.Answered({ answer: result }) },
              view: (form) => {
                const fields = Fields.of(h, words, form);
                return fields.form(
                  fields.code(fields.cell("code"), {
                    label: signIn.code,
                    hint: hasAuthenticator ? signIn.codeHint : signIn.recoveryHint,
                  }),
                  finish(form.submission),
                );
              },
            }),
          ),
      });

      return Dialog(h, {
        props: {
          open: isOpen,
          headline: own.title,
          supportingText: question?._tag === "Nothing" ? own.nothing : own.intro,
          disablePointerDismissal: true,
        },
        slots: {
          content: [question !== null && isOpen && h.div.class("dialog-form").children(shown(question))],
          actions: [],
        },
        onEmit: { RequestedClose: () => Message.Closed(), Settled: () => undefined },
      });
    },
  })
  .pipe(Component.provide([Show.layer, ShowPasskey.layer, Settle.layer]));
