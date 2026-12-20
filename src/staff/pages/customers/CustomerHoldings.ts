/** Everything that a customer has or had, and what staff do with several of it at once. */
import { Array, Schema, Struct } from "effect";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Day, Pager } from "#components/Show";
import { DomainBadge, ServiceBadge } from "#components/Status";
import { told } from "#components/Submission";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { HoldingsRefusals } from "#domain/Holdings";
import { moduleName } from "#localization/Cells";

import { DomainLink, ServiceLink, serviceTitle } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Choice, ChooseAll, Refusals } from "../../Several.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Recurring } from "../sales/Recurring.ts";
import { CustomerPage, GetCustomer } from "./Frame.ts";
import { Handling, HoldingsForm, nothingChosen, WorkOnHoldings } from "./HoldingsForm.ts";
import { ListCustomerDomains, ListCustomerServices } from "./Records.ts";

const Message = UiSchema.TaggedEnum({ Handled: { refused: HoldingsRefusals } });

export const CustomerHoldings = Html.component({
  name: "CustomerHoldings",
  props: Schema.Struct({ route: StaffRoute.subset(["CustomerHoldings"]) }),
  model: Schema.Struct({ refused: HoldingsRefusals }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    customer: { query: GetCustomer, args: ({ props }) => ({ params: props.route.params }) },
    services: {
      query: ListCustomerServices,
      args: ({ props: { route } }) => ({
        query: {
          customerId: route.params.id,
          ...(route.search.services === undefined ? {} : { before: route.search.services }),
        },
      }),
    },
    domains: {
      query: ListCustomerDomains,
      args: ({ props: { route } }) => ({
        query: {
          customerId: route.params.id,
          ...(route.search.domains === undefined ? {} : { before: route.search.domains }),
        },
      }),
    },
  },
})
  .make({
    init: () => ({ refused: { services: [], domains: [] } }),
    update: {
      // What was not done stays in the page.
      Handled: ($, { refused }) => {
        const next = $.set({ refused });
        return Array.isReadonlyArrayEmpty([...refused.services, ...refused.domains])
          ? next.send(ToastProvider, told($.reads.texts.sales.several.done))
          : next;
      },
    },
    view: (h, { refused }) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { vocabulary } = messages;
      const { customers, sales, titles } = texts;
      const own = customers.holdings;
      const { params, search } = h.props.route;
      const way = (gateway: Parameters<typeof moduleName>[0] | null) =>
        gateway === null ? null : moduleName(gateway, messages);

      return CustomerPage(h, h.reads, h.queries.customer, "CustomerHoldings", (customer) =>
        Loaded(h, words, h.queries.services, (services) =>
          Loaded(h, words, h.queries.domains, (domains) => {
            const named = {
              services: Array.map(services.entries, (service) => ({
                id: service.id,
                name: serviceTitle(words, texts, service),
              })),
              domains: Array.map(domains.entries, ({ id, name }) => ({ id, name: format.host(name) })),
            };
            return HoldingsForm(h, {
              // Another part of the lists is chosen from anew.
              key: StaffRoute.CustomerHoldings.href({ params, search }),
              props: {
                subject: {
                  customerId: customer.id,
                  services: Array.map(services.entries, Struct.get("id")),
                  domains: Array.map(domains.entries, Struct.get("id")),
                },
                initial: nothingChosen,
                success: null,
              },
              onEmit: { Sent: ({ result }) => Message.Handled({ refused: result }) },
              view: (form) => {
                const chosen = { services: Form.at(form.whole, "services"), domains: Form.at(form.whole, "domains") };
                return form.root(h.form.class("stack-l stack")).children(
                  h.p(own.intro),
                  h.section.class("stack").children(
                    h.h2(titles.Services),
                    services.entries.length > 1 &&
                      ChooseAll(h, texts, form, chosen.services, Array.map(services.entries, Struct.get("id"))),
                    Table(h, words, {
                      rows: services.entries,
                      key: ({ id }) => id,
                      columns: [
                        {
                          name: null,
                          cell: (service) =>
                            Choice(h, form, chosen.services, {
                              id: service.id,
                              label: own.choose(serviceTitle(words, texts, service)),
                            }),
                        },
                        { name: titles.Service, cell: (service) => ServiceLink(h, words, visit, service) },
                        { name: sales.state, cell: ({ status }) => ServiceBadge(h, words, status) },
                        {
                          name: sales.nextDue,
                          needsName: true,
                          cell: ({ nextDue }) => (nextDue === null ? null : Day(h, words, nextDue)),
                        },
                        { name: sales.way, needsName: true, cell: ({ gateway }) => way(gateway) },
                        {
                          name: own.sparedUntil,
                          needsName: true,
                          cell: ({ spareUntil }) => (spareUntil === null ? null : Day(h, words, spareUntil)),
                        },
                        {
                          name: sales.price,
                          isNumber: true,
                          cell: ({ cycle, recurring }) => Recurring(h, words, recurring, vocabulary.cycle[cycle]),
                        },
                      ],
                    }),
                    Pager(h, words, search.services, nextOf(services), ({ before }) =>
                      StaffRoute.CustomerHoldings.href({
                        params,
                        search: { ...Struct.omit(search, ["services"]), ...(before && { services: before }) },
                      }),
                    ),
                  ),
                  h.section.class("stack").children(
                    h.h2(titles.Domains),
                    domains.entries.length > 1 &&
                      ChooseAll(h, texts, form, chosen.domains, Array.map(domains.entries, Struct.get("id"))),
                    Table(h, words, {
                      rows: domains.entries,
                      key: ({ id }) => id,
                      columns: [
                        {
                          name: null,
                          cell: ({ id, name }) =>
                            Choice(h, form, chosen.domains, { id, label: own.choose(format.host(name)) }),
                        },
                        { name: titles.Domain, cell: (domain) => DomainLink(h, words, visit, domain) },
                        { name: sales.state, cell: ({ status }) => DomainBadge(h, words, status) },
                        {
                          name: sales.nextDue,
                          needsName: true,
                          cell: ({ nextDue }) => Day(h, words, nextDue),
                        },
                        { name: sales.way, needsName: true, cell: ({ gateway }) => way(gateway) },
                        {
                          name: sales.price,
                          isNumber: true,
                          cell: ({ recurring, years }) =>
                            Recurring(h, words, recurring, sales.order.years(format.count(years))),
                        },
                      ],
                    }),
                    Pager(h, words, search.domains, nextOf(domains), ({ before }) =>
                      StaffRoute.CustomerHoldings.href({
                        params,
                        search: { ...Struct.omit(search, ["domains"]), ...(before && { domains: before }) },
                      }),
                    ),
                  ),
                  Array.isReadonlyArrayNonEmpty([...named.services, ...named.domains]) &&
                    Handling(h, words, texts, form, customer.credit.currency),
                  Refusals(
                    h,
                    words,
                    texts,
                    [...refused.services, ...refused.domains],
                    [...named.services, ...named.domains],
                  ),
                );
              },
            });
          }),
        ),
      );
    },
  })
  .pipe(
    Component.provide([GetCustomer.layer, ListCustomerServices.layer, ListCustomerDomains.layer, WorkOnHoldings.layer]),
  );
