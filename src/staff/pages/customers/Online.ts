/** The customers who are there now, the latest first. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Moment } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";

import { queries } from "../../Client.ts";
import { CustomerLink } from "../../Links.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

export class ListOnline extends UiHttpApi.QueryService<ListOnline>()("staff/ListOnlineCustomers", {
  ...queries,
  group: "overview",
  endpoint: "onlineCustomers",
}) {}

export const Online = Html.component({
  name: "Online",
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { online: { query: ListOnline, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { online: own } = texts.overview;
      return Loaded(h, words, h.queries.online, ({ latest }) =>
        Table(h, words, {
          rows: latest,
          key: ({ customer }) => customer.id,
          empty: { text: own.nobody, add: null },
          columns: [
            { name: texts.titles.Customer, cell: ({ customer }) => CustomerLink(h, words, visit, customer) },
            { name: own.seen, cell: ({ seenAt }) => Moment(h, words, seenAt) },
          ],
        }),
      );
    },
  })
  .pipe(Component.provide(ListOnline.layer));
