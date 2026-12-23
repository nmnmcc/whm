/** Payments that customers dispute at their bank or at the payment provider, the newest first. */
import { Array, Schema, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterChoice } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Status, Moment, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { DisputeState } from "#domain/Disputes";
import { moduleName } from "#localization/Cells";

import { queries } from "../../Client.ts";
import { CustomerLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Selection } from "../../Selection.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class ListDisputes extends UiHttpApi.QueryService<ListDisputes>()("staff/ListDisputes", {
  ...queries,
  group: "staffBilling",
  endpoint: "disputes",
}) {}

/** How much a state asks for attention. */
export const lookOf = { answer: "bad", waits: "warn", won: "good", lost: "quiet" } as const;

export const Disputes = Html.component({
  name: "Disputes",
  props: Schema.Struct({ route: StaffRoute.subset(["Disputes"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { disputes: { query: ListDisputes, args: ({ props: { route } }) => ({ query: route.search }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { document, vocabulary } = messages;
      const { billing, titles } = texts;
      const own = billing.disputes;
      const { search } = h.props.route;

      return Page(h, {
        props: { title: titles.Disputes },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            Filter(
              h,
              FilterChoice({
                label: own.state,
                name: "state",
                value: search.state,
                options: Array.map(DisputeState.literals, (value) => ({
                  value,
                  label: vocabulary.disputeState[value],
                })),
              }),
            ),
            Selection(h, texts, [search.customerId, search.invoiceId], StaffRoute.Disputes.href()),
            Loaded(h, words, h.queries.disputes, (disputes) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: disputes.entries,
                  key: ({ id }) => id,
                  empty: { text: own.none, add: null },
                  columns: [
                    {
                      name: own.opened,
                      cell: ({ createdAt, id }) =>
                        h.a
                          .attr("href", StaffRoute.Dispute.href({ params: { id } }))
                          .children(Moment(h, words, createdAt)),
                    },
                    { name: titles.Customer, cell: ({ customer }) => CustomerLink(h, words, visit, customer) },
                    { name: billing.money.processor, cell: ({ gateway }) => moduleName(gateway, words.naming) },
                    { name: own.reason, cell: ({ reason }) => reason },
                    {
                      name: own.state,
                      cell: ({ dueBy, state }) =>
                        h.div
                          .class("row")
                          .children(
                            Status(h, lookOf[state], vocabulary.disputeState[state]),
                            dueBy !== null && h.span.class("faint small").children(own.until(format.instant(dueBy))),
                          ),
                    },
                    { name: document.amount, isNumber: true, cell: ({ amount }) => format.money(amount) },
                  ],
                }),
                Pager(h, words, search.before, nextOf(disputes), (more) =>
                  StaffRoute.Disputes.href({ search: { ...Struct.omit(search, ["before"]), ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ListDisputes.layer));
