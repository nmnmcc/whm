/** The first page about a domain: until when it is registered, where it leads, and what it is set to. */
import { Array, Option, Schema } from "effect";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { keptFacts } from "#components/CustomFields";
import { Page } from "#components/Page";
import { Figures, Head, Part } from "#components/Record";
import { Day, Facts, Status } from "#components/Show";
import { DomainBadge } from "#components/Status";
import { Table } from "#components/Table";
import { type Event, Timeline } from "#components/Timeline";
import { Words } from "#components/Words";
import { addYears, type CalendarDate, daysUntil } from "#domain/CalendarDate";
import type { Money } from "#domain/Money";
import { OwnDomainView } from "#domain/OwnDomains";
import { nameOf } from "#domain/Registrant";
import { isLiveDomain } from "#domain/Vocabulary";

import { History } from "../../History.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Charged } from "../billing/Charged.ts";
import { payLink } from "../billing/PayLink.ts";
import { hrefOf } from "./Address.ts";
import { DomainMenu } from "./Deeds.ts";
import { Extras } from "./Extras.ts";
import { Tabs } from "./Frame.ts";
import { Leads } from "./Leads.ts";
import { partsOf, rightsOf } from "./Rights.ts";
import { Settings } from "./Settings.ts";

export const Summary = Html.component({
  name: "DomainSummary",
  props: Schema.Struct({ domain: OwnDomainView }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { texts, visit, words } = h.reads;
    const { format, messages, today } = words;
    const { overview: own } = texts.domains;
    const { domain } = h.props;
    const { expiresOn, id, late, name, order, outlook, planned, recurring, registeredOn, registrant, status, years } =
      domain;
    const rights = rightsOf(visit, domain);
    const { may } = rights;
    const parts = partsOf(rights, domain);
    const has = (part: (typeof parts)[number]) => Array.contains(parts, part);
    const isLive = isLiveDomain(status);
    const dayOf = (day: CalendarDate | null) => (day === null ? null : Day(h, words, day));

    /** The stage after its expiry that it is in. */
    const phase = Option.getOrNull(Array.findFirst(late, ({ stage }) => stage === status));
    const expired = phase === null || expiresOn === null ? null : expiresOn;
    const badge =
      expired === null
        ? DomainBadge(h, words, status)
        : Status(h, "bad", own.expiredFor(format.count(daysUntil(expired, today))));

    const invoice = outlook?.invoice ?? null;
    /** What people come to the page for as it stands now. */
    const first =
      outlook === null || !may("orders")
        ? null
        : invoice !== null && may("billing")
          ? LinkButton(h, {
              label: texts.billing.invoice.payAmount(format.money(outlook.price)),
              href: payLink(invoice.id),
              look: "main",
            })
          : outlook.isAhead &&
            LinkButton(h, {
              label: phase === null ? texts.products.renew : own.renewFor(format.money(phase.total)),
              href: CustomerRoute.Renewals.href({ search: { renew: [id] } }),
              look: "main",
            });

    const menu = DomainMenu(h, {
      props: {
        subject: id,
        shown: has("dns") ? 1 : 0,
        entries: [
          has("dns") && { label: messages.registry.part.records, icon: "domain", href: hrefOf(name, "dns") },
          { label: messages.registry.whois.link, icon: "search", href: CustomerRoute.Whois.href({ params: { name } }) },
          has("transfer") && { label: texts.domains.parts.transfer, icon: "arrow", href: hrefOf(name, "transfer") },
          may("support") && {
            label: texts.titles.NewTicket,
            icon: "ticket",
            href: CustomerRoute.NewTicket.href({ search: { subject: format.host(name) } }),
          },
        ],
      },
    });

    const priceOf = (price: Money) =>
      years === 1
        ? texts.store.price.annually(format.money(price))
        : texts.products.perYears(format.money(price), format.number(years));
    const method =
      outlook === null || outlook.method === null || !may("billing")
        ? null
        : Charged(h, words, outlook.method, outlook.day);
    const figures =
      phase === null || expired === null
        ? Figures(h, [
            [own.registrant, nameOf(registrant)],
            [own.registered, Day(h, words, registeredOn)],
            [own.expires, dayOf(expiresOn)],
            [messages.common.payMethods.method, method],
            [
              own.order,
              order === null
                ? null
                : may("orders")
                  ? h.a.attr("href", CustomerRoute.Order.href({ params: { id: order.id } })).children(order.number)
                  : order.number,
            ],
            [
              texts.services.list.price,
              h.div(
                priceOf(recurring),
                planned !== null &&
                  h.div
                    .class("small faint")
                    .children(messages.common.priceFrom(priceOf(planned.price), format.day(planned.from))),
              ),
            ],
          ])
        : Figures(h, [
            [own.expires, h.span.class("late").children(Day(h, words, expired))],
            [own.stage, own.stages[phase.stage]],
            [own.stageEnds[phase.stage], Day(h, words, phase.until)],
            [own.onceRenewed, Day(h, words, addYears(expired, years))],
            [
              texts.renewals.automatic,
              outlook === null ? null : outlook.isAutomatic ? texts.products.on : texts.products.off,
            ],
            [messages.common.payMethods.method, method],
          ]);

    const last = Option.getOrNull(Array.last(late));
    const events: ReadonlyArray<Event> = [
      [own.registered, registeredOn],
      ...(isLive && phase === null && outlook !== null && outlook.isAutomatic
        ? [[own.renewal(format.money(outlook.price)), outlook.day] satisfies Event]
        : [[own.expires, expiresOn] satisfies Event]),
      ...(phase === null
        ? []
        : [
            ...Array.map(late, ({ stage, until }): Event => [own.stageEnds[stage], until]),
            [own.deletion, last === null ? null : last.until] satisfies Event,
          ]),
    ];

    const prices =
      phase !== null &&
      Part(
        h,
        { title: own.latePrices },
        Table(h, words, {
          rows: late,
          key: ({ stage }) => stage,
          current: phase.stage,
          empty: { add: null },
          columns: [
            { name: own.stage, cell: ({ stage }) => own.stages[stage] },
            { name: messages.common.spans.from, cell: ({ from }) => format.day(from) },
            { name: messages.common.spans.until, cell: ({ until }) => format.day(until) },
            { name: texts.home.renewal, cell: ({ renewal }) => format.money(renewal), isNumber: true },
            { name: own.fee, cell: ({ fee }) => format.money(fee), isNumber: true },
            { name: texts.renewals.total, cell: ({ total }) => format.money(total), isNumber: true },
          ],
        }),
      );

    const told = keptFacts(words, domain.registryFields);
    const asked =
      Array.some(told, ([, kept]) => kept !== "") && Part(h, { title: messages.registry.asked.title }, Facts(h, told));

    return Page(h, {
      props: { title: format.host(name), isPrivate: true },
      view: (page) =>
        h.article
          .class("stack stack-l")
          .children(
            Head(h, { title: page.title(h.h1), state: badge, actions: [first, menu] }),
            Tabs(h, words, texts, rights, domain),
            figures,
            Timeline(h, words, isLive ? messages.vocabulary.domainStatus[status] : null, events),
            prices,
            isLive
              ? h.div
                  .class("beside")
                  .children(
                    h.div
                      .class("stack stack-l")
                      .children(Leads(h, { props: { domain } }), Extras(h, { props: { domain } }), asked),
                    h.aside
                      .class("stack stack-l")
                      .children(
                        Settings(h, { props: { domain, isWhole: true } }),
                        History(h, { props: { about: id } }),
                      ),
                  )
              : h.div.class("columns columns-l").children(History(h, { props: { about: id } }), asked),
          ),
    });
  },
});
