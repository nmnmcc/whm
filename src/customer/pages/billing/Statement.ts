/** The statement of the account for some days: what was owed, what changed it, and what is owed now. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { DownloadButton } from "#components/Button";
import { Filter, FilterSpan } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { StatementTable } from "#components/Statement";
import { Words } from "#components/Words";

import { addresses, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { InvoiceViews } from "./InvoiceViews.ts";

class GetStatement extends UiHttpApi.QueryService<GetStatement>()("customer/GetStatement", {
  ...queries,
  group: "statements",
  endpoint: "get",
}) {}

export const Statement = Html.component({
  name: "Statement",
  props: Schema.Struct({ route: CustomerRoute.subset(["Statement"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { statement: { query: GetStatement, args: ({ props }) => ({ query: props.route.search }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { search } = h.props.route;
      return Page(h, {
        props: { title: texts.titles.Statement, isPrivate: true },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [
                DownloadButton(h, visit.site, { label: "PDF", path: addresses.statements.document({ query: search }) }),
                DownloadButton(h, visit.site, { label: "CSV", path: addresses.statements.file({ query: search }) }),
              ],
            }),
            InvoiceViews(h, texts, "Statement"),
            Filter(
              h,
              FilterSpan({
                label: words.messages.statement.period,
                from: { name: "from", value: search.from },
                until: { name: "until", value: search.until },
                none: "twelve_months",
              }),
            ),
            Loaded(h, words, h.queries.statement, (statement) =>
              StatementTable(h, words, statement, (id) => CustomerRoute.Invoice.href({ params: { id } })),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(GetStatement.layer));
