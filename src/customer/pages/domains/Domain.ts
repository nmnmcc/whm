/** One domain: how long it is registered, for whom, and what its customer can do with it. */
import { LinkButton } from "@nmnmcc/material/Button";
import { Array, Schema, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { keptFacts } from "#components/CustomFields";
import { Verification } from "#components/domain/Verification";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { PartyLines } from "#components/PartyLines";
import { Day, Facts } from "#components/Show";
import { DomainBadge } from "#components/Status";
import { Words } from "#components/Words";
import { type CustomerNeed, mayAccess } from "#domain/Access";
import type { DomainView } from "#domain/Domains";
import { DomainId } from "#domain/Ids";
import { nameOf } from "#domain/Registrant";
import type { HostName } from "#domain/Text";
import { isLiveDomain } from "#domain/Vocabulary";

import { commands } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Extras } from "./Extras.ts";
import { GetDomain } from "./GetDomain.ts";
import { Registrar } from "./Registrar.ts";

class SetAutoRenew extends UiHttpApi.CommandService<SetAutoRenew>()("customer/SetAutoRenew", {
  ...commands,
  group: "domains",
  endpoint: "setAutoRenew",
}) {}

const RenewalButton = Action.make("RenewalButton", Schema.Struct({ id: DomainId, isAutomatic: Schema.Boolean }), {
  command: SetAutoRenew,
  args: ({ id, isAutomatic }) => ({ params: { id }, payload: { isAutomatic } }),
});

export const Domain = Html.component({
  name: "Domain",
  props: Schema.Struct({ route: CustomerRoute.subset(["Domain"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { domain: { query: GetDomain, args: ({ props }) => ({ params: props.route.params }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format } = words;
      const {
        domain: own,
        list,
        nameservers: ownServers,
        registrant: ownRegistrant,
        renewal,
        renewals,
        years: yearsOf,
      } = texts.domains;
      const { session } = visit;
      const may = (needed: CustomerNeed) => session !== null && mayAccess(session, needed);

      const renewNow = (name: HostName) =>
        may("orders") &&
        h.a.attr("href", CustomerRoute.Renewals.href({ search: { search: name } })).children(renewals.now);

      /** What its customer should know first. */
      const state = ({ name, order, status }: DomainView) => {
        if (status === "pending") {
          return h.div
            .class("notice notice-warn row")
            .children(
              h.p(own.pending),
              order !== null &&
                may("orders") &&
                h.a.attr("href", CustomerRoute.Order.href({ params: { id: order.id } })).children(own.toOrder),
            );
        }
        if (status === "pending_registration") {
          return h.p.class("notice notice-warn").children(own.pendingRegistration);
        }
        if (status === "pending_transfer") return h.p.class("notice notice-warn").children(own.pendingTransfer);
        if (status === "grace" || status === "redemption") {
          return h.div
            .class("notice notice-bad row")
            .children(
              h.p(own[status]),
              renewNow(name),
              may("billing") &&
                h.a
                  .attr("href", CustomerRoute.Invoices.href({ search: { status: "unpaid" } }))
                  .children(own.toInvoices),
            );
        }
        return status === "expired" ? h.p.class("notice notice-bad").children(own.expired) : null;
      };

      const renewing = ({ autoRenew, id, isPremium, name, nextDue, recurring, years }: DomainView) =>
        h.section.class("stack").children(
          h.h2(renewal.title),
          h.p(
            autoRenew
              ? renewal.isOn(format.day(nextDue), yearsOf(format.count(years)), format.money(recurring))
              : renewal.isOff,
          ),
          isPremium && h.p.class("faint").children(renewal.premium),
          h.div.class("row").children(
            may("domains.change") &&
              (autoRenew
                ? RenewalButton(h, {
                    key: "off",
                    props: {
                      subject: { id, isAutomatic: false },
                      label: renewal.turnOff,
                      doubt: { question: renewal.question(format.host(name)), consequence: renewal.consequence },
                    },
                  })
                : RenewalButton(h, {
                    key: "on",
                    props: { subject: { id, isAutomatic: true }, label: renewal.turnOn },
                  })),
            renewNow(name),
          ),
        );

      return LoadedPage(h, words, h.queries.domain, (domain) => {
        const { expiresOn, id, name, nameservers, order, postal, registeredOn, registrant, status } = domain;
        const actions = may("domains.change") ? domain.actions : [];
        const told = keptFacts(words, domain.registryFields);
        return Page(h, {
          props: { title: format.host(name), isPrivate: true },
          view: (page) =>
            h.section.class("stack stack-l").children(
              h.div.class("row").children(page.title(h.h1), DomainBadge(h, words, status)),
              state(domain),
              Array.contains(actions, "verification") && Verification(h, { props: { id, email: registrant.email } }),
              Facts(h, [
                [list.expires, expiresOn === null ? null : Day(h, words, expiresOn)],
                [own.since, Day(h, words, registeredOn)],
                [
                  own.order,
                  order === null
                    ? null
                    : may("orders")
                      ? h.a.attr("href", CustomerRoute.Order.href({ params: { id: order.id } })).children(order.number)
                      : order.number,
                ],
                [
                  ownServers.title,
                  Array.contains(actions, "nameservers") || Array.isReadonlyArrayEmpty(nameservers)
                    ? null
                    : h.div.children(...Array.map(nameservers, (host) => h.div.key(host).children(format.host(host)))),
                ],
              ]),
              h.a
                .attr("href", CustomerRoute.Whois.href({ params: { name } }))
                .children(words.messages.registry.whois.link),
              isLiveDomain(status) && renewing(domain),
              Extras(h, {
                props: { actions, id, extras: domain.extras, mayOrder: may("orders") && isLiveDomain(status) },
              }),
              Array.isReadonlyArrayNonEmpty(actions) &&
                Registrar(h, {
                  props: { actions, ...Struct.pick(domain, ["id", "name", "nameservers", "registrant"]) },
                }),
              h.section.class("stack").children(
                h.h2(ownRegistrant.title),
                PartyLines(h, words, {
                  name: nameOf(registrant),
                  company: registrant.organization,
                  address: postal,
                  country: registrant.address.country,
                  taxId: "",
                }),
                h.div.children(h.div(registrant.email), h.div(format.phone(registrant.phone))),
                Array.contains(actions, "contacts")
                  ? h.p(
                      LinkButton(h, {
                        label: words.messages.registry.part.contacts,
                        color: "outlined",
                        href: CustomerRoute.DomainPart.href({ params: { id, part: "contacts" } }),
                      }),
                    )
                  : h.p.class("faint small").children(ownRegistrant.hint),
              ),
              Array.some(told, ([, kept]) => kept !== "") &&
                h.section.class("stack").children(h.h2(words.messages.registry.asked.title), Facts(h, told)),
            ),
        });
      });
    },
  })
  .pipe(Component.provide([GetDomain.layer, SetAutoRenew.layer]));
