/** Every mail that people wrote to the departments, also those that became no ticket. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterChoice, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Moment, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { MailOutcome } from "#domain/Vocabulary";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { OutcomeBadge, senderIn, subjectIn } from "./IncomingParts.ts";

class ListIncoming extends UiHttpApi.QueryService<ListIncoming>()("staff/ListIncomingMails", {
  ...queries,
  group: "mailLog",
  endpoint: "incoming",
}) {}

export const IncomingMails = Html.component({
  name: "IncomingMails",
  props: Schema.Struct({ route: StaffRoute.subset(["IncomingMails"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { mails: { query: ListIncoming, args: ({ props }) => ({ query: props.route.search }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { incoming: own, mails: alike } = texts.logs;
      const { before, ...filter } = h.props.route.search;
      return Page(h, {
        props: { title: texts.titles.IncomingMails },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            h.p(own.intro),
            Filter(
              h,
              words,
              StaffRoute.IncomingMails.href(),
              FilterText(h, { label: own.search, name: "search", value: filter.search }),
              FilterChoice(h, words, {
                label: alike.state,
                name: "outcome",
                value: filter.outcome,
                options: Array.map(MailOutcome.literals, (value) => ({ value, label: own.outcomes[value] })),
              }),
            ),
            Loaded(h, words, h.queries.mails, (mails) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: mails.entries,
                  key: ({ id }) => id,
                  columns: [
                    {
                      name: alike.subject,
                      cell: (mail) =>
                        h.a
                          .attr("href", StaffRoute.IncomingMail.href({ params: { id: mail.id } }))
                          .children(subjectIn(texts, mail)),
                    },
                    { name: own.from, cell: (mail) => senderIn(texts, mail) },
                    { name: alike.date, cell: ({ createdAt }) => Moment(h, words, createdAt) },
                    { name: alike.state, cell: ({ outcome }) => OutcomeBadge(h, texts, outcome) },
                  ],
                }),
                Pager(h, words, before, nextOf(mails), (more) =>
                  StaffRoute.IncomingMails.href({ search: { ...filter, ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ListIncoming.layer));
