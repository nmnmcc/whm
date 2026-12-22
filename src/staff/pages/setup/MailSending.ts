/** The way that the mails of wsctl take, whether they get away on it, and the switch that stops them all. */
import { Icon } from "@nmnmcc/material/Icon";
import { List, ListIcon, ListItem, ListItemLabel, ListItemLink } from "@nmnmcc/material/List";
import { Switch } from "@nmnmcc/material/Switch";
import { Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import * as Action from "#components/Action";
import { explain, Failure } from "#components/Failure";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Rights } from "#components/Rights";
import { told } from "#components/Submission";
import { undoable, undone } from "#components/Undo";
import { Words } from "#components/Words";
import { MailWay } from "#domain/MailAccounts";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { serviceLabel } from "./MailAccountForm.ts";

export class GetMailSending extends UiHttpApi.QueryService<GetMailSending>()("staff/GetMailSending", {
  ...queries,
  group: "setup",
  endpoint: "mailSending",
}) {}
class SwitchMails extends UiHttpApi.CommandService<SwitchMails>()("staff/SwitchMails", {
  ...commands,
  group: "setup",
  endpoint: "switchMails",
}) {}
class TestMails extends UiHttpApi.CommandService<TestMails>()("staff/TestMails", {
  ...commands,
  group: "setup",
  endpoint: "testMails",
  invalidates: () => [],
}) {}

const TestButton = Action.make("TestButton", Schema.Null, { command: TestMails, args: () => ({}) });

const Message = UiSchema.TaggedEnum({
  Switched: { on: Schema.Boolean },
  Done: { on: Schema.Boolean, isBack: Schema.Boolean },
  Failed: { failure: Failure },
  TookBack: {},
  /** How it stands has come from the server anew. */
  Loaded: {},
});

/** Stops all mails or lets them go out. It acts at once, and can be taken back. */
const MailSwitch = Html.component({
  name: "MailSwitch",
  props: Schema.Struct({ on: Schema.Boolean }),
  model: Schema.Struct({
    /** What was switched, until the server has it. */
    wished: Schema.NullOr(Schema.Boolean),
    underway: Schema.Int,
  }),
  message: Message,
  reads: { words: Words, texts: Texts, rights: Rights },
})
  .make({
    init: () => ({ wished: null, underway: 0 }),
    onPropsChange: ({ on }, before) => (on === before.on ? undefined : Message.Loaded()),
    update: ($, message) => {
      const { model } = $;
      const { texts, words } = $.reads;
      const { sending } = texts.setup;
      const turn = (on: boolean, isBack: boolean) =>
        $.set({ wished: on, underway: model.underway + 1 }).run(
          SwitchMails.make({ payload: { on } }).pipe(
            Command.match({
              onSuccess: () => Message.Done({ on, isBack }),
              onFailure: (failure) => Message.Failed({ failure }),
            }),
          ),
        );
      const underway = model.underway - 1;
      return Message.match(message, {
        Switched: ({ on }) => turn(on, false),
        Done: ({ isBack, on }) =>
          $.set({ ...model, underway }).send(
            ToastProvider,
            isBack
              ? told(words.messages.common.undone)
              : undoable(words, "mails", on ? sending.resumed : sending.stopped),
          ),
        Failed: ({ failure }) => $.set({ wished: null, underway }).send(ToastProvider, told(explain(failure, words))),
        TookBack: () => turn(!(model.wished ?? $.props.on), true),
        Loaded: () => (model.underway === 0 ? { ...model, wished: null } : model),
      });
    },
    subscriptions: () => [undone("mails", () => Message.TookBack())],
    view: (h, { wished }) => {
      const { rights, texts } = h.reads;
      const { sending } = texts.setup;
      return ListItemLabel(h, {
        headline: sending.label,
        supportingText: sending.hint,
        leading: [ListIcon(h, "pause_circle")],
        trailing: [
          Switch(h, {
            checked: wished ?? h.props.on,
            ariaLabel: sending.label,
            // Whoever may not change it sees how it stands all the same.
            readOnly: !rights.may("settings.change"),
            onToggle: (on) => Message.Switched({ on }),
          }),
        ],
      });
    },
  })
  .pipe(Component.provide(SwitchMails.layer));

export const MailSending = Html.component({
  name: "MailSending",
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { sending: { query: GetMailSending, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { health, setup } = texts;
      const { sending: own, mailAccounts } = setup;
      return h.section.class("card stack").children(
        h.h2(own.title),
        Loaded(h, words, h.queries.sending, ({ failed, on, sentAt, way }) => {
          const failures = failed === 0 ? own.noneFailed : health.health.MailsNotSent(words.format.count(failed));
          const history = {
            headline: sentAt === null ? own.never : own.sentAt(words.format.instant(sentAt)),
            supportingText: failures,
            leading: [ListIcon(h, failed === 0 ? "history" : "error")],
          };
          return h.div.class("stack").children(
            MailWay.match(way, {
              Account: ({ address, id, isOpen }) =>
                !isOpen &&
                h.div
                  .class("notice notice-warn stack")
                  .children(
                    h.p.class("with-icon").children(Icon(h, "key"), h.strong(mailAccounts.waits)),
                    h.p(mailAccounts.consentWaits),
                    h.p(h.a.attr("href", StaffRoute.MailAccount.href({ params: { id } })).children(address)),
                  ),
              Server: () => null,
              Nowhere: () => h.p.class("notice notice-warn").children(health.health.MailsOnlyLogged),
            }),
            List(h, { label: own.title, variant: "segmented" }).children(
              MailWay.match(way, {
                Account: ({ address, service }) =>
                  ListItem(h, {
                    headline: own.from(address),
                    supportingText: serviceLabel(texts, service),
                    leading: [ListIcon(h, "outgoing_mail")],
                  }),
                Server: ({ address, from }) =>
                  ListItem(h, {
                    headline: own.from(from),
                    supportingText: own.through(address),
                    leading: [ListIcon(h, "outgoing_mail")],
                  }),
                Nowhere: () => null,
              }),
              // What is only logged counts as sent, but nobody has got it.
              way._tag === "Nowhere"
                ? null
                : failed > 0 && visit.sees("Mails")
                  ? ListItemLink(h, { ...history, href: StaffRoute.Mails.href({ search: { state: "failed" } }) })
                  : ListItem(h, history),
              MailSwitch(h, { props: { on } }),
            ),
            h.div.class("row").children(
              way._tag !== "Nowhere" &&
                TestButton(h, { props: { subject: null, label: own.test, success: own.tested } }),
              Opening(h, {
                props:
                  way._tag === "Nowhere"
                    ? {
                        label: texts.titles.NewMailAccount,
                        href: StaffRoute.NewMailAccount.href(),
                        look: "primary",
                        needs: "all",
                      }
                    : { label: own.other, href: StaffRoute.MailAccounts.href() },
              }),
            ),
          );
        }),
      );
    },
  })
  .pipe(Component.provide([GetMailSending.layer, TestMails.layer]));
