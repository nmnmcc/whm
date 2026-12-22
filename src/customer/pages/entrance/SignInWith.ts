/** Where another service sends back whoever signed in there: they go on, show their second step, or are new here. */
import { Button, LinkButton } from "@nmnmcc/material/Button";
import { Effect, Redacted, Schema } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { explain, Failure } from "#components/Failure";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Leave, within } from "#components/Leave";
import { Page } from "#components/Page";
import { busy, failed, idle, Outcome, pending, Submission } from "#components/Submission";
import { Words } from "#components/Words";
import { ReturnAnswer } from "#domain/Identities";
import { PasskeyRequest } from "#domain/Passkeys";
import { SecondCode } from "#domain/Password";
import { showBesides } from "#entrance/Passkeys";

import { commands, CustomerClient } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

const group = "elsewhere";
// Each of them leaves the page, or shows another part of it.
const nothing = { ...commands, invalidates: () => [] };

class Arrive extends UiHttpApi.CommandService<Arrive>()("customer/Arrive", { ...nothing, group, endpoint: "arrive" }) {}
class Prove extends UiHttpApi.CommandService<Prove>()("customer/Prove", { ...nothing, group, endpoint: "prove" }) {}

/** Shows a passkey as the second step. */
class ProveWithPasskey extends Command.Service<ProveWithPasskey>()("customer/ProveWithPasskey", {
  args: { request: PasskeyRequest },
  success: ReturnAnswer,
  error: Failure,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      Effect.service(CustomerClient),
      (client) =>
        ({ request }) =>
          Effect.flatMap(showBesides(request), (passkey) =>
            client[group].prove({ payload: { code: null, passkey } }),
          ).pipe(HttpApiClientError.wrap),
    ),
  );
}

const CodeForm = Form.make("CodeForm", {
  input: Schema.Struct({ code: SecondCode }),
  command: Prove,
  args: (payload) => ({ payload }),
  isFleeting: true,
});

const Asked = ReturnAnswer.cases.SecondStep;
const Unknown = ReturnAnswer.cases.Unknown;

const { Checkout } = Router.navigable(CustomerRoute);

const Message = UiSchema.TaggedEnum({
  Answered: { answer: Schema.toType(ReturnAnswer) },
  PasskeyWanted: {},
  Failed: { failure: Failure },
});

export const SignInWith = Html.component({
  name: "SignInWith",
  props: Schema.Struct({ route: CustomerRoute.subset(["SignInWith"]) }),
  model: Schema.Struct({
    /** What else they have to show, if anything. */
    asked: Schema.NullOr(Schema.toType(Asked)),
    /** What they came back for, if they are new here. */
    unknown: Schema.NullOr(Schema.toType(Unknown)),
    /** How far it is, with the code from the service or with a passkey. */
    progress: Submission,
  }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: ($) => {
      const { params, search } = $.props.route;
      const start = { asked: null, unknown: null, progress: pending };
      // Who said no at the service, or came here by hand, has nothing to show.
      return search.code === undefined || search.state === undefined
        ? { ...start, progress: idle }
        : $.set(start).run(
            Arrive.make({
              params,
              payload: { code: Redacted.make(search.code), state: search.state },
            }).pipe(
              Command.match({
                onSuccess: (answer) => Message.Answered({ answer }),
                onFailure: (failure) => Message.Failed({ failure }),
              }),
            ),
          );
    },
    update: {
      Answered: ($, { answer }) =>
        ReturnAnswer.match(answer, {
          Entered: ({ next }) =>
            $.run(Leave.make({ to: within(next, CustomerRoute.Home.href()) }).pipe(Command.asNoop)),
          SecondStep: (asked) => ({ asked, unknown: null, progress: idle }),
          // Who orders makes the account with the order, so there is nothing to choose in between.
          Unknown: (unknown) =>
            unknown.next === CustomerRoute.Checkout.href() && $.reads.visit.site.registration !== "closed"
              ? $.run(Checkout.replace({ search: { with: "elsewhere" } }).pipe(Command.asNoop))
              : { asked: null, unknown, progress: idle },
        }),
      PasskeyWanted: ($) => {
        const request = $.model.asked?.passkey ?? null;
        return request === null || $.model.progress._tag === "Pending"
          ? $.model
          : $.set({ ...$.model, progress: pending }).run(
              ProveWithPasskey.make({ request }).pipe(
                Command.match({
                  onSuccess: (answer) => Message.Answered({ answer }),
                  onFailure: (failure) => Message.Failed({ failure }),
                }),
              ),
            );
      },
      Failed: ($, { failure }) => ({ ...$.model, progress: failed(failure) }),
    },
    view: (h, { asked, progress, unknown }) => {
      const { texts, visit, words } = h.reads;
      const own = texts.entrance.elsewhere;
      const { signIn } = words.messages.entrance;
      const { search } = h.props.route;
      const again = h.p(h.a.attr("href", CustomerRoute.SignIn.href()).children(own.again));

      const secondStep = ({ hasAuthenticator, passkey }: typeof Asked.Type) =>
        h.div.class("stack").children(
          passkey !== null &&
            h.div.class("action").children(
              Button(h, {
                label: signIn.orPasskey,
                icon: "passkey",
                color: "tonal",
                disabled: progress._tag === "Pending",
                softDisabled: true,
                onPress: Message.PasskeyWanted(),
              }).attr("aria-busy", busy(progress)),
              Outcome(h, words, progress),
            ),
          CodeForm(h, {
            props: { subject: null, initial: { code: Redacted.make("") } },
            onEmit: { Sent: ({ result }) => Message.Answered({ answer: result }) },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                fields.code(fields.cell("code"), {
                  label: signIn.code,
                  hint: hasAuthenticator ? signIn.codeHint : signIn.recoveryHint,
                }),
                fields.submit(words.messages.common.signIn),
              );
            },
          }),
        );

      const beginning = ({ next }: typeof Unknown.Type) =>
        h.div.class("stack").children(
          h.p(own.unknown),
          visit.site.registration !== "closed" &&
            h.p(
              LinkButton(h, {
                label: own.register,
                color: "filled",
                href: CustomerRoute.Register.href({ search: { with: "elsewhere", next } }),
              }),
            ),
          h.p(own.connectLater),
          again,
        );

      const body =
        asked !== null
          ? secondStep(asked)
          : unknown !== null
            ? beginning(unknown)
            : progress._tag === "Pending"
              ? h.p.attr("role", "status").children(own.working)
              : h.div.class("stack").children(
                  progress._tag === "Failed"
                    ? h.p.class("notice notice-bad").attr("role", "alert").children(explain(progress.failure, words))
                    : // Who comes back without having signed in reads it as the page, not as news.
                      h.p.class("notice notice-bad").children(own.cancelled),
                  search.error !== undefined && h.p.class("small faint").children(search.error),
                  again,
                );

      return Page(h, {
        props: { title: asked === null ? texts.titles.SignInWith : signIn.secondTitle },
        view: (page) => h.section.class("entrance stack").children(page.title(h.h1), body),
      });
    },
  })
  .pipe(Component.provide([Arrive.layer, Prove.layer, ProveWithPasskey.layer]));
