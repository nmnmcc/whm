/** A domain: what state it is in, who it belongs to, and what can be done with it here and at its registrar. */
import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { keptFacts, withGaps } from "#components/CustomFields";
import { Verification } from "#components/domain/Verification";
import { LoadedPage } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { PartyLines } from "#components/PartyLines";
import { Day, Facts, Moment } from "#components/Show";
import { DomainBadge } from "#components/Status";
import { Table } from "#components/Table";
import { Words, type Wording } from "#components/Words";
import type { DomainExtraView, DomainNotice } from "#domain/Domains";
import { DomainId } from "#domain/Ids";
import type { Permission } from "#domain/Permission";
import { nameOf } from "#domain/Registrant";
import { isLiveDomain } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { moduleName } from "#localization/Cells";

import { commands } from "../../Client.ts";
import { CustomerBar } from "../../CustomerBar.ts";
import { OrderLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { MailBadge } from "../logs/MailParts.ts";
import { DomainForms } from "./DomainForms.ts";
import { DomainLook } from "./DomainLook.ts";
import { GetDomain } from "./GetDomain.ts";
import { Registrar } from "./Registrar.ts";

class RemoveDomain extends UiHttpApi.CommandService<RemoveDomain>()("staff/RemoveDomain", {
  ...commands,
  group: "staffDomains",
  endpoint: "removeRecord",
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

type Mail = DomainNotice["mails"][number];
/** Stands for the mails of a notice that is not sent yet. */
const unsent: Mail = { recipient: "", sentAt: null, error: null, returned: null };

/** Each reader of a notice is a proof of its own. */
const proofsOf = ({ mails, ...notice }: DomainNotice) => {
  const proofs: ReadonlyArray<Mail> = Array.isReadonlyArrayEmpty(mails) ? [unsent] : mails;
  return Array.map(proofs, (mail) => ({ ...notice, mail }));
};

/** An extra with its price, and what becomes of it. */
const ExtraLine = (
  { format, messages }: Wording,
  own: StaffTexts["sales"]["domain"],
  { endsOn, extra, status, yearly }: DomainExtraView,
): string => {
  const { domainExtra, extraStatus } = messages.vocabulary;
  return format.list([
    own.extra(domainExtra[extra], format.money(yearly)),
    endsOn === null ? extraStatus[status] : own.endsOn(format.day(endsOn)),
  ]);
};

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
      const { logs, sales, titles } = texts;
      const { domains, domain: own } = sales;
      const { form } = h.props.route.search;

      return LoadedPage(h, words, h.queries.domain, (domain) => {
        const { actions, customer, expiresOn, id, order, registrant, registrar } = domain;
        const name = format.host(domain.name);
        const proofs = Array.flatMap(domain.notices, proofsOf);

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

        const opening = (which: "edit" | "handover" | "registry", label: string, needs: Permission) =>
          Opening(h, {
            key: which,
            props: { label, href: StaffRoute.Domain.href({ params: { id }, search: { form: which } }), needs },
          });

        const details = () => [
          registrar === null && h.p.class("notice").children(own.noRegistrar),
          h.section.class("stack").children(
            Facts(h, [
              [domains.expiresOn, expiresOn === null ? null : Day(h, words, expiresOn)],
              [own.autoRenew, h.div.class("row").children(domain.autoRenew ? own.isOn : own.isOff, renewal)],
              [sales.nextDue, Day(h, words, domain.nextDue)],
              [sales.price, sales.priceFor(format.money(domain.recurring), format.count(domain.years))],
              [sales.first, format.money(domain.first)],
              [sales.order.kind, vocabulary.domainKind[domain.kind]],
              [sales.orderedOn, Day(h, words, domain.registeredOn)],
              [titles.Order, order === null ? null : OrderLink(h, visit, order)],
              [domains.registrar, registrar === null ? null : moduleName(registrar, words.naming)],
              [own.syncedAt, domain.syncedAt === null ? null : Moment(h, words, domain.syncedAt)],
              [own.language, domain.language === null ? null : format.language(domain.language)],
              [
                sales.whois.record,
                h.a.attr("href", StaffRoute.Whois.href({ search: { name: domain.name } })).children(name),
              ],
              [
                own.nameservers,
                Array.isReadonlyArrayEmpty(domain.nameservers)
                  ? null
                  : h.div(...Array.map(domain.nameservers, (host) => h.div.key(host).children(host))),
              ],
              [
                own.extras,
                Array.isReadonlyArrayEmpty(domain.extras)
                  ? null
                  : h.div(
                      ...Array.map(domain.extras, (extra) =>
                        h.div.key(extra.extra).children(ExtraLine(words, own, extra)),
                      ),
                    ),
              ],
              [sales.notes, domain.notes === "" ? null : h.span.class("written").children(domain.notes)],
            ]),
            h.div.class("row").children(
              opening("edit", common.edit, "services.change"),
              isLiveDomain(domain.status) && opening("handover", sales.handover.link, "services.passwords"),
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
          Array.contains(actions, "verification") && Verification(h, { props: { id, email: registrant.email } }),
          Array.isReadonlyArrayNonEmpty(actions) && Registrar(h, { props: { id, name: domain.name, actions } }),
          isLiveDomain(domain.status) && visit.site.looksAtDomains && DomainLook(h, { props: { id } }),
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
              [
                words.messages.registry.person.email,
                h.a.attr("href", `mailto:${registrant.email}`).children(registrant.email),
              ],
              [
                words.messages.registry.person.phone,
                h.a.attr("href", `tel:${registrant.phone}`).children(format.phone(registrant.phone)),
              ],
            ]),
          ),
          Array.isReadonlyArrayNonEmpty(domain.registryFields) &&
            h.section
              .class("stack")
              .children(
                h.h2(messages.registry.asked.title),
                Facts(h, withGaps(words, keptFacts(words, domain.registryFields))),
                h.div.class("row").children(opening("registry", common.edit, "services.commands")),
              ),
          h.section.class("stack").children(
            h.h2(own.notices.title),
            Table(h, words, {
              rows: proofs,
              key: ({ id: notice, mail }) => `${notice} ${mail.recipient}`,
              empty: { text: own.notices.none, add: null },
              columns: [
                { name: own.notices.message, cell: ({ message }) => own.notices.about[message] },
                { name: domains.expiresOn, cell: (notice) => Day(h, words, notice.expiresOn), needsName: true },
                { name: own.notices.days, cell: ({ days }) => format.number(days), isNumber: true, needsName: true },
                { name: logs.mails.to, cell: ({ mail }) => mail.recipient },
                { name: logs.mails.date, cell: ({ createdAt, mail }) => Moment(h, words, mail.sentAt ?? createdAt) },
                { name: logs.mails.state, cell: ({ mail }) => MailBadge(h, texts, mail) },
              ],
            }),
          ),
        ];

        return Page(h, {
          props: { title: name },
          view: (page) =>
            h.article.class("stack stack-l").children(
              h.div.class("row").children(page.title(h.h1), DomainBadge(h, words, domain.status)),
              CustomerBar(h, customer),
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
