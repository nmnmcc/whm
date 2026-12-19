/** The mails that went to the people of the account. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Moment, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";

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
      const { route } = h.props;
      return Page(h, {
        props: { title: texts.titles.Mails },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            h.p(own.intro),
            Loaded(h, words, h.queries.mails, (mails) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: mails.entries,
                  key: ({ id }) => id,
                  columns: [
                    {
                      name: own.subject,
                      cell: ({ id, subject }) =>
                        h.a.attr("href", CustomerRoute.Mail.href({ params: { id } })).children(subject),
                    },
                    { name: own.to, cell: ({ recipient }) => recipient },
                    { name: own.date, cell: ({ createdAt }) => Moment(h, words, createdAt) },
                  ],
                }),
                Pager(h, words, route.search.before, nextOf(mails), (search) => CustomerRoute.Mails.href({ search })),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ListMails.layer));
