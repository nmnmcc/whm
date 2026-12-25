/** The accounts that someone gets into, to choose one or to leave it. */
import { Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LinkButton } from "#components/Button";
import { Heading } from "#components/Editing";
import { Leave, within } from "#components/Leave";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Status } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { CustomerId } from "#domain/Ids";

import { commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class ListAccounts extends UiHttpApi.QueryService<ListAccounts>()("customer/ListAccounts", {
  ...queries,
  group: "self",
  endpoint: "accounts",
}) {}
class ChooseAccount extends UiHttpApi.CommandService<ChooseAccount>()("customer/ChooseAccount", {
  ...commands,
  group: "self",
  endpoint: "choose",
}) {}
class LeaveAccount extends UiHttpApi.CommandService<LeaveAccount>()("customer/LeaveAccount", {
  ...commands,
  group: "self",
  endpoint: "leave",
}) {}

const args = (id: CustomerId) => ({ params: { id } });
const ChooseButton = Action.make("ChooseButton", CustomerId, { command: ChooseAccount, args });
const LeaveButton = Action.make("LeaveButton", CustomerId, { command: LeaveAccount, args });

const Message = UiSchema.TaggedEnum({ Chose: {}, Left: {} });

export const Accounts = Html.component({
  name: "Accounts",
  props: Schema.Struct({ route: CustomerRoute.subset(["Accounts"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { accounts: { query: ListAccounts, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: {
      Chose: ($) =>
        $.run(Leave.make({ to: within($.props.route.search.next, CustomerRoute.Home.href()) }).pipe(Command.asNoop)),
      // Whoever leaves the account in which they are is in none, which the whole page has to know.
      Left: ($) => $.run(Leave.make({ to: CustomerRoute.Accounts.href() }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { accounts: own, members } = texts.account;
      const { rights } = words.messages;
      const add =
        visit.site.registration === "closed" ? null : { label: own.add, href: CustomerRoute.NewAccount.href() };
      return Page(h, {
        props: { title: texts.titles.Accounts, isPrivate: true },
        view: (page) =>
          h.section.class("stack").children(
            add === null ? page.title(h.h1) : Heading(h, page.title(h.h1), add),
            Loaded(h, words, h.queries.accounts, (accounts) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: accounts,
                  key: ({ id }) => id,
                  empty: { text: own.none, add },
                  columns: [
                    {
                      name: own.name,
                      cell: ({ company, name }) =>
                        h.div(name, company !== "" && h.div.class("small faint").children(company)),
                    },
                    { name: rights.role, cell: ({ isOwner }) => (isOwner ? rights.owner : members.member) },
                    {
                      name: null,
                      cell: ({ id, isOwner, name, needsSecondStep }) =>
                        h.div.class("row").children(
                          visit.session?.id === id
                            ? Status(h, "good", own.isCurrent)
                            : needsSecondStep
                              ? LinkButton(h, {
                                  label: own.secondStep,
                                  href: CustomerRoute.Security.href(),
                                  look: "main",
                                })
                              : ChooseButton(h, {
                                  key: `choose ${id}`,
                                  props: { subject: id, label: own.choose, look: "main" },
                                  onEmit: { Done: () => Message.Chose() },
                                }),
                          !isOwner &&
                            LeaveButton(h, {
                              key: `leave ${id}`,
                              props: {
                                subject: id,
                                label: own.leave,
                                look: "text",
                                doubt: { question: own.question(name), consequence: own.consequence },
                              },
                              onEmit: { Done: () => Message.Left() },
                            }),
                        ),
                    },
                  ],
                }),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListAccounts.layer, ChooseAccount.layer, LeaveAccount.layer]));
