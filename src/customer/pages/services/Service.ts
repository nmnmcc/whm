/** One service: what it is, how it stands, and what its customer can do with it. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { keptFacts } from "#components/CustomFields";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Day, Facts } from "#components/Show";
import { ServiceBadge } from "#components/Status";
import { Unfold } from "#components/Unfold";
import { Words } from "#components/Words";
import { type CustomerNeed, mayAccess } from "#domain/Access";
import type { CalendarDate } from "#domain/CalendarDate";
import type { ServiceView } from "#domain/Services";
import { isLiveService, isRunningService } from "#domain/Vocabulary";
import { counted } from "#localization/Counted";

import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Addons } from "./Addons.ts";
import { CancelForm } from "./CancelForm.ts";
import { Panel } from "./Panel.ts";
import { RenewalOffers } from "./RenewalOffers.ts";
import { ServiceFiles } from "./ServiceFiles.ts";
import { ServiceIssues } from "./ServiceIssues.ts";
import { ServiceLook } from "./ServiceLook.ts";

export class GetService extends UiHttpApi.QueryService<GetService>()("customer/GetService", {
  ...queries,
  group: "services",
  endpoint: "get",
}) {}

export const Service = Html.component({
  name: "Service",
  props: Schema.Struct({ route: CustomerRoute.subset(["Service"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { service: { query: GetService, args: ({ props }) => ({ params: props.route.params }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format } = words;
      const { vocabulary } = words.messages;
      const { cancel, list, service: own, upgrade } = texts.services;
      const { session, site } = visit;
      const may = (needed: CustomerNeed) => session !== null && mayAccess(session, needed);
      /** Staff who act for the customer can end a service also where customers cannot. */
      const mayCancel = may("services.change") && (site.cancellation || session?.as._tag === "Staff");

      const nameOf = ({ domain, product }: Pick<ServiceView, "domain" | "product">) => {
        const name = words.translate(product);
        return domain === null ? name : texts.services.title(name, format.host(domain));
      };

      /** What its customer should know first. */
      const state = ({ cancellation, nextDue, order, status, suspension }: ServiceView) => [
        status === "pending" &&
          h.div
            .key("pending")
            .class("notice notice-warn row")
            .children(
              h.p(own.pending),
              order !== null &&
                may("orders") &&
                h.a.attr("href", CustomerRoute.Order.href({ params: { id: order.id } })).children(own.toOrder),
            ),
        status === "suspended" &&
          h.div
            .key("suspended")
            .class("notice notice-bad row")
            .children(
              suspension?._tag === "Overdue"
                ? h.p(own.overdue)
                : h.div.children(
                    h.p(suspension?._tag === "WithParent" ? own.suspendedWith : own.suspended),
                    suspension?._tag === "Staff" && h.p.class("written").children(suspension.note),
                  ),
              suspension?._tag === "Overdue" &&
                may("billing") &&
                h.a
                  .attr("href", CustomerRoute.Invoices.href({ search: { status: "unpaid" } }))
                  .children(own.toInvoices),
            ),
        cancellation !== null &&
          isLiveService(status) &&
          h.div
            .key("cancellation")
            .class("notice notice-warn row")
            .children(
              h.p(cancellation === "immediate" || nextDue === null ? own.endsNow : own.endsOn(format.day(nextDue))),
              cancellation === "end_of_period" &&
                may("support") &&
                h.a.attr("href", CustomerRoute.NewTicket.href()).children(own.keep),
            ),
      ];

      return LoadedPage(h, words, h.queries.service, (service) => {
        const { addons, cancellation, completesOn, cycle, domain, endsOn, id, ip, nextDue, options, order } = service;
        const { parent, product, productId, quantity, recurring, registeredOn, server, status, username } = service;
        const name = counted(words, words.translate(product), quantity);
        const isRunning = isRunningService(status);
        const isActive = status === "active";
        const isOpen = isRunning && cancellation === null && productId !== null;
        const dayOf = (day: CalendarDate | null) => (day === null ? null : Day(h, words, day));
        const canChange = isOpen && isActive && may("services.change");
        return Page(h, {
          props: { title: domain === null ? name : texts.services.title(name, format.host(domain)), isPrivate: true },
          view: (page) =>
            h.section.class("stack stack-l").children(
              h.div.class("row").children(page.title(h.h1), ServiceBadge(h, words, status)),
              ...state(service),
              isLiveService(status) && ServiceIssues(h, { props: { id } }),
              h.section.class("stack").children(
                Facts(h, [
                  [
                    own.parent,
                    parent === null
                      ? null
                      : h.a
                          .attr("href", CustomerRoute.Service.href({ params: { id: parent.id } }))
                          .children(nameOf(parent)),
                  ],
                  [list.nextPayment, cancellation === null ? dayOf(nextDue) : null],
                  [list.price, recurring.amount > 0 ? format.money(recurring) : null],
                  [own.cycle, vocabulary.cycle[cycle]],
                  [own.completesOn, dayOf(completesOn)],
                  [own.lastDay, dayOf(endsOn)],
                  ...Array.map(options, (option): [string, string] => [
                    words.translate(option.name),
                    option.kind === "quantity" ? format.number(option.quantity) : words.translate(option.value),
                  ]),
                  ...keptFacts(words, service.fields),
                  [own.since, Day(h, words, registeredOn)],
                  [
                    own.order,
                    order === null
                      ? null
                      : may("orders")
                        ? h.a
                            .attr("href", CustomerRoute.Order.href({ params: { id: order.id } }))
                            .children(order.number)
                        : order.number,
                  ],
                ]),
                canChange &&
                  h.a
                    .class("button")
                    .attr("href", CustomerRoute.ServiceUpgrade.href({ params: { id } }))
                    .children(upgrade.link),
              ),
              isRunning &&
                server !== null &&
                Panel(h, {
                  props: {
                    id,
                    title: domain === null ? name : format.host(domain),
                    mayOpen: may("services.access"),
                    mayChange: may("services.change"),
                  },
                }),
              isLiveService(status) &&
                (server !== null || ip !== "" || username !== "") &&
                h.section.class("stack").children(
                  h.h2(own.serverTitle),
                  Facts(h, [
                    [own.username, username],
                    [own.server, server === null ? null : format.host(server.hostname)],
                    [own.ip, ip],
                    [
                      own.nameservers,
                      server === null || Array.isReadonlyArrayEmpty(server.nameservers)
                        ? null
                        : h.div.children(
                            ...Array.map(server.nameservers, (host) => h.div.key(host).children(format.host(host))),
                          ),
                    ],
                  ]),
                ),
              isOpen && isActive && may("orders") && site.renewAhead && RenewalOffers(h, { props: { service: id } }),
              // Only the domains of services that run are looked at.
              isActive && domain !== null && ServiceLook(h, { props: { id } }),
              isActive && ServiceFiles(h, { props: { id } }),
              parent === null && Addons(h, { props: { id, addons, canAdd: isOpen && may("orders") } }),
              isLiveService(status) &&
                cancellation === null &&
                mayCancel &&
                Unfold(
                  h,
                  cancel.title,
                  CancelForm(h, {
                    props: {
                      id,
                      nextDue,
                      renewedDomain: service.isDomainRenewed && may("domains.change") ? domain : null,
                    },
                  }),
                ),
            ),
        });
      });
    },
  })
  .pipe(Component.provide(GetService.layer));
