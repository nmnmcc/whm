/** The first page about a domain that is not here yet: what it waits for, and what it will be set to. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Hosts } from "#components/Hosts";
import { SettingLines } from "#components/Lines";
import { Page } from "#components/Page";
import { Figures, Head, Part } from "#components/Record";
import { Day } from "#components/Show";
import { DomainBadge, InvoiceBadge } from "#components/Status";
import { Words } from "#components/Words";
import { OwnDomainView } from "#domain/OwnDomains";
import { nameOf } from "#domain/Registrant";

import { History } from "../../History.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { payLink } from "../billing/PayLink.ts";
import { CancelButton, GetOrder } from "../orders/GetOrder.ts";
import { Progress, stageOf } from "../orders/Progress.ts";
import { RenewalSwitch } from "../renewals/AutoRenewal.ts";
import { rightsOf } from "./Rights.ts";
import { BeginTransfer, isAsked, TransferCode } from "./TransferCode.ts";

export const Incoming = Html.component({
  name: "Incoming",
  props: Schema.Struct({ domain: OwnDomainView }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    order: {
      query: GetOrder,
      args: ({ props: { domain }, reads: { visit } }) =>
        domain.order !== null && rightsOf(visit, domain).may("orders")
          ? { params: { id: domain.order.id } }
          : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { forwarding, incoming: own, overview, settings } = texts.domains;
      const { domain } = h.props;
      const { autoRenew, extras, goesOnTo, id, kind, name, nameservers, recurring, registeredOn, registrant } = domain;
      const { status, years } = domain;
      const { may } = rightsOf(visit, domain);
      const order = Option.getOrNull(AsyncResult.value(h.queries.order));
      const invoice = order?.invoice ?? null;
      const host = format.host(name);
      const isUnpaid = invoice !== null && stageOf(order) === "payment";

      return Page(h, {
        props: { title: host, isPrivate: true },
        view: (page) =>
          h.article.class("stack stack-l").children(
            Head(h, {
              title: page.title(h.h1),
              state: isUnpaid ? InvoiceBadge(h, words, invoice.status) : DomainBadge(h, words, status),
              actions: [
                isUnpaid &&
                  may("billing") &&
                  LinkButton(h, {
                    label: texts.billing.invoice.pay,
                    href: payLink(invoice.id),
                    look: "main",
                  }),
                may("support") &&
                  LinkButton(h, {
                    label: texts.titles.NewTicket,
                    href: CustomerRoute.NewTicket.href({ search: { subject: host } }),
                  }),
                order !== null &&
                  order.isCancellable &&
                  CancelButton(h, {
                    props: {
                      subject: order.id,
                      label: texts.orders.cancel,
                      success: texts.orders.cancelled,
                      doubt: { question: texts.orders.cancel, consequence: texts.orders.withInvoice },
                    },
                  }),
              ],
            }),
            Figures(h, [
              [overview.registrant, nameOf(registrant)],
              [own.asked, Day(h, words, registeredOn)],
              [
                overview.order,
                domain.order === null
                  ? null
                  : may("orders")
                    ? h.a
                        .attr("href", CustomerRoute.Order.href({ params: { id: domain.order.id } }))
                        .children(domain.order.number)
                    : domain.order.number,
              ],
              [
                texts.services.list.price,
                years === 1
                  ? texts.store.price.annually(format.money(recurring))
                  : texts.products.perYears(format.money(recurring), format.number(years)),
              ],
            ]),
            domain.transfer !== null &&
              isAsked(domain.transfer) &&
              rightsOf(visit, domain).may("domains.change") &&
              TransferCode(h, words, texts, { id, isUrgent: !isUnpaid, transfer: domain.transfer }),
            Progress(h, words, texts, {
              order,
              operator: visit.site.companyName,
              last: messages.vocabulary.domainKind[kind],
              what: own.task[kind](host),
              missing: domain.transfer?.lacksCode === true ? texts.store.domain.authCode : null,
            }),
            h.div.class("columns columns-l").children(
              Part(
                h,
                { title: settings.title },
                SettingLines(h, [
                  {
                    key: "renewal",
                    name: texts.renewals.automatic,
                    end: RenewalSwitch(h, {
                      props: {
                        subject: { _tag: "Domain", id },
                        id: `renewal-${id}`,
                        isOn: autoRenew,
                        isOff: !may("domains.change"),
                        label: texts.renewals.automatic,
                        isBare: true,
                        told: { on: texts.renewals.turnedOn(host), off: texts.renewals.turnedOff(host) },
                      },
                    }),
                  },
                  ...Array.map(extras, ({ extra, status: how }) => ({
                    key: extra,
                    name: messages.vocabulary.domainExtra[extra],
                    end: h.span(messages.vocabulary.extraStatus[how]),
                  })),
                  // Where it goes on to once it is here.
                  ...(goesOnTo === null || goesOnTo.web === null
                    ? []
                    : [{ key: "web", name: forwarding.web, end: h.span(`https://${format.host(goesOnTo.site)}`) }]),
                  ...(goesOnTo?.mail === true
                    ? [{ key: "mail", name: forwarding.mail, end: h.span(`@${format.host(goesOnTo.site)}`) }]
                    : []),
                  ...(Array.isReadonlyArrayEmpty(nameservers)
                    ? []
                    : [{ key: "servers", name: settings.servers, end: Hosts(h, words, nameservers) }]),
                ]),
              ),
              // Until it is here nothing but its order has a history.
              History(h, { props: { about: domain.order?.id ?? id } }),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([GetOrder.layer, BeginTransfer.layer]));
