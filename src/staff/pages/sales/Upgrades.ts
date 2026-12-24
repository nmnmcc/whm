/** The changes of services to other products or cycles, done or waiting for a payment. */
import { Schema, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Status, Moment, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";

import { queries } from "../../Client.ts";
import { CustomerLink, InvoiceLink, ServiceLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Selection } from "../../Selection.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Recurring } from "./Recurring.ts";

class ListUpgrades extends UiHttpApi.QueryService<ListUpgrades>()("staff/ListUpgrades", {
  ...queries,
  group: "staffServices",
  endpoint: "upgrades",
}) {}

export const Upgrades = Html.component({
  name: "Upgrades",
  props: Schema.Struct({ route: StaffRoute.subset(["Upgrades"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { upgrades: { query: ListUpgrades, args: ({ props: { route } }) => ({ query: route.search }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages, translate } = words;
      const { sales, titles } = texts;
      const own = sales.upgrades;
      const { search } = h.props.route;

      return Page(h, {
        props: { title: titles.Upgrades },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, { title: page.title(h.h1) }),
            Selection(h, texts, [search.customerId, search.serviceId], StaffRoute.Upgrades.href()),
            Loaded(h, words, h.queries.upgrades, (upgrades) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: upgrades.entries,
                  key: ({ id }) => id,
                  empty: { add: null },
                  columns: [
                    { name: titles.Service, cell: ({ service }) => ServiceLink(h, words, visit, service) },
                    { name: own.to, cell: ({ product }) => translate(product.name) },
                    {
                      name: sales.state,
                      cell: ({ appliedOn, startsOn, withdrawnOn }) =>
                        appliedOn !== null
                          ? Status(h, "good", own.applied)
                          : withdrawnOn !== null
                            ? Status(h, "quiet", own.withdrawn)
                            : startsOn !== null
                              ? Status(h, "info", sales.change.renewal(format.day(startsOn)))
                              : Status(h, "warn", own.waiting),
                    },
                    { name: titles.Customer, cell: ({ customer }) => CustomerLink(h, words, visit, customer) },
                    { name: sales.orderedOn, cell: ({ createdAt }) => Moment(h, words, createdAt) },
                    {
                      name: titles.Invoice,
                      cell: ({ invoice }) => (invoice === null ? null : InvoiceLink(h, words, visit, invoice)),
                    },
                    {
                      name: sales.price,
                      isNumber: true,
                      cell: ({ cycle, recurring }) => Recurring(h, words, recurring, messages.vocabulary.cycle[cycle]),
                    },
                  ],
                }),
                Pager(h, words, search.before, nextOf(upgrades), (more) =>
                  StaffRoute.Upgrades.href({ search: { ...Struct.omit(search, ["before"]), ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ListUpgrades.layer));
