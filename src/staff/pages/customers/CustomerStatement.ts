/** The statement of a customer's account for some days, to read, to keep, and to send to them. */
import { LinkButton } from "@nmnmcc/material/Button";
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Loaded } from "#components/Loaded";
import { SpanChips } from "#components/SpanChips";
import { StatementTable } from "#components/Statement";
import { Words } from "#components/Words";
import { CustomerId } from "#domain/Ids";
import { addressIn } from "#domain/Site";
import { Span, spanOf } from "#domain/Spans";

import { addresses, commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { CustomerPage, GetCustomer } from "./Frame.ts";

class GetStatement extends UiHttpApi.QueryService<GetStatement>()("staff/GetStatement", {
  ...queries,
  group: "staffStatements",
  endpoint: "get",
}) {}
class SendStatement extends UiHttpApi.CommandService<SendStatement>()("staff/SendStatement", {
  ...commands,
  group: "staffStatements",
  endpoint: "send",
}) {}

const SendButton = Action.make("SendStatementButton", Schema.Struct({ id: CustomerId, span: Span }), {
  command: SendStatement,
  args: ({ id, span }) => ({ params: { id }, payload: span }),
});

export const CustomerStatement = Html.component({
  name: "CustomerStatement",
  props: Schema.Struct({ route: StaffRoute.subset(["CustomerStatement"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    customer: { query: GetCustomer, args: ({ props }) => ({ params: props.route.params }) },
    statement: {
      query: GetStatement,
      args: ({ props: { route } }) => ({ params: route.params, query: route.search }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { statement: own } = texts.customers;
      const { params, search } = h.props.route;
      const span = spanOf(search, words.today);
      return CustomerPage(h, h.reads, h.queries.customer, "CustomerStatement", ({ id }) =>
        h.div.class("stack stack-l").children(
          h.div.class("stack stack-s").children(
            h.div.class("row-apart").children(
              h.p.class("faint").children(words.format.span(span)),
              h.div.class("row").children(
                LinkButton(h, {
                  label: own.download,
                  icon: "download",
                  color: "outlined",
                  href: addressIn(visit.site, addresses.staffStatements.document({ params, query: search })),
                }).attrs({ rel: "external", download: "" }),
                SendButton(h, {
                  props: { subject: { id, span }, label: own.send, look: "primary", success: own.sent },
                }),
              ),
            ),
            SpanChips(h, { props: { span, from: search.from, until: search.until, today: words.today } }),
          ),
          Loaded(h, words, h.queries.statement, (statement) =>
            StatementTable(h, words, statement, (invoice) => StaffRoute.Invoice.href({ params: { id: invoice } })),
          ),
        ),
      );
    },
  })
  .pipe(Component.provide([GetCustomer.layer, GetStatement.layer, SendStatement.layer]));
