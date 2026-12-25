/** Someone who signs in on the side of customers: where they get in and with what, from where they came, and help with signing in. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { limitsIn } from "#components/Contact";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Loaded, LoadedPage } from "#components/Loaded";
import * as More from "#components/More";
import { Page } from "#components/Page";
import { languages } from "#components/Profile";
import { Detail, Figures, Part } from "#components/Record";
import { Day, Moment, Status } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { setOf } from "#domain/ContactRights";
import { SessionId, UserId } from "#domain/Ids";
import type { SessionView, SignInEvent } from "#domain/Sessions";
import { UserEdit, type UserView } from "#domain/Users";

import { commands, queries } from "../../Client.ts";
import { CustomerLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { EndingSteps } from "./EndingSteps.ts";

const group = "users";

class GetUser extends UiHttpApi.QueryService<GetUser>()("staff/GetUser", { ...queries, group, endpoint: "get" }) {}
class ListSessions extends UiHttpApi.QueryService<ListSessions>()("staff/ListUserSessions", {
  ...queries,
  group,
  endpoint: "sessions",
}) {}
class ListSignIns extends UiHttpApi.QueryService<ListSignIns>()("staff/ListUserSignIns", {
  ...queries,
  group,
  endpoint: "signInLog",
}) {}
class EditUser extends UiHttpApi.CommandService<EditUser>()("staff/EditUser", {
  ...commands,
  group,
  endpoint: "edit",
}) {}
class SendReset extends UiHttpApi.CommandService<SendReset>()("staff/SendUserReset", {
  ...commands,
  group,
  endpoint: "sendReset",
}) {}
class EndSession extends UiHttpApi.CommandService<EndSession>()("staff/EndUserSession", {
  ...commands,
  group,
  endpoint: "endSession",
}) {}
class EndSessions extends UiHttpApi.CommandService<EndSessions>()("staff/EndUserSessions", {
  ...commands,
  group,
  endpoint: "endSessions",
}) {}
class RemoveUser extends UiHttpApi.CommandService<RemoveUser>()("staff/RemoveUser", {
  ...commands,
  group,
  endpoint: "remove",
  // The page about the person is about nobody then.
  invalidates: () => [],
}) {}

const args = (id: UserId) => ({ params: { id } });
const needs = "customers.access";
const ResetButton = Action.make("ResetButton", UserId, { command: SendReset, needs, args });
const SignOutEverywhere = Action.make("SignOutEverywhere", UserId, { command: EndSessions, needs, args });
const SignOut = Action.make("SignOutUser", Schema.Struct({ id: UserId, sessionId: SessionId }), {
  command: EndSession,
  needs,
  args: (params) => ({ params }),
});
const Menu = More.make("UserMenu", UserId, {
  remove: More.doing({
    command: RemoveUser,
    needs: "customers.delete",
    args,
    backTo: () => StaffRoute.Users.href(),
  }),
});

const EditForm = Form.about("EditForm", UserId, {
  input: UserEdit,
  command: EditUser,
  needs,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(UserEdit);

export const User = Html.component({
  name: "User",
  props: Schema.Struct({ route: StaffRoute.subset(["User"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    user: { query: GetUser, args: ({ props }) => ({ params: props.route.params }) },
    sessions: { query: ListSessions, args: ({ props }) => ({ params: props.route.params }) },
    signIns: { query: ListSignIns, args: ({ props }) => ({ params: props.route.params }) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { common, entrance, rights, vocabulary } = messages;
      const { access, fields: labels, people: own } = texts.customers;
      const { security } = entrance;
      const { params, search } = h.props.route;
      const isHelping = visit.may(needs);

      const figures = (user: UserView) =>
        Figures(h, [
          [entrance.signIn.email, user.isVerified ? own.verified : own.unverified],
          [
            vocabulary.signInWay.password,
            user.passwordSince === null ? access.noPassword : Day(h, words, format.dayOf(user.passwordSince)),
          ],
          [own.twoStep, user.isTwoStep ? own.on : own.off],
          [own.pin.title, visit.site.phonePin ? (user.hasPhonePin ? own.pin.isSet : own.pin.isUnset) : null],
          [own.signInWith, Array.isReadonlyArrayEmpty(user.signInWith) ? null : format.list(user.signInWith)],
          [labels.lastLogin, user.lastLoginAt === null ? labels.never : Moment(h, words, user.lastLoginAt)],
          [own.since, Day(h, words, format.dayOf(user.createdAt))],
        ]);

      const accounts = ({ accounts: all }: UserView) =>
        Part(
          h,
          { title: own.accounts },
          Table(h, words, {
            rows: all,
            key: ({ id }) => id,
            empty: { text: own.none, add: null },
            columns: [
              {
                name: labels.name,
                cell: ({ company, id, name }) =>
                  h.div(
                    CustomerLink(h, words, visit, { id, name, group: null }),
                    company !== "" && h.div.class("small faint").children(company),
                  ),
              },
              { name: own.role, cell: ({ isOwner }) => (isOwner ? own.owner : own.contact) },
              {
                name: rights.permissions,
                cell: ({ rights: given }) =>
                  given === null
                    ? vocabulary.permissionSet.everything
                    : h.div(
                        vocabulary.permissionSet[setOf(given.permissions)],
                        h.div.class("small faint").children(limitsIn(words, given)),
                      ),
              },
              {
                name: own.lastEntered,
                cell: ({ lastEnteredAt }) =>
                  lastEnteredAt === null ? labels.never : Day(h, words, format.dayOf(lastEnteredAt)),
              },
            ],
          }),
        );

      const steps = ({ passkeys, secondStepsEndAt, totpSince }: UserView) => {
        const authenticator = Option.map(Option.fromNullOr(totpSince), (since) => ({
          key: "authenticator",
          name: vocabulary.signInWay.totp,
          since,
        }));
        const all = Array.map(passkeys, ({ createdAt, id, name }) => ({ key: id, name, since: createdAt }));
        return Part(
          h,
          {
            title: own.twoStep,
            more:
              isHelping &&
              secondStepsEndAt === null &&
              h.a
                .attr("href", StaffRoute.User.href({ params, search: { form: "steps" } }))
                .children(access.removeSteps),
          },
          Table(h, words, {
            rows: [...Option.toArray(authenticator), ...all],
            key: ({ key }) => key,
            empty: { add: null },
            columns: [
              { name: security.ways.way, cell: ({ name }) => name },
              { name: security.added, cell: ({ since }) => Day(h, words, format.dayOf(since)) },
            ],
          }),
        );
      };

      const signIns = (events: ReadonlyArray<SignInEvent>) =>
        Part(
          h,
          {
            title: security.log.title,
            more:
              visit.sees("Log") &&
              h.a
                .attr("href", StaffRoute.Log.href({ search: { kind: "Activity", about: params.id } }))
                .children(common.all),
          },
          Table(h, words, {
            rows: events,
            key: ({ id }) => id,
            empty: { text: security.log.none, add: null },
            columns: [
              { name: own.time, cell: ({ at }) => Moment(h, words, at) },
              { name: security.devices.network, cell: ({ ip }) => h.code(ip) },
              { name: security.devices.device, cell: ({ device }) => messages.device(device) },
              {
                name: own.result,
                cell: ({ outcome }) =>
                  outcome._tag === "Entered"
                    ? Status(h, "good", security.log.unknown)
                    : Status(h, "bad", security.log.times(vocabulary.guessed[outcome.guessed], outcome.times)),
              },
            ],
          }),
        );

      const sessions = (all: ReadonlyArray<SessionView>) =>
        Part(
          h,
          { title: own.sessions },
          Table(h, words, {
            rows: all,
            key: ({ id }) => id,
            empty: { text: own.nowhere, add: null },
            columns: [
              {
                name: security.devices.device,
                cell: ({ device, ip, seenAt }) =>
                  h.div(
                    messages.device(device),
                    h.div.class("small faint").children(`${ip} · ${format.instant(seenAt)}`),
                  ),
              },
              {
                name: null,
                isShort: true,
                cell: ({ id: sessionId }) =>
                  SignOut(h, {
                    key: sessionId,
                    props: { subject: { id: params.id, sessionId }, label: common.signOut, look: "text" },
                  }),
              },
            ],
          }),
        );

      const details = (user: UserView) =>
        Part(
          h,
          { title: own.details },
          EditForm(h, {
            props: { subject: params.id, initial: filled(user) },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                fields.text(fields.cell("name"), { label: labels.name }),
                fields.text(fields.cell("email"), {
                  label: entrance.signIn.email,
                  hint: own.emailHint,
                  type: "email",
                }),
                fields.select(fields.cell("language"), {
                  label: labels.language,
                  hint: own.languageHint,
                  options: languages,
                }),
                fields.submit(common.save, "side"),
              );
            },
          }),
        );

      return LoadedPage(h, words, h.queries.user, (user) => {
        const { email, isTwoStep, name, secondStepsEndAt } = user;
        const open = Option.getOrElse(AsyncResult.value(h.queries.sessions), (): ReadonlyArray<SessionView> => []);
        const isEnding = search.form === "steps" && isHelping && isTwoStep && secondStepsEndAt === null;
        return Page(h, {
          props: { title: name },
          view: (page) =>
            Detail(
              h,
              {
                title: page.title(h.h1),
                about: email,
                actions: [
                  ResetButton(h, {
                    props: { subject: params.id, label: access.sendReset, success: access.resetSent },
                  }),
                  Array.isReadonlyArrayNonEmpty(open) &&
                    SignOutEverywhere(h, {
                      props: {
                        subject: params.id,
                        label: access.signOutAll,
                        doubt: { question: access.signOutQuestion(name), consequence: security.devices.consequence },
                      },
                    }),
                  Menu(h, {
                    props: {
                      subject: params.id,
                      label: name,
                      entries: [
                        {
                          name: "remove",
                          label: own.remove,
                          icon: "delete",
                          isBad: true,
                          ...(Array.isReadonlyArrayEmpty(user.accounts) ? {} : { why: own.stays }),
                          doubt: { question: own.question(name), consequence: own.consequence },
                        },
                      ],
                    },
                  }),
                ],
                notices: [
                  secondStepsEndAt !== null &&
                    h.p.class("notice notice-warn").children(access.stepsEndAt(format.instant(secondStepsEndAt))),
                ],
                figures: figures(user),
                aside: [Loaded(h, words, h.queries.sessions, sessions), details(user)],
              },
              accounts(user),
              isTwoStep && steps(user),
              Loaded(h, words, h.queries.signIns, signIns),
              Front(h, {
                props: { title: isEnding ? access.removeSteps : null, name: "form" },
                slots: { form: isEnding ? EndingSteps(h, { props: { user, sessions: open.length } }) : null },
              }),
            ),
        });
      });
    },
  })
  .pipe(
    Component.provide([
      GetUser.layer,
      ListSessions.layer,
      ListSignIns.layer,
      EditUser.layer,
      SendReset.layer,
      EndSession.layer,
      EndSessions.layer,
      RemoveUser.layer,
    ]),
  );
