/** Someone who signs in on the side of customers: who they are, where they get in, and help with signing in. */
import { LinkButton } from "@nmnmcc/material/Button";
import { Array, Redacted, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { languages } from "#components/Profile";
import { Badge, Facts, Moment } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { UserId } from "#domain/Ids";
import { HeardPin, PinVerdict, UserEdit } from "#domain/Users";

import { commands, queries } from "../../Client.ts";
import { CustomerLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class GetUser extends UiHttpApi.QueryService<GetUser>()("staff/GetUser", {
  ...queries,
  group: "users",
  endpoint: "get",
}) {}
class EditUser extends UiHttpApi.CommandService<EditUser>()("staff/EditUser", {
  ...commands,
  group: "users",
  endpoint: "edit",
}) {}
class SendReset extends UiHttpApi.CommandService<SendReset>()("staff/SendUserReset", {
  ...commands,
  group: "users",
  endpoint: "sendReset",
}) {}
class RemoveSteps extends UiHttpApi.CommandService<RemoveSteps>()("staff/RemoveStepsOfUser", {
  ...commands,
  group: "users",
  endpoint: "removeSecondSteps",
}) {}
class RemoveUser extends UiHttpApi.CommandService<RemoveUser>()("staff/RemoveUser", {
  ...commands,
  group: "users",
  endpoint: "remove",
  // The page about the person is about nobody then.
  invalidates: () => [],
}) {}

const args = (id: UserId) => ({ params: { id } });
const ResetButton = Action.make("ResetButton", UserId, { command: SendReset, needs: "customers.access", args });
const RemoveStepsButton = Action.make("RemoveStepsButton", UserId, {
  command: RemoveSteps,
  needs: "customers.access",
  args,
});
const RemoveButton = Action.make("RemoveButton", UserId, { command: RemoveUser, needs: "customers.delete", args });

const EditForm = Form.about("EditForm", UserId, {
  input: UserEdit,
  command: EditUser,
  needs: "customers.access",
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(UserEdit);

class ComparePin extends UiHttpApi.CommandService<ComparePin>()("staff/ComparePin", {
  ...commands,
  group: "users",
  endpoint: "comparePhonePin",
}) {}
const PinForm = Form.about("PinForm", UserId, {
  input: HeardPin,
  command: ComparePin,
  needs: "customers.access",
  args: (payload, id) => ({ params: { id }, payload }),
  isOnceOnly: true,
});

const Message = UiSchema.TaggedEnum({ Removed: {}, PinCompared: PinVerdict.fields });

const { Users: list } = Router.navigable(StaffRoute);

export const User = Html.component({
  name: "User",
  props: Schema.Struct({ route: StaffRoute.subset(["User"]) }),
  model: Schema.Struct({ isPinRight: Schema.NullOr(Schema.Boolean) }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { user: { query: GetUser, args: ({ props }) => ({ params: props.route.params }) } },
})
  .make({
    init: () => ({ isPinRight: null }),
    update: {
      Removed: ($) => $.run(list.replace().pipe(Command.asNoop)),
      PinCompared: ($, { isRight }) => $.set({ isPinRight: isRight }),
    },
    view: (h, { isPinRight }) => {
      const { texts, visit, words } = h.reads;
      const { common, entrance } = words.messages;
      const { access, fields, people: own } = texts.customers;
      return LoadedPage(h, words, h.queries.user, (user) => {
        const { accounts, hasPassword, id, isTwoStep, name } = user;
        return Page(h, {
          props: { title: name },
          view: (page) =>
            h.section.class("stack-l stack").children(
              page.title(h.h1),
              Facts(h, [
                [
                  entrance.signIn.email,
                  h.div
                    .class("row")
                    .children(
                      user.email,
                      user.isVerified ? Badge(h, "good", own.verified) : Badge(h, "warn", own.unverified),
                    ),
                ],
                [own.twoStep, isTwoStep ? Badge(h, "good", own.on) : Badge(h, "quiet", own.off)],
                [
                  own.signInWith,
                  Array.isReadonlyArrayEmpty(user.signInWith) ? null : words.format.list(user.signInWith),
                ],
                [own.since, Moment(h, words, user.createdAt)],
                [fields.lastLogin, user.lastLoginAt === null ? fields.never : Moment(h, words, user.lastLoginAt)],
                [own.lastLoginIp, user.lastLoginIp],
              ]),
              h.section.class("stack").children(
                h.h2(own.accounts),
                Table(h, words, {
                  rows: accounts,
                  key: (account) => account.id,
                  empty: own.none,
                  columns: [
                    {
                      name: fields.name,
                      cell: ({ company, ...account }) =>
                        h.div(
                          CustomerLink(h, words, visit, { ...account, group: null }),
                          company !== "" && h.div.class("small faint").children(company),
                        ),
                    },
                    { name: own.role, cell: ({ isOwner }) => (isOwner ? own.owner : own.contact) },
                  ],
                }),
              ),
              h.section.class("stack").children(
                h.h2(access.title),
                h.p(isTwoStep ? access.both : hasPassword ? access.password : access.noPassword),
                h.div.class("row").children(
                  ResetButton(h, { props: { subject: id, label: access.sendReset, success: access.resetSent } }),
                  isTwoStep &&
                    RemoveStepsButton(h, {
                      props: {
                        subject: id,
                        label: access.removeSteps,
                        look: "bad",
                        doubt: {
                          question: access.removeStepsQuestion(name),
                          consequence: access.removeStepsConsequence,
                        },
                      },
                    }),
                  visit.sees("Activities") &&
                    LinkButton(h, {
                      label: own.activities,
                      icon: "history",
                      color: "outlined",
                      href: StaffRoute.Activities.href({ search: { userId: id } }),
                    }),
                ),
              ),
              visit.site.phonePin &&
                h.section.class("narrow stack").children(
                  h.h2(own.pin.title),
                  h.p(own.pin.intro),
                  isPinRight !== null &&
                    h.p
                      .class(isPinRight ? "notice notice-good" : "notice notice-bad")
                      .attr("role", "status")
                      .children(isPinRight ? own.pin.right : own.pin.wrong),
                  PinForm(h, {
                    props: { subject: id, initial: { pin: Redacted.make("") } },
                    onEmit: { Sent: ({ result }) => Message.PinCompared(result) },
                    view: (form) => {
                      const parts = Fields.of(h, words, form);
                      return parts.form(
                        parts.password(parts.cell("pin"), { label: own.pin.heard, autocomplete: "off" }),
                        parts.submit(own.pin.compare),
                      );
                    },
                  }),
                ),
              h.section.class("narrow stack").children(
                h.h2(own.details),
                EditForm(h, {
                  props: { subject: id, initial: filled(user) },
                  view: (form) => {
                    const parts = Fields.of(h, words, form);
                    return parts.form(
                      parts.text(parts.cell("name"), { label: fields.name }),
                      parts.text(parts.cell("email"), {
                        label: entrance.signIn.email,
                        hint: own.emailHint,
                        type: "email",
                      }),
                      parts.select(parts.cell("language"), {
                        label: fields.language,
                        hint: own.languageHint,
                        options: languages,
                      }),
                      parts.submit(common.save),
                    );
                  },
                }),
              ),
              Array.isReadonlyArrayEmpty(accounts) &&
                RemoveButton(h, {
                  props: {
                    subject: id,
                    label: own.remove,
                    look: "bad",
                    doubt: { question: own.question(name), consequence: own.consequence },
                  },
                  onEmit: { Done: () => Message.Removed() },
                }),
            ),
        });
      });
    },
  })
  .pipe(
    Component.provide([
      GetUser.layer,
      EditUser.layer,
      SendReset.layer,
      RemoveSteps.layer,
      RemoveUser.layer,
      ComparePin.layer,
    ]),
  );
