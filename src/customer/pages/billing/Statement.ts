/** The statement of the account for some days: what was owed, what changed it, and what is owed now. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { SpanViews } from "#components/SpanViews";
import { StatementTable } from "#components/Statement";
import { Words } from "#components/Words";
import { addressIn } from "#domain/Site";
import { spanOf } from "#domain/Spans";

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
      const span = spanOf(search, words.today);
      return Page(h, {
        props: { title: texts.titles.Statement, isPrivate: true },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, {
              title: page.title(h.h1),
              about: words.format.span(span),
              actions: [
                LinkButton(h, {
                  label: texts.billing.statement.download,
                  icon: "download",
                  href: addressIn(visit.site, addresses.statements.document({ query: search })),
                }).attrs({ rel: "external", download: "" }),
              ],
            }),
            InvoiceViews(h, texts, "Statement"),
            SpanViews(h, { props: { span, from: search.from, until: search.until, today: words.today } }),
            Loaded(h, words, h.queries.statement, (statement) =>
              StatementTable(h, words, statement, (id) => CustomerRoute.Invoice.href({ params: { id } })),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(GetStatement.layer));
