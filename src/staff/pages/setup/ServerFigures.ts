/** What the services on a server bring in, and which of them take the most of its storage. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Part } from "#components/Record";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { ServerId } from "#domain/Ids";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class GetServerServices extends UiHttpApi.QueryService<GetServerServices>()("staff/GetServerServices", {
  ...queries,
  group: "setup",
  endpoint: "serverServices",
}) {}
class GetServerStorage extends UiHttpApi.QueryService<GetServerStorage>()("staff/GetServerStorage", {
  ...queries,
  group: "setup",
  endpoint: "serverStorage",
}) {}

const Props = Schema.Struct({ id: ServerId });

export const ServerIncome = Html.component({
  name: "ServerIncome",
  props: Props,
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { services: { query: GetServerServices, args: ({ props: { id } }) => ({ params: { id } }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages, translate } = words;
      const own = texts.setup.servers;
      const { serviceStatus } = messages.vocabulary;
      return Part(
        h,
        {
          title: texts.titles.Services,
          more:
            visit.sees("Services") &&
            h.a.attr("href", StaffRoute.Services.href({ search: { serverId: h.props.id } })).children(own.all),
        },
        Loaded(h, words, h.queries.services, ({ income, products }) =>
          Table(h, words, {
            rows: products,
            key: ({ id, name }) => id ?? translate(name),
            empty: { add: null },
            columns: [
              {
                name: texts.titles.Product,
                cell: ({ id, name }) =>
                  id !== null && visit.sees("Product")
                    ? h.a.attr("href", StaffRoute.Product.href({ params: { id } })).children(translate(name))
                    : translate(name),
              },
              { name: serviceStatus.active, isNumber: true, cell: ({ running }) => format.number(running) },
              { name: serviceStatus.suspended, isNumber: true, cell: ({ suspended }) => format.number(suspended) },
              { name: serviceStatus.pending, isNumber: true, cell: ({ pending }) => format.number(pending) },
              { name: own.income, isNumber: true, cell: (product) => format.money(product.income) },
            ],
            sums: [{ label: messages.document.total, value: format.money(income), isTotal: true }],
          }),
        ),
      );
    },
  })
  .pipe(Component.provide(GetServerServices.layer));

export const ServerStorage = Html.component({
  name: "ServerStorage",
  props: Props,
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { fullest: { query: GetServerStorage, args: ({ props: { id } }) => ({ params: { id } }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, translate } = words;
      const own = texts.setup.servers;
      const size = (megabytes: number) => format.fileSize(megabytes * 2 ** 20);
      return Part(
        h,
        {
          title: own.storageUse,
          more: h.a.attr("href", StaffRoute.Report.href({ params: { name: "usage" } })).children(own.all),
        },
        Loaded(h, words, h.queries.fullest, (fullest) =>
          Table(h, words, {
            rows: fullest,
            key: ({ id }) => id,
            empty: { add: null },
            columns: [
              {
                name: texts.titles.Service,
                cell: ({ domain, id, product }) => {
                  const name = domain === null ? translate(product) : format.host(domain);
                  return visit.sees("Service")
                    ? h.a.attr("href", StaffRoute.Service.href({ params: { id } })).children(name)
                    : name;
                },
              },
              { name: texts.titles.Customer, cell: ({ customer }) => customer.name },
              { name: texts.titles.Product, cell: ({ product }) => translate(product) },
              {
                name: own.storageUsed,
                isNumber: true,
                cell: ({ limit, used }) => (limit === null ? size(used) : own.ofAll(size(used), size(limit))),
              },
              {
                name: own.share,
                isNumber: true,
                cell: ({ limit, used }) => (limit === null || limit === 0 ? "–" : format.share(used, limit)),
              },
            ],
          }),
        ),
      );
    },
  })
  .pipe(Component.provide(GetServerStorage.layer));
