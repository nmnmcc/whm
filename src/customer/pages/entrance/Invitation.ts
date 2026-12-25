/** Where the mail leads that invites someone into an account of somebody else. */
import { Array, Effect, Option, Redacted, Schema } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiHttpApi, UiSchema, type View } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LinkButton } from "#components/Button";
import { PermissionList } from "#components/Contact";
import { Failure } from "#components/Failure";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Leave } from "#components/Leave";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { SharedClient } from "#components/SharedClient";
import { Facts, Status } from "#components/Show";
import { SignOut } from "#components/SignOut";
import { type Wording, Words } from "#components/Words";
import { CustomerId } from "#domain/Ids";
import { RecoveryCodes } from "#domain/Password";
import { InvitationAnswer, InvitationView } from "#domain/Users";
import { GetBegun } from "#entrance/Begun";
import { blamed, KeyFields, keyFor, KeyInput } from "#entrance/FirstKey";
import { FreshCodes } from "#entrance/FreshCodes";
import { Steps } from "#entrance/Steps";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

import { commands, CustomerClient, queries } from "../../Client.ts";
import { roleIn } from "../../OwnAccounts.ts";
import { CustomerRoute } from "../../routes.ts";
import { opening } from "../../Tab.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class GetInvitation extends UiHttpApi.QueryService<GetInvitation>()("customer/GetInvitation", {
  ...queries,
  group: "invitations",
  endpoint: "get",
}) {}
class AcceptInvitation extends UiHttpApi.CommandService<AcceptInvitation>()("customer/AcceptInvitation", {
  ...commands,
  group: "self",
  endpoint: "accept",
}) {}
class DeclineInvitation extends UiHttpApi.CommandService<DeclineInvitation>()("customer/DeclineInvitation", {
  ...commands,
  group: "invitations",
  endpoint: "decline",
}) {}
class AskAnew extends UiHttpApi.CommandService<AskAnew>()("customer/AskAnew", {
  ...commands,
  group: "invitations",
  endpoint: "askAnew",
}) {}

/** What somebody new follows, and whether the link shows already that the address is theirs with which they will sign in. */
const Followed = Schema.Struct({ token: Schema.String, isInvited: Schema.Boolean });

/** Accepts as somebody new. */
class JoinAnew extends Command.Service<JoinAnew>()("customer/JoinAnew", {
  args: {
    followed: Followed,
    profile: Schema.toType(InvitationAnswer.mapFields(({ language, name }) => ({ language, name }))),
    password: Schema.toType(KeyInput),
  },
  success: RecoveryCodes,
  error: Failure,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const shared = yield* SharedClient;
      const { invitations } = yield* CustomerClient;
      return ({ followed, password, profile }) =>
        Effect.gen(function* () {
          const token = Redacted.make(followed.token);
          if (followed.isInvited) yield* invitations.begin({ payload: { token } });
          const key = yield* keyFor(shared, password);
          return yield* invitations.answer({ payload: { ...profile, token, key } });
        }).pipe(HttpApiClientError.wrap);
    }),
  );
}

const AnswerForm = Form.about("AnswerForm", Followed, {
  input: Schema.Struct({
    ...InvitationAnswer.mapFields(({ language, name }) => ({ language, name })).fields,
    password: KeyInput,
  }),
  command: JoinAnew,
  args: ({ password, ...profile }, followed) => ({ followed, profile, password }),
  blames: (failure, whole) => blamed(failure, Form.at(whole, "password")),
});

const args = (token: string) => ({ payload: { token: Redacted.make(token) } });
const AcceptButton = Action.make("AcceptButton", Schema.String, { command: AcceptInvitation, args });
const DeclineButton = Action.make("DeclineButton", Schema.String, { command: DeclineInvitation, args });
const AskButton = Action.make("AskButton", Schema.String, { command: AskAnew, args });

type Open = typeof InvitationView.cases.Open.Type;

/** To what somebody is invited, and as whom they would accept. */
const Terms = <M, Who extends View.Children<M>[number]>(
  h: Html.H<M>,
  words: Wording,
  { entrance }: CustomerTexts,
  { expiresAt, inviter, owner, rights }: Open,
  [name, who]: readonly [name: string, who: Who],
) => {
  const { format, messages } = words;
  const { rights: own } = messages;
  return Facts(h, [
    [own.owner, owner],
    [entrance.invitation.invitedBy, inviter],
    [own.role, roleIn(words, { rights })],
    [own.permissions, PermissionList(h, words, rights.permissions)],
    [own.scope, rights.website ?? own.whole],
    [own.until, rights.until === null ? "–" : format.day(rights.until)],
    [own.twoStep, rights.needsSecondStep ? own.needsSecondStep : null],
    [entrance.invitation.expires, format.day(format.dayOf(expiresAt))],
    [name, who],
  ]);
};

const Message = UiSchema.TaggedEnum({
  /** Somebody new was let in. */
  Began: { codes: RecoveryCodes, email: Schema.String },
  Joined: { id: CustomerId },
  Declined: {},
  Asked: {},
  /** They go on as somebody else, or are known by the address that they have shown. */
  Changed: { to: Schema.String },
  Kept: {},
});

export const Invitation = Html.component({
  name: "Invitation",
  props: Schema.Struct({ route: CustomerRoute.subset(["Invitation"]) }),
  model: Schema.Struct({
    isDeclined: Schema.Boolean,
    /** The recovery codes of somebody new, until they are kept. */
    fresh: Schema.NullOr(Schema.Struct({ codes: RecoveryCodes, email: Schema.String })),
  }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    invitation: {
      query: GetInvitation,
      args: ({ props: { route } }) => ({ query: { token: Redacted.make(route.params.token) } }),
    },
    begun: {
      query: GetBegun,
      args: ({ props: { route }, reads: { visit } }) =>
        route.search.do === "address" && visit.person === null ? { params: { realm: "customer" } as const } : undefined,
    },
  },
})
  .make({
    init: () => ({ isDeclined: false, fresh: null }),
    update: ($, message) => {
      const home = () => $.run(Leave.make({ to: CustomerRoute.Home.href() }).pipe(Command.asNoop));
      return Message.match(message, {
        Began: ({ codes, email }) =>
          Array.isReadonlyArrayNonEmpty(codes) ? { ...$.model, fresh: { codes, email } } : home(),
        Joined: ({ id }) => $.run(Leave.make({ to: opening(CustomerRoute.Home.href(), id) }).pipe(Command.asNoop)),
        Declined: () => ({ ...$.model, isDeclined: true }),
        Asked: () => $.model,
        Changed: ({ to }) => $.run(Leave.make({ to }).pipe(Command.asNoop)),
        Kept: home,
      });
    },
    view: (h, { fresh, isDeclined }) => {
      const { texts, visit, words } = h.reads;
      const { account, entrance, titles } = texts;
      const { person, site } = visit;
      const { format, messages } = words;
      const own = entrance.invitation;
      const { security, signIn } = messages.entrance;
      const { params, search } = h.props.route;
      const { token } = params;
      const here = CustomerRoute.Invitation.href({ params });
      const toSignIn = CustomerRoute.SignIn.href({ search: { next: here } });

      const decline = DeclineButton(h, {
        key: "decline",
        props: { subject: token, label: own.decline },
        onEmit: { Done: () => Message.Declined() },
      });
      /** It is the main thing to do where nothing else is left. */
      const onward = (look: "main" | "side") =>
        person === null
          ? LinkButton(h, { label: messages.common.signIn, look, href: CustomerRoute.SignIn.href() })
          : LinkButton(h, { label: titles.Home, look, href: CustomerRoute.Home.href() });

      const answering = (open: Open, email: string, isInvited: boolean) =>
        h.div.class("stack").children(
          Terms(h, words, texts, open, [
            signIn.email,
            h.span
              .class("row")
              .children(
                h.span(email),
                site.registration !== "closed" &&
                  h.a
                    .attr("href", CustomerRoute.Invitation.href({ params, search: { do: "address" } }))
                    .children(own.change),
              ),
          ]),
          AnswerForm(h, {
            props: {
              subject: { token, isInvited },
              initial: { name: open.name ?? "", language: words.language, password: null },
            },
            onEmit: { Sent: ({ result }) => Message.Began({ codes: result, email }) },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                fields.text(fields.cell("name"), { label: account.profile.name, autocomplete: "name" }),
                ...KeyFields(words, fields, fields.cell("password")),
                fields.submit(own.accept),
              );
            },
          }),
          decline,
          h.p(h.a.attr("href", toSignIn).children(messages.common.signIn)),
        );

      /** Somebody new has shown another address with a code, or is about to. */
      const elsewhere = (open: Open) =>
        Loaded(h, words, h.queries.begun, (begun) =>
          begun._tag === "NewAccount"
            ? answering(open, begun.email, false)
            : Steps(h, begun, {
                purpose: "account",
                email: "",
                back: here,
                lost: CustomerRoute.Recover.href({ search: { next: here } }),
                company: site.companyName,
                entered: Message.Changed({ to: here }),
              }),
        );

      const asStranger = (open: Open) =>
        search.do === "address"
          ? elsewhere(open)
          : open.isKnown
            ? h.div
                .class("stack")
                .children(
                  Terms(h, words, texts, open, [signIn.email, open.email]),
                  LinkButton(h, { label: own.known, look: "main", href: toSignIn }),
                  decline,
                )
            : answering(open, open.email, true);

      const asPerson = (open: Open, name: string) =>
        h.div.class("stack").children(
          Terms(h, words, texts, open, [
            own.signedIn,
            h.span.class("row").children(
              h.span(name),
              SignOut(h, {
                props: { subject: "customer", label: own.change, look: "text" },
                onEmit: { Done: () => Message.Changed({ to: toSignIn }) },
              }),
            ),
          ]),
          AcceptButton(h, {
            props: { subject: token, label: own.accept, look: "main" },
            onEmit: { Done: ({ result }) => Message.Joined({ id: result }) },
          }),
          decline,
        );

      const known = Option.flatMap(AsyncResult.value(h.queries.invitation), Option.fromNullOr);

      return Page(h, {
        props: { title: fresh === null ? titles.Invitation : security.codes.title, isPrivate: true },
        view: (page) =>
          h.section.class("stack").children(
            h.hgroup.children(
              page.title(h.h1),
              fresh === null &&
                !isDeclined &&
                Option.match(known, {
                  onNone: () => false,
                  onSome: (view) => h.p(view._tag === "Open" ? view.account : Status(h, "bad", own.over)),
                }),
            ),
            fresh !== null
              ? FreshCodes(h, {
                  props: { ...fresh, company: site.companyName, instead: null, isBusy: false },
                  onEmit: { Kept: () => Message.Kept() },
                })
              : isDeclined
                ? h.div
                    .class("stack")
                    .children(
                      h.p.class("notice notice-good").attr("role", "status").children(own.declined),
                      onward("main"),
                    )
                : Loaded(h, words, h.queries.invitation, (invitation) =>
                    invitation === null
                      ? h.div
                          .class("stack")
                          .children(h.p.class("notice notice-bad").children(messages.rule.link_expired), onward("main"))
                      : InvitationView.match(invitation, {
                          Open: (open) => (person === null ? asStranger(open) : asPerson(open, person.name)),
                          Over: ({ expiresAt, isAsked, sentAt }) =>
                            h.div.class("stack").children(
                              Facts(h, [
                                [own.sent, format.day(format.dayOf(sentAt))],
                                [own.ended, format.day(format.dayOf(expiresAt))],
                              ]),
                              isAsked
                                ? h.p.class("notice notice-good").attr("role", "status").children(own.asked)
                                : AskButton(h, {
                                    props: { subject: token, label: own.askAnew, look: "main" },
                                    onEmit: { Done: () => Message.Asked() },
                                  }),
                              onward(isAsked ? "main" : "side"),
                            ),
                        }),
                  ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      GetInvitation.layer,
      GetBegun.layer,
      AcceptInvitation.layer,
      DeclineInvitation.layer,
      AskAnew.layer,
      JoinAnew.layer,
    ]),
  );
