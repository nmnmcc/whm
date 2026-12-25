/** A code that is sent to an address, for whoever signs in without the password, has forgotten it, or wants an account. */
import { DateTime, Redacted, Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Button } from "#components/Button";
import { Countdown } from "#components/Countdown";
import { Failure, isRefusal } from "#components/Failure";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { failed, idle, Outcome, pending, Submission } from "#components/Submission";
import { Words } from "#components/Words";
import { BegunSignIn, CodeEntry, CodeRequest, SignInAnswer } from "#domain/Credentials";
import { Language } from "#domain/Language";
import { CodePurpose } from "#domain/Vocabulary";

import { EnterCode, SendCode } from "./Begun.ts";
import { Step } from "./Step.ts";
import { Whose } from "./Whose.ts";

const params = { realm: "customer" } as const;

const AddressForm = Form.about("AddressForm", Schema.Struct({ purpose: CodePurpose, language: Language }), {
  input: CodeRequest.mapFields(({ email }) => ({ email })),
  command: SendCode,
  args: ({ email }, about) => ({ email, ...about }),
  isFleeting: true,
});

/** Asks where to send it. */
export const AddressStep = Html.component({
  name: "AddressStep",
  props: Schema.Struct({
    purpose: CodePurpose,
    /** The address that they are likely to have, if anything says so. */
    email: Schema.String,
    /** Where the way back leads if there is one. */
    back: Schema.NullOr(Schema.String),
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { words } = h.reads;
      const { back, email, purpose } = h.props;
      const { code, signIn } = words.messages.entrance;
      return AddressForm(h, {
        props: { success: null, subject: { purpose, language: words.language }, initial: { email } },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          return fields.form(
            fields.text(fields.cell("email"), { label: signIn.email, type: "email", autocomplete: "username" }),
            back === null ? fields.submit(code.send) : fields.finish(code.send, back),
          );
        },
      });
    },
  })
  .pipe(Component.provide(SendCode.layer));

const CodeForm = Form.make("CodeForm", {
  input: CodeEntry,
  command: EnterCode,
  args: (payload) => ({ params, payload }),
  isFleeting: true,
  blames: (failure, whole) => (isRefusal(failure, "code_wrong") ? Form.at(whole, "code") : null),
});

const Message = UiSchema.TaggedEnum({
  Answered: { answer: Schema.toType(SignInAnswer) },
  SendAgain: {},
  Sent: {},
  Failed: { failure: Failure },
});

const Events = UiSchema.TaggedEnum({ Entered: {} });

/** Before that, a mail may still be on its way. */
const patience = { minutes: 1 };

/** Takes the code that was sent. */
export const CodeStep = Html.component({
  name: "CodeStep",
  props: Schema.Struct({
    sent: Schema.toType(BegunSignIn.cases.Code),
    /** Where the way back leads if there is one. */
    back: Schema.NullOr(Schema.String),
  }),
  /** How far it is with another code. */
  model: Submission,
  message: Message,
  events: Events,
  reads: { words: Words },
})
  .make({
    init: () => idle,
    update: ($, message) =>
      Message.match(message, {
        Answered: ({ answer }) => (answer._tag === "Entered" ? $.emit(Events.Entered()) : $.model),
        SendAgain: () => {
          const { email, purpose } = $.props.sent;
          return $.set(pending).run(
            SendCode.make({ email, purpose, language: $.reads.words.language }).pipe(
              Command.match({
                onSuccess: () => Message.Sent(),
                onFailure: (failure) => Message.Failed({ failure }),
              }),
            ),
          );
        },
        Sent: () => idle,
        Failed: ({ failure }) => failed(failure),
      }),
    view: (h, another) => {
      const { words } = h.reads;
      const { back, sent } = h.props;
      const { email, expiresAt, purpose, sender, sentAt } = sent;
      const { format, messages } = words;
      const { code: own, signIn } = messages.entrance;
      return Step(h, {
        slots: {
          step: h.div.class("stack").children(
            Whose(h, { props: { ...params, email } }),
            CodeForm(h, {
              // One that was sent again is another one.
              key: `${DateTime.toEpochMillis(sentAt)}`,
              props: { success: null, subject: null, initial: { code: Redacted.make("") } },
              onEmit: { Sent: ({ result }) => Message.Answered({ answer: result }) },
              view: (form) => {
                const fields = Fields.of(h, words, form);
                const label = purpose === "sign_in" ? messages.common.signIn : own.goOn;
                return fields.form(
                  fields.digits(fields.cell("code"), { label: signIn.mailCode, isNamed: true }),
                  back === null ? fields.submit(label) : fields.finish(label, back),
                );
              },
            }),
            h.dl.class("facts").children(
              h.dt(own.valid),
              Countdown(h, {
                key: "valid",
                props: { until: expiresAt },
                view: ({ seconds }) =>
                  h.dd
                    .attr("role", "timer")
                    .children(seconds !== null && (seconds === 0 ? own.isOver : own.left(format.countdown(seconds)))),
              }),
              sender !== null && [h.dt(own.sender), h.dd(sender)],
              h.dt(own.again),
              Countdown(h, {
                key: "again",
                props: { until: DateTime.addDuration(sentAt, patience) },
                view: ({ seconds }) =>
                  h.dd.children(
                    seconds === 0
                      ? Button(h, {
                          label: own.send,
                          look: "text",
                          isBusy: another._tag === "Pending",
                          onPress: Message.SendAgain(),
                        })
                      : seconds !== null && h.span.class("faint").children(own.againIn(format.countdown(seconds))),
                  ),
              }),
            ),
            Outcome(h, words, another),
          ),
        },
      });
    },
  })
  .pipe(Component.provide([EnterCode.layer, SendCode.layer]));
