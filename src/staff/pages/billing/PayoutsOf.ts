/** What a customer wanted to have sent to a bank account, beside what it was taken from. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Part } from "#components/Record";
import { Moment } from "#components/Show";
import { PayoutBadge } from "#components/Status";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { CustomerId } from "#domain/Ids";
import { endingOf, PayoutSource, stateOf } from "#domain/Payouts";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class ListPayoutRequests extends UiHttpApi.QueryService<ListPayoutRequests>()("staff/ListPayoutRequests", {
  ...queries,
  group: "staffBilling",
  endpoint: "payoutRequests",
}) {}

/** The latest of them, or nothing at all if there never was one. */
export const PayoutsOf = Html.component({
  name: "PayoutsOf",
  props: Schema.Struct({ customerId: CustomerId, source: PayoutSource }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { requests: { query: ListPayoutRequests, args: ({ props }) => ({ query: props }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { format, messages } = words;
      const { document } = messages;
      const { payouts: own } = texts.billing;
      return Loaded(h, words, h.queries.requests, ({ entries }) =>
        Array.isReadonlyArrayEmpty(entries)
          ? h.div
          : Part(
              h,
              { title: own.list },
              Table(h, words, {
                rows: entries,
                key: ({ id }) => id,
                empty: { add: null },
                columns: [
                  {
                    name: own.asked,
                    cell: ({ createdAt, id }) =>
                      h.a
                        .attr("href", StaffRoute.PayoutRequest.href({ params: { id } }))
                        .children(Moment(h, words, createdAt)),
                  },
                  {
                    name: own.account,
                    cell: ({ account }) => {
                      const { ending, holder } = endingOf(account);
                      return `${holder} ${ending}`;
                    },
                  },
                  { name: own.state, cell: (request) => PayoutBadge(h, words, stateOf(request)) },
                  { name: document.amount, isNumber: true, cell: ({ amount }) => format.money(amount) },
                ],
              }),
            ),
      );
    },
  })
  .pipe(Component.provide(ListPayoutRequests.layer));
