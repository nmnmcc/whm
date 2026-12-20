/** A domain: what state it is in, who it belongs to, and what can be done with it here and at its registrar. */
import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { PartyLines } from "#components/PartyLines";
import { Day, Facts, Moment } from "#components/Show";
import { DomainBadge } from "#components/Status";
import { Words } from "#components/Words";
import { DomainId } from "#domain/Ids";
import { nameOf } from "#domain/Registrant";
import { isLiveDomain } from "#domain/Vocabulary";
import { moduleName } from "#localization/Cells";

import { commands, queries } from "../../Client.ts";
import { CustomerLink, OrderLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { DomainForms } from "./DomainForms.ts";
import { Registrar } from "./Registrar.ts";

class GetDomain extends UiHttpApi.QueryService<GetDomain>()("staff/GetDomain", {
  ...queries,
  group: "staffDomains",
  endpoint: "get",
}) {}
class RemoveDomain extends UiHttpApi.CommandService<RemoveDomain>()("staff/RemoveDomain", {
  ...commands,
  group: "staffDomains",
  endpoint: "remove",
}) {}
class SetAutoRenew extends UiHttpApi.CommandService<SetAutoRenew>()("staff/SetAutoRenew", {
  ...commands,
  group: "staffDomains",
  endpoint: "setAutoRenew",
}) {}

const RenewalButton = Action.make("RenewalButton", Schema.Struct({ id: DomainId, isAutomatic: Schema.Boolean }), {
  command: SetAutoRenew,
  args: ({ id, isAutomatic }) => ({ params: { id }, payload: { isAutomatic } }),
});

const RemoveButton = Action.make("RemoveButton", DomainId, {
  command: RemoveDomain,
  args: (id) => ({ params: { id } }),
});

const Message = UiSchema.TaggedEnum({ Finished: {}, Removed: {} });

const { Domain: address, Domains: list } = Router.navigable(StaffRoute);

export const Domain = Html.component({
  name: "Domain",
  props: Schema.Struct({ route: StaffRoute.subset(["Domain"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { domain: { query: GetDomain, args: ({ props: { route } }) => ({ params: route.params }) } },
})
  .make({
    init: () => null,
    update: {
      Finished: ($) => $.run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)),
      Removed: ($) => $.run(list.replace().pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { common, vocabulary } = messages;
      const { sales, titles } = texts;
      const { domains, domain: own } = sales;
      const { form } = h.props.route.search;

      return LoadedPage(h, words, h.queries.domain, (domain) => {
        const { actions, customer, expiresOn, id, order, registrant, registrar } = domain;
        const name = format.host(domain.name);

        const renewal = domain.autoRenew
          ? RenewalButton(h, {
              key: "off",
              props: {
                subject: { id, isAutomatic: false },
                label: own.turnOff,
                look: "plain",
                doubt: { question: own.turnOffQuestion(name), consequence: own.turnOffConsequence },
              },
            })
          : RenewalButton(h, {
              key: "on",
              props: { subject: { id, isAutomatic: true }, label: own.turnOn, look: "plain" },
            });

        const opening = (which: "edit" | "handover", label: string) =>
          h.a
            .class("button")
            .attr("href", StaffRoute.Domain.href({ params: { id }, search: { form: which } }))
            .children(label);

        const details = () => [
          registrar === null && h.p.class("notice").children(own.noRegistrar),
          h.section.class("stack").children(
            Facts(h, [
              [titles.Customer, CustomerLink(h, visit, customer)],
              [domains.expiresOn, expiresOn === null ? null : Day(h, words, expiresOn)],
              [own.autoRenew, h.div.class("row").children(domain.autoRenew ? own.isOn : own.isOff, renewal)],
              [sales.nextDue, Day(h, words, domain.nextDue)],
              [sales.price, sales.priceFor(format.money(domain.recurring), format.count(domain.years))],
              [sales.first, format.money(domain.first)],
              [sales.order.kind, vocabulary.domainKind[domain.kind]],
              [sales.orderedOn, Day(h, words, domain.registeredOn)],
              [titles.Order, order === null ? null : OrderLink(h, visit, order)],
              [domains.registrar, registrar === null ? null : moduleName(registrar, messages)],
              [own.syncedAt, domain.syncedAt === null ? null : Moment(h, words, domain.syncedAt)],
              [
                own.nameservers,
                Array.isReadonlyArrayEmpty(domain.nameservers)
                  ? null
                  : h.div(...Array.map(domain.nameservers, (host) => h.div.key(host).children(host))),
              ],
              [own.idProtection, domain.idProtection ? common.yes : common.no],
              [sales.notes, domain.notes === "" ? null : h.span.class("written").children(domain.notes)],
            ]),
            h.div.class("row").children(
              opening("edit", common.edit),
              isLiveDomain(domain.status) && opening("handover", sales.handover.link),
              visit.sees("Mailings") &&
                h.a
                  .class("button")
                  .attr("href", StaffRoute.Mailings.href({ search: { domain: id } }))
                  .children(texts.customers.customer.write),
              !isLiveDomain(domain.status) &&
                domain.status !== "pending" &&
                RemoveButton(h, {
                  props: {
                    subject: id,
                    label: sales.record.remove,
                    look: "bad",
                    doubt: { question: sales.record.question(name), consequence: sales.record.consequence },
                  },
                  onEmit: { Done: () => Message.Removed() },
                }),
            ),
          ),
          Array.isReadonlyArrayNonEmpty(actions) && Registrar(h, { props: { id, name: domain.name, actions } }),
          h.section.class("stack").children(
            h.h2(own.registrant),
            PartyLines(h, words, {
              name: nameOf(registrant),
              company: registrant.organization,
              address: domain.postal,
              country: registrant.address.country,
              taxId: "",
            }),
            Facts(h, [
              [own.email, h.a.attr("href", `mailto:${registrant.email}`).children(registrant.email)],
              [own.phone, h.a.attr("href", `tel:${registrant.phone}`).children(format.phone(registrant.phone))],
            ]),
          ),
        ];

        return Page(h, {
          props: { title: name },
          view: (page) =>
            h.article.class("stack stack-l").children(
              h.div.class("row").children(page.title(h.h1), DomainBadge(h, words, domain.status)),
              ...(form === undefined
                ? details()
                : [
                    DomainForms(h, {
                      key: form,
                      props: { domain, form },
                      onEmit: { Finished: () => Message.Finished() },
                    }),
                  ]),
            ),
        });
      });
    },
  })
  .pipe(Component.provide([GetDomain.layer, SetAutoRenew.layer, RemoveDomain.layer]));
