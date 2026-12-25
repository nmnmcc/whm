/**
 * Where the link from a mail leads for one of the staff. Somebody new accepts the account that a colleague has made for
 * them, and says with what they sign in. Everybody else chooses a new password.
 */
import { Array, Effect, Option, Redacted, Schema } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Failure, isRefusal } from "#components/Failure";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Leave } from "#components/Leave";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { shared, SharedClient } from "#components/SharedClient";
import { Facts, Moment } from "#components/Show";
import { Words } from "#components/Words";
import { LinkToken, SignInAnswer, type StaffLink } from "#domain/Credentials";
import { NewPassword as Password, RecoveryCodes } from "#domain/Password";
import { Line } from "#domain/Text";
import { FreshCodes } from "#entrance/FreshCodes";
import { NewPassword } from "#entrance/NewPassword";
import { makePasskey } from "#entrance/Passkeys";
import { Step } from "#entrance/Step";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class GetLink extends UiHttpApi.QueryService<GetLink>()("staff/StaffLink", {
  ...shared,
  group: "entrance",
  endpoint: "staffLink",
  // Only the page itself uses the link, and goes away then.
  staleTime: "Infinity",
}) {}

/** Accepts the account. Who chooses no password has their device make a passkey for it. */
class Join extends Command.Service<Join>()("staff/Join", {
  args: { token: LinkToken, name: Line, password: Schema.toType(Schema.NullOr(Password)) },
  success: RecoveryCodes,
  error: Failure,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const { entrance } = yield* SharedClient;
      return ({ name, password, token }) =>
        Effect.gen(function* () {
          const key =
            password === null
              ? { passkey: yield* makePasskey(yield* entrance.proposeColleaguePasskey({ payload: { token } })) }
              : { password };
          return yield* entrance.join({ payload: { token, name, key } });
        }).pipe(HttpApiClientError.wrap);
    }),
  );
}

const JoinForm = Form.about("JoinForm", LinkToken, {
  input: Schema.Struct({ name: Line, password: Schema.NullOr(Password) }),
  command: Join,
  args: (input, token) => ({ ...input, token }),
  blames: (failure, whole) => {
    const { path, set, value } = Form.at(whole, "password");
    return value !== null && isRefusal(failure, "password_short", "password_leaked") ? { path, set, value } : null;
  },
});

const Message = UiSchema.TaggedEnum({
  Joined: { codes: RecoveryCodes, email: Schema.String },
  Chosen: { answer: Schema.toType(SignInAnswer) },
  Kept: {},
});

export const ChoosePassword = Html.component({
  name: "StaffPasswordPage",
  props: Schema.Struct({ route: StaffRoute.subset(["ChoosePassword"]) }),
  model: Schema.Struct({
    /** The recovery codes of the account that was accepted, until they are kept. */
    fresh: Schema.NullOr(Schema.Struct({ codes: RecoveryCodes, email: Schema.String })),
  }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    link: {
      query: GetLink,
      args: ({ props: { route } }) => ({ query: { token: Redacted.make(route.params.token) } }),
    },
  },
})
  .make({
    init: () => ({ fresh: null }),
    update: ($, message) => {
      const leaveTo = (next: "Queue" | "SignIn") =>
        $.run(Leave.make({ to: StaffRoute[next].href() }).pipe(Command.asNoop));
      return Message.match(message, {
        Joined: ({ codes, email }) =>
          Array.isReadonlyArrayNonEmpty(codes) ? { fresh: { codes, email } } : leaveTo("Queue"),
        // They are in, or go on with the second step.
        Chosen: ({ answer }) => leaveTo(answer._tag === "Entered" ? "Queue" : "SignIn"),
        Kept: () => leaveTo("Queue"),
      });
    },
    view: (h, { fresh }) => {
      const { texts, visit, words } = h.reads;
      const { choose, security, signIn } = words.messages.entrance;
      const { joining: own } = texts.entrance;
      const { companyName } = visit.site;
      const token = Redacted.make(h.props.route.params.token);
      const { link } = h.queries;
      const isNew = Option.exists(AsyncResult.value(link), (found) => found?._tag === "Invitation");

      const accepting = ({
        email,
        expiresAt,
        madeBy,
        name,
        needsSecondStep,
        role,
      }: Extract<StaffLink, { readonly _tag: "Invitation" }>) =>
        h.div.class("stack").children(
          Facts(h, [
            [own.madeBy, madeBy],
            [own.role, role],
            [signIn.email, email],
            [own.until, Moment(h, words, expiresAt)],
          ]),
          JoinForm(h, {
            props: {
              success: null,
              subject: token,
              // Until somebody says what they are called, they are listed by their address.
              initial: { name: name === email ? "" : name, password: null },
            },
            onEmit: { Sent: ({ result }) => Message.Joined({ codes: result, email }) },
            view: (form) => {
              const fields = Fields.of(h, words, form, "rows");
              const password = fields.cell("password");
              return fields.form(
                fields.text(fields.cell("name"), { label: texts.profile.own.name, autocomplete: "name" }),
                fields.segments(
                  {
                    path: "way",
                    value: password.value === null ? "passkey" : "password",
                    set: (way) => password.set(way === "passkey" ? null : Redacted.make("")),
                  },
                  {
                    label: security.ways.title,
                    options: [
                      { value: "passkey", label: signIn.passkey },
                      { value: "password", label: needsSecondStep ? own.withAuthenticator : signIn.password },
                    ],
                  },
                ),
                password.value !== null && fields.newPassword({ ...password, value: password.value }, signIn.password),
                fields.submit(own.accept),
              );
            },
          }),
        );

      const title = fresh !== null ? security.codes.title : isNew ? texts.titles.ChoosePassword : choose.title;
      return Page(h, {
        props: { title, isPrivate: true },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            h.p.class("whose").children(companyName),
            fresh !== null
              ? Step(h, {
                  slots: {
                    step: FreshCodes(h, {
                      props: { ...fresh, company: companyName, instead: null, isBusy: false },
                      onEmit: { Kept: () => Message.Kept() },
                    }),
                  },
                })
              : Loaded(h, words, link, (found) =>
                  found === null
                    ? h.div
                        .class("stack")
                        .children(
                          h.p.class("notice notice-bad").children(words.messages.rule.link_expired),
                          LinkButton(h, { label: texts.titles.Recover, look: "main", href: StaffRoute.Recover.href() }),
                        )
                    : found._tag === "Invitation"
                      ? accepting(found)
                      : NewPassword(h, {
                          props: { choice: found, token, back: null, company: companyName },
                          onEmit: { Chosen: ({ answer }) => Message.Chosen({ answer }) },
                        }),
                ),
          ),
      });
    },
  })
  .pipe(Component.provide([GetLink.layer, Join.layer]));
