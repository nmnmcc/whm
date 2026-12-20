import { Array, Option, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Heading } from "#components/Editing";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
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
      return Page(h, {
        props: { title: titles.MailAccounts },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), { label: titles.NewMailAccount, href: StaffRoute.NewMailAccount.href() }),
            h.p(own.intro),
            Loaded(h, words, h.queries.accounts, (accounts) =>
              Loaded(h, words, h.queries.departments, (departments) =>
                Table(h, words, {
                  rows: accounts,
                  key: ({ id }) => id,
                  empty: own.empty,
                  columns: [
                    {
                      name: own.address,
                      cell: ({ address, id }) =>
                        h.a.attr("href", StaffRoute.MailAccount.href({ params: { id } })).children(address),
                    },
                    { name: own.service, cell: ({ service }) => serviceLabel(texts, service._tag) },
                    {
                      name: own.department,
                      cell: ({ departmentId }) =>
                        Option.getOrNull(
                          Option.map(
                            Array.findFirst(departments, ({ id }) => id === departmentId),
                            ({ name }) => words.translate(name),
                          ),
                        ),
                    },
                    { name: own.sends, cell: ({ sends }) => (sends ? words.messages.common.yes : null) },
                    { name: setup.state, cell: (account) => AccountState(h, texts, account) },
                  ],
                }),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListMailAccounts.layer, ListDepartments.layer]));
