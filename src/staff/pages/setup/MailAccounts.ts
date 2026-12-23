import { Icon } from "@nmnmcc/material/Icon";
import { Array, Option, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Heading } from "#components/Editing";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Empty } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { ListDepartments } from "../support/Desk.ts";
import { AccountState, serviceLabel } from "./MailAccountForm.ts";

class ListMailAccounts extends UiHttpApi.QueryService<ListMailAccounts>()("staff/ListMailAccounts", {
  ...queries,
  group: "setup",
  endpoint: "mailAccounts",
}) {}

/** The accounts through which mails come and go. */
export const MailAccounts = Html.component({
  name: "MailAccounts",
  props: Schema.Struct({ route: StaffRoute.subset(["MailAccounts"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    accounts: { query: ListMailAccounts, args: () => ({}) },
    departments: { query: ListDepartments, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { setup, titles } = texts;
      const own = setup.mailAccounts;
      const add = { label: titles.NewMailAccount, href: StaffRoute.NewMailAccount.href() };
      return Page(h, {
        props: { title: titles.MailAccounts },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Heading(h, page.title(h.h1), add, setup.hub.about.MailAccounts),
            Loaded(h, words, h.queries.accounts, (accounts) =>
              Loaded(h, words, h.queries.departments, (departments) =>
                Array.isReadonlyArrayEmpty(accounts)
                  ? Empty(h, { icon: "alternate_email", text: own.empty, add })
                  : h.div.class("stack").children(
                      !Array.some(accounts, ({ sends }) => sends) &&
                        h.p
                          .class("notice row")
                          .children(
                            Icon(h, "outgoing_mail"),
                            h.span(own.sendsNowhere),
                            h.a
                              .attr("href", StaffRoute.Settings.href({ params: { section: "mails" } }))
                              .children(setup.sending.title),
                          ),
                      Table(h, words, {
                        rows: accounts,
                        key: ({ id }) => id,
                        empty: { add },
                        columns: [
                          {
                            name: own.address,
                            cell: ({ address, id }) =>
                              h.a.attr("href", StaffRoute.MailAccount.href({ params: { id } })).children(address),
                          },
                          { name: own.service, cell: ({ service }) => serviceLabel(texts, service._tag) },
                          {
                            name: own.does,
                            cell: ({ departmentId, sends }) => {
                              const department = Option.map(
                                Array.findFirst(departments, ({ id }) => id === departmentId),
                                ({ name }) => own.readsFor(words.translate(name)),
                              );
                              const all = [...(sends ? [own.sendsAll] : []), ...Option.toArray(department)];
                              return Array.isReadonlyArrayEmpty(all)
                                ? h.span.class("faint").children(own.doesNothing)
                                : h.div.children(...Array.map(all, (does) => h.div.key(does).children(does)));
                            },
                          },
                          { name: setup.state, cell: (account) => AccountState(h, texts, account) },
                        ],
                      }),
                    ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListMailAccounts.layer, ListDepartments.layer]));
