/** A domain: what state it is in, who it belongs to, and what can be done with it here and at its registrar. */
import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { keptFacts, withGaps } from "#components/CustomFields";
import { Verification } from "#components/domain/Verification";
import { LoadedPage } from "#components/Loaded";
import * as More from "#components/More";
import { Page } from "#components/Page";
import { PartyLines } from "#components/PartyLines";
import { Detail, Figures, Part } from "#components/Record";
import { Day, Facts, Moment } from "#components/Show";
import { DomainBadge } from "#components/Status";
import { Table } from "#components/Table";
import { Timeline } from "#components/Timeline";
import { type Wording, Words } from "#components/Words";
import type { DomainExtraView, DomainNotice } from "#domain/Domains";
import { DomainId } from "#domain/Ids";
import { nameOf } from "#domain/Registrant";
import { isLiveDomain } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { moduleName } from "#localization/Cells";

import { commands } from "../../Client.ts";
import { CustomerBeside } from "../../CustomerBar.ts";
import { CustomerLink, OrderLink } from "../../Links.ts";
import { NotesAbout } from "../../NotesAbout.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListWatched, watchEntryOf, watching, WatchRecord } from "../../Watch.ts";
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

const Deeds = More.make("DomainDeeds", DomainId, {
  ...watching((id: DomainId) => ({ _tag: "Domain", id })),
  remove: More.doing({
    command: RemoveDomain,
    args: (id: DomainId) => ({ params: { id } }),
    backTo: () => StaffRoute.Domains.href(),
  }),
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

const Message = UiSchema.TaggedEnum({ Finished: {} });

const { Domain: address } = Router.navigable(StaffRoute);

export const Domain = Html.component({
  name: "Domain",
  props: Schema.Struct({ route: StaffRoute.subset(["Domain"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    domain: { query: GetDomain, args: ({ props: { route } }) => ({ params: route.params }) },
    watched: { query: ListWatched, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: {
      Finished: ($) => $.run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { common, vocabulary } = messages;
      const { frame, logs, sales, titles } = texts;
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
                look: "text",
                doubt: { question: own.turnOffQuestion(name), consequence: own.turnOffConsequence },
              },
            })
          : RenewalButton(h, {
              key: "on",
              props: { subject: { id, isAutomatic: true }, label: own.turnOn, look: "text" },
            });

        const asking = (which: "handover" | "registry") =>
          StaffRoute.Domain.href({ params: { id }, search: { form: which } });
        const isLive = isLiveDomain(domain.status);
        const deeds = Deeds(h, {
          props: {
            subject: id,
            shown: 2,
            entries: [
              visit.may("services.change") && {
                label: common.edit,
                icon: "edit",
                href: StaffRoute.EditDomain.href({ params: { id } }),
              },
              visit.sees("WriteMail") && {
                label: texts.customers.customer.write,
                icon: "mail",
                href: StaffRoute.WriteMail.href({ search: { domain: id } }),
              },
              visit.sees("Whois") && {
                label: sales.whois.record,
                icon: "search",
                href: StaffRoute.Whois.href({ search: { name: domain.name } }),
              },
              watchEntryOf(texts, h.queries.watched, id),
              isLive &&
                visit.may("services.passwords") && {
                  label: sales.handover.link,
                  icon: "team",
                  href: asking("handover"),
                },
              !isLive &&
                domain.status !== "pending" && {
                  name: "remove",
                  label: sales.record.remove,
                  icon: "delete",
                  isBad: true,
                  doubt: { question: sales.record.question(name), consequence: sales.record.consequence },
                },
            ],
          },
        });

        return Page(h, {
          props: { title: name },
          view: (page) =>
            h.div.class("as-is").children(
              Detail(
                h,
                {
                  title: page.title(h.h1),
                  state: DomainBadge(h, words, domain.status),
                  actions: [deeds],
                  notices: [registrar === null && h.p.class("notice").children(own.noRegistrar)],
                  figures: Figures(h, [
                    [titles.Customer, CustomerLink(h, words, visit, customer)],
                    [domains.expiresOn, expiresOn === null ? null : Day(h, words, expiresOn)],
                    [sales.price, sales.priceFor(format.money(domain.recurring), format.count(domain.years))],
                    [
                      sales.priceChange.next,
                      domain.planned === null
                        ? null
                        : common.priceFrom(format.money(domain.planned.price), format.day(domain.planned.from)),
                    ],
                    [domains.registrar, registrar === null ? null : moduleName(registrar, words.naming)],
                  ]),
                  timeline: Timeline(h, words, isLive ? vocabulary.domainStatus[domain.status] : null, [
                    [sales.orderedOn, domain.registeredOn],
                    [sales.nextDue, domain.nextDue],
                    [domains.expiresOn, expiresOn],
                  ]),
                  aside: [
                    h.section.class("stack").children(
                      h.h2(own.renewal),
                      Facts(h, [
                        [own.autoRenew, h.div.class("row").children(domain.autoRenew ? own.isOn : own.isOff, renewal)],
                        [sales.first, format.money(domain.first)],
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
                      ]),
                    ),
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
                    order !== null &&
                      Part(
                        h,
                        { title: frame.related },
                        Facts(h, [
                          [titles.Order, OrderLink(h, visit, order)],
                          [sales.order.kind, vocabulary.domainKind[domain.kind]],
                        ]),
                      ),
                    CustomerBeside(h, { props: { customer } }),
                    NotesAbout(h, { props: { about: { _tag: "Domain", id: domain.id } } }),
                    domain.notes !== "" && Part(h, { title: sales.notes }, h.p.class("written").children(domain.notes)),
                  ],
                },
                Part(
                  h,
                  { title: own.registry.title },
                  Facts(h, [
                    [
                      own.nameservers,
                      Array.isReadonlyArrayEmpty(domain.nameservers)
                        ? null
                        : h.div(...Array.map(domain.nameservers, (host) => h.div.key(host).children(host))),
                    ],
                    [
                      messages.registry.nameLanguage,
                      domain.language === null ? null : format.language(domain.language),
                    ],
                    [own.syncedAt, domain.syncedAt === null ? null : Moment(h, words, domain.syncedAt)],
                  ]),
                ),
                Array.contains(actions, "verification") && Verification(h, { props: { id, email: registrant.email } }),
                Array.isReadonlyArrayNonEmpty(actions) && Registrar(h, { props: { id, name: domain.name, actions } }),
                isLiveDomain(domain.status) && visit.site.looksAtDomains && DomainLook(h, { props: { id } }),
                Array.isReadonlyArrayNonEmpty(domain.registryFields) &&
                  h.section
                    .class("stack")
                    .children(
                      h.div
                        .class("row-apart")
                        .children(
                          h.h2(messages.registry.asked.title),
                          visit.may("services.commands") && h.a.attr("href", asking("registry")).children(common.edit),
                        ),
                      Facts(h, withGaps(words, keptFacts(words, domain.registryFields))),
                    ),
                Array.isReadonlyArrayNonEmpty(proofs) &&
                  h.section.class("stack").children(
                    h.h2(own.notices.title),
                    Table(h, words, {
                      rows: proofs,
                      key: ({ id: notice, mail }) => `${notice} ${mail.recipient}`,
                      empty: { text: own.notices.none, add: null },
                      columns: [
                        { name: own.notices.message, cell: ({ message }) => own.notices.about[message] },
                        { name: domains.expiresOn, cell: (notice) => Day(h, words, notice.expiresOn) },
                        { name: own.notices.days, cell: ({ days }) => format.number(days), isNumber: true },
                        { name: logs.mails.to, cell: ({ mail }) => mail.recipient },
                        {
                          name: logs.when,
                          cell: ({ createdAt, mail }) => Moment(h, words, mail.sentAt ?? createdAt),
                        },
                        { name: logs.calls.result, cell: ({ mail }) => MailBadge(h, texts, mail) },
                      ],
                    }),
                  ),
              ),
              DomainForms(h, {
                props: { domain, form: form ?? null },
                onEmit: { Finished: () => Message.Finished() },
              }),
            ),
        });
      });
    },
  })
  .pipe(
    Component.provide([ListWatched.layer, WatchRecord.layer, GetDomain.layer, SetAutoRenew.layer, RemoveDomain.layer]),
  );
