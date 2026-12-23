/** The mails that went to the people of the account. */
import { Array, Schema, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterChoice, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Cut, Moment, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { AccountMailKind } from "#domain/Vocabulary";

import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class ListMails extends UiHttpApi.QueryService<ListMails>()("customer/ListMails", {
  ...queries,
  group: "ownMails",
  endpoint: "list",
}) {}

export const Mails = Html.component({
  name: "Mails",
  props: Schema.Struct({ route: CustomerRoute.subset(["Mails"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { mails: { query: ListMails, args: ({ props }) => ({ query: props.route.search }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { mails: own } = texts.account;
      const { mailKind } = words.messages.vocabulary;
      const { search } = h.props.route;
      return Page(h, {
        props: { title: texts.titles.Mails },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, { title: page.title(h.h1), about: own.intro }),
            Filter(
              h,
              FilterText({ label: own.search, name: "search", value: search.search }),
              FilterChoice({
                label: own.kind,
                name: "kind",
                value: search.kind,
                options: Array.map(AccountMailKind.literals, (value) => ({ value, label: mailKind[value] })),
              }),
            ),
            Loaded(h, words, h.queries.mails, (mails) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: mails.entries,
                  key: ({ id }) => id,
                  empty: { add: null },
                  columns: [
                    {
                      name: own.subject,
                      cell: ({ id, recipients, subject }) =>
                        h.div(
                          h.a.attr("href", CustomerRoute.Mail.href({ params: { id } })).children(subject),
                          h.div.class("small faint").children(Cut(h, words.format.list(recipients))),
                        ),
                    },
                    { name: own.kind, cell: ({ kind }) => mailKind[kind] },
                    { name: own.date, cell: ({ createdAt }) => Moment(h, words, createdAt) },
                  ],
                }),
                Pager(h, words, search.before, nextOf(mails), (more) =>
                  CustomerRoute.Mails.href({ search: { ...Struct.omit(search, ["before"]), ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ListMails.layer));
