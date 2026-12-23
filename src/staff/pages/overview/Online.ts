/** Who is here: customers who use the pages at the moment, and colleagues. */
import { Array, Schema } from "effect";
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

class ListOnlineCustomers extends UiHttpApi.QueryService<ListOnlineCustomers>()("staff/ListOnlineCustomers", {
  ...queries,
  group: "overview",
  endpoint: "onlineCustomers",
}) {}
class ListOnlineStaff extends UiHttpApi.QueryService<ListOnlineStaff>()("staff/ListOnlineStaff", {
  ...queries,
  group: "overview",
  endpoint: "onlineStaff",
}) {}

export const CustomersOnline = Html.component({
  name: "CustomersOnline",
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { online: { query: ListOnlineCustomers, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const own = texts.overview;
      return Loaded(h, words, h.queries.online, ({ count, latest }) =>
        h.div.class("stack").children(
          count > 0 && h.p(own.lastMinutes(words.format.number(count))),
          Table(h, words, {
            rows: latest,
            key: ({ customer }) => customer.id,
            empty: { text: own.nobody, add: null },
            columns: [
              { name: texts.customers.fields.name, cell: ({ customer }) => CustomerLink(h, words, visit, customer) },
              { name: own.seen, cell: ({ seenAt }) => Moment(h, words, seenAt), needsName: true },
            ],
          }),
        ),
      );
    },
  })
  .pipe(Component.provide(ListOnlineCustomers.layer));

export const StaffOnline = Html.component({
  name: "StaffOnline",
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words },
  queries: { online: { query: ListOnlineStaff, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { words } = h.reads;
      return Loaded(h, words, h.queries.online, (online) =>
        h.ul.children(...Array.map(online, ({ id, name }) => h.li.key(id).children(name))),
      );
    },
  })
  .pipe(Component.provide(ListOnlineStaff.layer));
