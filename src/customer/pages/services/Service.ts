/** One service: what it is, how it stands, and what its customer can do with it. */
import { Array, Schema } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { keptFacts } from "#components/CustomFields";
import { Front } from "#components/Front";
import { LoadedPage } from "#components/Loaded";
import * as More from "#components/More";
import { Page } from "#components/Page";
import { Detail, Figures, Part } from "#components/Record";
import { Day, Facts } from "#components/Show";
import { ServiceBadge } from "#components/Status";
import { Timeline } from "#components/Timeline";
import { Words } from "#components/Words";
import { type CustomerNeed, mayAccess } from "#domain/Access";
import type { CalendarDate } from "#domain/CalendarDate";
import { ServiceId } from "#domain/Ids";
import type { ServiceView } from "#domain/Services";
import { isLiveService, isRunningService } from "#domain/Vocabulary";
import { counted } from "#localization/Counted";

import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Ask } from "../support/Ask.ts";
import { Access, Entrance } from "./Access.ts";
import { Addons } from "./Addons.ts";
import { CancelForm } from "./CancelForm.ts";
import { GetService } from "./GetService.ts";
import { Panel } from "./Panel.ts";
import { ServiceFiles } from "./ServiceFiles.ts";
import { ServiceIssues } from "./ServiceIssues.ts";
import { ServiceLook } from "./ServiceLook.ts";

/** What is not needed every day. It only leads to forms, and does nothing by itself. */
const ServiceMenu = More.make<ServiceId, string, Record<string, never>>("ServiceMenu", ServiceId, {});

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
      const state = ({ cancellation, id, nextDue, order, status, suspension }: ServiceView) => [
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
                h.a
                  .attr("href", CustomerRoute.NewTicket.href({ search: { service: id } }))
                  .children(texts.titles.NewTicket),
            ),
      ];

      return LoadedPage(h, words, h.queries.service, (service) => {
        const { addons, cancellation, completesOn, cycle, domain, endsOn, id, nextDue, options, order, parent } =
          service;
        const { product, productId, quantity, recurring, registeredOn, registration, server, status, username } =
          service;
        const { form } = h.props.route.search;
        const name = counted(words, words.translate(product), quantity);
        const isRunning = isRunningService(status);
        const isActive = status === "active";
        const isOpen = isRunning && cancellation === null && productId !== null;
        const dayOf = (day: CalendarDate | null) => (day === null ? null : Day(h, words, day));
        const canChange = isOpen && isActive && may("services.change");
        const canRenew = isOpen && isActive && may("orders") && site.renewAhead;
        const canCancel = isLiveService(status) && cancellation === null && mayCancel;
        const title = domain === null ? name : format.host(domain);
        const hasPanel = isRunning && server !== null;
        // Accounts without an address of their own share that of their server.
        const ip = service.ip === "" ? (server?.ip ?? "") : service.ip;
        return Page(h, {
          props: { title: domain === null ? name : texts.services.title(name, format.host(domain)), isPrivate: true },
          view: (page) =>
            h.div.class("as-is").children(
              Detail(
                h,
                {
                  title: page.title(h.h1),
                  state: ServiceBadge(h, words, status),
                  actions: [
                    hasPanel && may("services.access") && Entrance(h, { props: { id } }),
                    canChange &&
                      LinkButton(h, {
                        label: upgrade.link,
                        href: CustomerRoute.ServiceUpgrade.href({ params: { id } }),
                      }),
                    (canCancel || canRenew) &&
                      ServiceMenu(h, {
                        props: {
                          subject: id,
                          entries: [
                            canRenew && {
                              label: texts.domains.list.renew,
                              icon: "renew",
                              href: CustomerRoute.Renewals.href({ search: { service: id } }),
                            },
                            canCancel && {
                              label: cancel.title,
                              icon: "close",
                              isBad: true,
                              href: CustomerRoute.Service.href({ params: { id }, search: { form: "cancel" } }),
                            },
                          ],
                        },
                      }),
                  ],
                  notices: state(service),
                  figures: Figures(h, [
                    [list.service, domain === null ? null : name],
                    [list.nextPayment, cancellation === null ? dayOf(nextDue) : null],
                    [
                      list.price,
                      recurring.amount > 0
                        ? h.div(format.money(recurring), h.div.class("faint small").children(vocabulary.cycle[cycle]))
                        : null,
                    ],
                  ]),
                  timeline: Timeline(h, words, isLiveService(status) ? vocabulary.serviceStatus[status] : null, [
                    [own.since, registeredOn],
                    [list.nextPayment, cancellation === null ? nextDue : null],
                    [own.completesOn, completesOn],
                    [own.lastDay, endsOn],
                  ]),
                  aside: [
                    Part(
                      h,
                      { title: own.billing },
                      Facts(h, [
                        [
                          own.parent,
                          parent === null
                            ? null
                            : h.a
                                .attr("href", CustomerRoute.Service.href({ params: { id: parent.id } }))
                                .children(nameOf(parent)),
                        ],
                        ...Array.map(options, (option): [string, string] => [
                          words.translate(option.name),
                          option.kind === "quantity" ? format.number(option.quantity) : words.translate(option.value),
                        ]),
                        ...keptFacts(words, service.fields),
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
                    ),
                    Ask(h, { props: { about: { service: id } } }),
                  ],
                },
                isLiveService(status) && ServiceIssues(h, { props: { id } }),
                isLiveService(status) &&
                  (server !== null || ip !== "" || username !== "") &&
                  Access(h, {
                    props: {
                      id,
                      title,
                      mayOpen: hasPanel && may("services.access"),
                      username,
                      server: server?.hostname ?? null,
                      ip,
                      nameservers: server?.nameservers ?? [],
                      isChanging: form === "password",
                    },
                  }),
                // Only the domains of services that run are looked at.
                isActive &&
                  domain !== null &&
                  site.looksAtDomains &&
                  ServiceLook(h, {
                    props: {
                      id,
                      domain,
                      ip,
                      nameservers: server?.nameservers ?? [],
                      registration: registration !== null && may("domains.change") ? registration.id : null,
                    },
                  }),
                hasPanel &&
                  Panel(h, {
                    props: {
                      id,
                      title,
                      mayOpen: may("services.access"),
                      mayChange: may("services.change"),
                      isAdding: form === "mailbox",
                    },
                  }),
                isActive && ServiceFiles(h, { props: { id } }),
                parent === null && Addons(h, { props: { id, addons, canAdd: isOpen && may("orders") } }),
              ),
              Front(h, {
                key: "cancel",
                props: { title: form === "cancel" && canCancel ? cancel.title : null, name: "form" },
                slots: {
                  form: CancelForm(h, {
                    props: {
                      id,
                      nextDue,
                      renewedDomain: registration?.autoRenew === true && may("domains.change") ? domain : null,
                    },
                  }),
                },
              }),
            ),
        });
      });
    },
  })
  .pipe(Component.provide(GetService.layer));
