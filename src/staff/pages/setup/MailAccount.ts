import { Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Leave } from "#components/Leave";
import { Loaded, LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Facts, Moment } from "#components/Show";
import { Words } from "#components/Words";
import { MailAccountId } from "#domain/Ids";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListDepartments } from "../support/Desk.ts";
import { AccountState, EditForm, EditMailAccount, filled, MailAccountInputs, serviceLabel } from "./MailAccountForm.ts";

class GetMailAccount extends UiHttpApi.QueryService<GetMailAccount>()("staff/GetMailAccount", {
  ...queries,
  group: "setup",
  endpoint: "mailAccount",
}) {}
class AskConsent extends UiHttpApi.CommandService<AskConsent>()("staff/AskConsent", {
  ...commands,
  group: "setup",
  endpoint: "askConsent",
  invalidates: () => [],
}) {}
class TestMailAccount extends UiHttpApi.CommandService<TestMailAccount>()("staff/TestMailAccount", {
  ...commands,
  group: "setup",
  endpoint: "testMailAccount",
}) {}
class RemoveMailAccount extends UiHttpApi.CommandService<RemoveMailAccount>()("staff/RemoveMailAccount", {
  ...commands,
  group: "setup",
  endpoint: "removeMailAccount",
}) {}

const args = (id: MailAccountId) => ({ params: { id } });
const ConsentButton = Action.make("ConsentButton", MailAccountId, { command: AskConsent, args });
const TestButton = Action.make("TestButton", MailAccountId, { command: TestMailAccount, args });
const RemoveButton = Action.make("RemoveButton", MailAccountId, { command: RemoveMailAccount, args });

const { MailAccounts: list } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Asked: { url: Schema.URLFromString }, Removed: {} });

export const MailAccount = Html.component({
  name: "MailAccount",
  props: Schema.Struct({ route: StaffRoute.subset(["MailAccount"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    account: { query: GetMailAccount, args: ({ props: { route } }) => ({ params: route.params }) },
    departments: { query: ListDepartments, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: {
      Asked: ($, { url }) => $.run(Leave.make({ to: url.href }).pipe(Command.asNoop)),
      Removed: ($) => $.run(list.push().pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { catalog, setup } = texts;
      const own = setup.mailAccounts;
      return LoadedPage(h, words, h.queries.account, (account) => {
        const { address, id, isOpen, readAt, service, trouble } = account;
        return Page(h, {
          props: { title: address },
          view: (page) =>
            h.section.class("stack").children(
              h.div.class("row").children(page.title(h.h1), AccountState(h, texts, account)),
              Facts(h, [
                [own.service, serviceLabel(texts, service._tag)],
                [own.readAt, readAt === null ? null : Moment(h, words, readAt)],
                [own.trouble, trouble],
              ]),
              !isOpen && h.p.class("notice").children(own.consentWaits),
              h.div.class("row").children(
                "clientId" in service &&
                  ConsentButton(h, {
                    props: { subject: id, label: own.consent },
                    onEmit: { Done: ({ result }) => Message.Asked({ url: result }) },
                  }),
                isOpen && TestButton(h, { props: { subject: id, label: setup.servers.test, success: own.works } }),
                RemoveButton(h, {
                  props: {
                    subject: id,
                    label: words.messages.common.remove,
                    look: "bad",
                    doubt: { question: catalog.question(address), consequence: catalog.consequence },
                  },
                  onEmit: { Done: () => Message.Removed() },
                }),
              ),
              Loaded(h, words, h.queries.departments, (departments) =>
                EditForm(h, {
                  props: { subject: id, initial: filled(account) },
                  view: (form) =>
                    MailAccountInputs(h, words, texts, form, { departments, isNew: false, site: visit.site }),
                }),
              ),
            ),
        });
      });
    },
  })
  .pipe(
    Component.provide([
      GetMailAccount.layer,
      ListDepartments.layer,
      AskConsent.layer,
      TestMailAccount.layer,
      RemoveMailAccount.layer,
      EditMailAccount.layer,
    ]),
  );
