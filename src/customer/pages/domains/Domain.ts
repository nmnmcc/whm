/** One domain: how long it is registered, for whom, and what its customer can do with it. */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Button, LinkButton } from "#components/Button";
import { keptFacts } from "#components/CustomFields";
import { Verification } from "#components/domain/Verification";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { PartyLines } from "#components/PartyLines";
import { Detail, Figures } from "#components/Record";
import { Day, Facts } from "#components/Show";
import { DomainBadge } from "#components/Status";
import { Timeline } from "#components/Timeline";
import { Words } from "#components/Words";
import { type CustomerNeed, mayAccess } from "#domain/Access";
import type { DomainView } from "#domain/Domains";
import { DomainId } from "#domain/Ids";
import { nameOf } from "#domain/Registrant";
import { isLiveDomain } from "#domain/Vocabulary";

import { Basket, Change, changing, Renewal } from "../../Basket.ts";
import { commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { DomainLook } from "./DomainLook.ts";
import { Extras } from "./Extras.ts";
import { Nameservers } from "./Nameservers.ts";
import { GetDomain } from "./Queries.ts";
import { Registrar } from "./Registrar.ts";

/** What this one can be renewed for ahead of time. */
class GetRenewable extends UiHttpApi.QueryService<GetRenewable>()("customer/GetRenewable", {
  ...queries,
  group: "domains",
  endpoint: "renewals",
}) {}
class SetAutoRenew extends UiHttpApi.CommandService<SetAutoRenew>()("customer/SetAutoRenew", {
  ...commands,
  group: "domains",
  endpoint: "setAutoRenew",
}) {}

const RenewalButton = Action.make("RenewalButton", Schema.Struct({ id: DomainId, isAutomatic: Schema.Boolean }), {
  command: SetAutoRenew,
  args: ({ id, isAutomatic }) => ({ params: { id }, payload: { isAutomatic } }),
});

const { Cart } = Router.navigable(CustomerRoute);

const Message = UiSchema.TaggedEnum({ Renewed: { renewal: Renewal } });

export const Domain = Html.component({
  name: "Domain",
  props: Schema.Struct({ route: CustomerRoute.subset(["Domain"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit, basket: Basket },
  queries: {
    domain: { query: GetDomain, args: ({ props }) => ({ params: props.route.params }) },
    renewable: {
      query: GetRenewable,
      args: ({ props, reads: { visit } }) =>
        visit.session !== null && mayAccess(visit.session, "orders") ? { query: props.route.params } : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: {
      Renewed: ($, { renewal }) =>
        $.send(Basket, changing(Change.Added({ items: [], domains: [], renewals: [renewal] }))).run(
          Cart.push().pipe(Command.asNoop),
        ),
    },
    view: (h) => {
      const { basket, texts, visit, words } = h.reads;
      const { format } = words;
      const { domain: own, list, registrant: ownRegistrant, renewal, renewals, years: yearsOf } = texts.domains;
      const { session, site } = visit;
      const may = (needed: CustomerNeed) => session !== null && mayAccess(session, needed);

      const renewable = AsyncResult.value(h.queries.renewable).pipe(
        Option.flatMap(({ entries }) => Array.head(entries)),
      );

      /** The shortest renewal goes into the cart, where another one can be chosen. */
      const renewNow = Option.flatMap(renewable, ({ from, id: domainId, name, offers }) =>
        Option.map(from === null ? Array.head(offers) : Option.none(), ({ years }) =>
          Array.some(basket.contents.renewals, (renewed) => renewed.domainId === domainId)
            ? LinkButton(h, { label: texts.store.cart.inside, href: CustomerRoute.Cart.href() })
            : Button(h, { label: renewals.now, onPress: Message.Renewed({ renewal: { domainId, name, years } }) }),
        ),
      );

      /** What its customer should know first. */
      const state = ({ order, status }: DomainView) => {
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
          Option.match(renewable, {
            onNone: () => null,
            onSome: ({ fee, from }) =>
              from === null
                ? fee.amount > 0 && h.p.class("faint").children(renewals.withFee(format.money(fee)))
                : h.p.class("faint").children(renewal.from(format.day(from))),
          }),
          may("domains.change") &&
            h.div.children(
              autoRenew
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
                  }),
            ),
        );

      return LoadedPage(h, words, h.queries.domain, (domain) => {
        const { actions, expiresOn, id, name, order, postal, registeredOn, registrant, status } = domain;
        const told = keptFacts(words, domain.registryFields);
        return Page(h, {
          props: { title: format.host(name), isPrivate: true },
          view: (page) =>
            Detail(
              h,
              {
                title: page.title(h.h1),
                state: DomainBadge(h, words, status),
                actions: [Option.getOrNull(renewNow)],
                notices: [
                  h.div
                    .class("as-is")
                    .children(
                      state(domain),
                      Array.contains(actions, "verification") &&
                        Verification(h, { props: { id, email: registrant.email } }),
                    ),
                ],
                figures: Figures(h, [
                  [ownRegistrant.title, nameOf(registrant)],
                  [list.expires, expiresOn === null ? null : Day(h, words, expiresOn)],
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
                  [texts.services.list.price, format.money(domain.recurring)],
                ]),
                timeline: Timeline(
                  h,
                  words,
                  isLiveDomain(status) ? words.messages.vocabulary.domainStatus[status] : null,
                  [
                    [own.since, registeredOn],
                    [renewal.title, domain.autoRenew && isLiveDomain(status) ? domain.nextDue : null],
                    [list.expires, expiresOn],
                  ],
                ),
                aside: [
                  isLiveDomain(status) && renewing(domain),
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
                            href: CustomerRoute.DomainPart.href({ params: { id, part: "contacts" } }),
                          }),
                        )
                      : h.p.class("faint small").children(ownRegistrant.hint),
                  ),
                  h.a
                    .attr("href", CustomerRoute.Whois.href({ params: { name } }))
                    .children(words.messages.registry.whois.link),
                ],
              },
              (isLiveDomain(status) || Array.isReadonlyArrayNonEmpty(domain.nameservers)) &&
                Nameservers(h, {
                  props: {
                    ...Struct.pick(domain, ["actions", "id", "nameservers", "hostNameservers"]),
                    isChanging: h.props.route.search.edit === "nameservers",
                  },
                }),
              isLiveDomain(status) && site.looksAtDomains && DomainLook(h, { props: { id } }),
              Extras(h, {
                props: { actions, id, extras: domain.extras, mayOrder: may("orders") && isLiveDomain(status) },
              }),
              Array.isReadonlyArrayNonEmpty(actions) &&
                Registrar(h, {
                  props: { actions, ...Struct.pick(domain, ["id", "name", "registrant"]) },
                }),
              Array.some(told, ([, kept]) => kept !== "") &&
                h.section.class("stack").children(h.h2(words.messages.registry.asked.title), Facts(h, told)),
            ),
        });
      });
    },
  })
  .pipe(Component.provide([GetDomain.layer, GetRenewable.layer, SetAutoRenew.layer]));
