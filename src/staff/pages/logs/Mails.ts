/** Every mail that was sent, and those that could not be. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Pager } from "#components/Show";
import { nextOf } from "#components/Table";
import { Words } from "#components/Words";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { MailTable } from "./MailParts.ts";

class ListMails extends UiHttpApi.QueryService<ListMails>()("staff/ListMails", {
  ...queries,
  group: "mailLog",
  endpoint: "list",
}) {}

export const Mails = Html.component({
  name: "Mails",
  props: Schema.Struct({ route: StaffRoute.subset(["Mails"]) }),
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
      return Page(h, {
        props: { title: texts.titles.Mails },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            h.p(texts.logs.mails.intro),
            Loaded(h, words, h.queries.mails, (mails) =>
              h.div.class("stack").children(
                MailTable(h, h.reads, mails.entries, ({ id }) => StaffRoute.Mail.href({ params: { id } })),
                Pager(h, words, h.props.route.search.before, nextOf(mails), (search) =>
                  StaffRoute.Mails.href({ search }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ListMails.layer));
