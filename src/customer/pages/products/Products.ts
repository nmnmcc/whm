/** All that the customer has and had in one list, or a part of it: websites, other services, and domains. */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { DownloadButton, LinkButton } from "#components/Button";
import { Filter, FilterChoice, FilterText } from "#components/Filter";
import { List } from "#components/List";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Several } from "#components/Several";
import { Day, Empty, Pager } from "#components/Show";
import { DomainBadge, ServiceBadge } from "#components/Status";
import { nextOf } from "#components/Table";
import { Views } from "#components/Views";
import { Words } from "#components/Words";
import { mayAccess } from "#domain/Access";
import { type OwnProduct, type OwnProductPart, OwnRenewal, soonDays } from "#domain/OwnProducts";
import { counted } from "#localization/Counted";

import { addresses, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { OfferedDomains } from "../domains/OfferedDomains.ts";
import { nameOf } from "../renewals/Name.ts";
import { Prices, spaceIn } from "./Cells.ts";
import { filterAt, listAt, ListRoute, narrowingOf, partAt } from "./Lists.ts";
import { OwnDeeds } from "./OwnDeeds.ts";
import { renewalOf } from "./Renewal.ts";

class ListProducts extends UiHttpApi.QueryService<ListProducts>()("customer/ListProducts", {
  ...queries,
  group: "account",
  endpoint: "products",
}) {}
class SumUpProducts extends UiHttpApi.QueryService<SumUpProducts>()("customer/SumUpProducts", {
  ...queries,
  group: "account",
  endpoint: "productSummary",
}) {}

export const Products = Html.component({
  name: "Products",
  props: Schema.Struct({ route: ListRoute }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    products: { query: ListProducts, args: ({ props }) => ({ query: filterAt(props.route) }) },
    summary: { query: SumUpProducts, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, translate } = words;
      const { common, vocabulary } = words.messages;
      const { products: own, titles } = texts;
      const { route } = h.props;
      const search = Struct.omit(narrowingOf(route), ["before"]);
      const { session } = visit;
      const may = (needed: Parameters<typeof mayAccess>[1]) => session !== null && mayAccess(session, needed);

      const part = partAt(route);
      const summary = AsyncResult.value(h.queries.summary);
      const view = (label: string, shown: OwnProductPart | undefined, href: string) => ({
        label,
        href,
        isCurrent: part === shown,
        count: Option.getOrUndefined(
          Option.map(summary, ({ all, parts }) => format.number(shown === undefined ? all : parts[shown])),
        ),
      });
      const { extensions, products, statuses } = Option.getOrElse(summary, () => ({
        extensions: [],
        products: [],
        statuses: [],
      }));

      const kind = (product: OwnProduct) =>
        own.kinds[product._tag === "Domain" ? "domain" : product.isWebsite ? "website" : "service"];
      const plan = (product: OwnProduct) => {
        if (product._tag === "Domain") return format.host(product.extension);
        const { addons, domain, paidOnce, product: name, quantity } = product;
        const all = [
          ...(domain === null ? [] : [counted(words, translate(name), quantity)]),
          ...Array.map(addons, translate),
          ...(paidOnce === null ? [] : [own.once]),
        ];
        return Array.isReadonlyArrayEmpty(all) ? null : format.list(all);
      };
      const domainPrice = ({ recurring, years }: Extract<OwnProduct, { readonly _tag: "Domain" }>) =>
        years === 1
          ? texts.store.price.annually(format.money(recurring))
          : own.perYears(format.money(recurring), format.number(years));
      const isNarrowed = Array.isReadonlyArrayNonEmpty(Struct.keys(Struct.omit(filterAt(route), ["before", "part"])));
      const status = { ...vocabulary.domainStatus, ...vocabulary.serviceStatus };

      const order = !may("orders")
        ? null
        : part === "domain" && visit.site.domains
          ? { label: texts.domains.list.find, href: CustomerRoute.DomainSearch.href() }
          : { label: texts.services.list.order, href: CustomerRoute.Store.href() };

      return Page(h, {
        props: { title: titles[route._tag], isPrivate: true },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [
                order !== null && LinkButton(h, { ...order, icon: "add", look: "main" }),
                DownloadButton(h, visit.site, {
                  label: own.export,
                  path: addresses.account.productsFile({ query: Struct.omit(filterAt(route), ["before"]) }),
                }),
              ],
            }),
            Views(h, own.kind, [
              view(own.all, undefined, CustomerRoute.Products.href()),
              ...(may("services") ? [view(own.parts.website, "website", CustomerRoute.Sites.href())] : []),
              ...(may("domains") ? [view(own.parts.domain, "domain", CustomerRoute.Domains.href())] : []),
              ...(may("services") ? [view(own.parts.service, "service", CustomerRoute.Services.href())] : []),
              view(own.parts.ended, "ended", CustomerRoute.Products.href({ search: { part: "ended" } })),
            ]),
            Filter(
              h,
              FilterText({ label: own.search, name: "search", value: search.search }),
              FilterChoice({
                label: texts.home.plan,
                name: "plan",
                value: search.plan,
                options: [
                  ...Array.map(products, ({ id, name }) => ({ value: id, label: translate(name) })),
                  ...Array.map(extensions, (extension) => ({ value: extension, label: format.host(extension) })),
                ],
              }),
              FilterChoice({
                label: texts.services.list.status,
                name: "status",
                value: search.status,
                options: Array.map(statuses, (value) => ({ value, label: status[value] })),
              }),
              FilterChoice({
                label: texts.home.renewal,
                name: "renewal",
                value: search.renewal,
                options: Array.map(OwnRenewal.literals, (value) => ({
                  value,
                  label: value === "soon" ? own.renewals.soon(format.number(soonDays)) : own.renewals[value],
                })),
              }),
            ),
            route._tag === "Domains" && OfferedDomains(h, { props: { offer: route.search.offer ?? null } }),
            Loaded(h, words, h.queries.products, (found) =>
              Array.isReadonlyArrayEmpty(found.entries)
                ? Empty(
                    h,
                    isNarrowed ? { text: common.notFound } : { text: own.empty, add: part === "ended" ? null : order },
                  )
                : h.div.class("stack").children(
                    Several(
                      h,
                      words,
                      {
                        rows: found.entries,
                        name: (product) => nameOf(words, product),
                        actions:
                          (may("orders") || may("services.change") || may("domains.change")) &&
                          ((chosen) => [OwnDeeds(h, { props: { route, chosen } })]),
                      },
                      List(h, words, {
                        label: titles[route._tag],
                        rows: found.entries,
                        name: (product) => nameOf(words, product),
                        href: (product) =>
                          product._tag === "Domain"
                            ? CustomerRoute.Domain.href({ params: { name: product.name } })
                            : CustomerRoute.Service.href({ params: { id: product.id } }),
                        first: { name: own.name },
                        columns: [
                          { name: own.kind, cell: (_, product) => kind(product) },
                          { name: texts.home.plan, cell: (_, product) => plan(product) },
                          {
                            name: own.used,
                            cell: (_, product) =>
                              product._tag === "Service" && product.endedOn === null
                                ? spaceIn(words, texts, product.space)
                                : null,
                          },
                          {
                            name: texts.home.renewal,
                            cell: (within, product) => {
                              const day = product.endedOn ?? renewalOf(product)?.day ?? null;
                              return day === null ? null : Day(within, words, day);
                            },
                          },
                          {
                            name: own.automatic,
                            cell: (_, product) => {
                              const renewal = renewalOf(product);
                              return renewal === null ? null : renewal.isAutomatic ? own.on : own.off;
                            },
                          },
                          {
                            name: texts.services.list.status,
                            cell: (within, product) =>
                              product._tag === "Domain"
                                ? DomainBadge(within, words, product.status)
                                : ServiceBadge(within, words, product.status),
                          },
                          {
                            name: texts.services.list.price,
                            isNumber: true,
                            cell: (within, product) =>
                              product._tag === "Domain" ? domainPrice(product) : Prices(within, words, texts, product),
                          },
                        ],
                      }),
                    ),
                    Pager(h, words, route.search.before, nextOf(found), (more) =>
                      listAt(route, { ...search, ...more }),
                    ),
                  ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListProducts.layer, SumUpProducts.layer]));
