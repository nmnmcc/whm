/** An entry of a log with all that it says, and what else belongs to the same occasion. */
import { Array, DateTime, Duration, Option, Record, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Copyable } from "#components/Copyable";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Figures, Head, Part } from "#components/Record";
import { Moment, Status } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import * as EuropeanUnion from "#domain/EuropeanUnion";
import { codeOf, TimelineView } from "#domain/Logs";
import type { Matter } from "#domain/Matter";
import type { NamedModules } from "#domain/Modules";
import { moduleName } from "#localization/Cells";

import { queries } from "../../Client.ts";
import { CustomerLink, modulePlace, type ModulePlace, pageOf } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { MailAgain } from "../customers/MailAgain.ts";
import { placeOf, senderIn } from "./IncomingParts.ts";
import { actorOf, entryName, EntryState, LogRows } from "./LogParts.ts";
import { MailText, MailTrouble } from "./MailParts.ts";
import { blockLayer, BlockSender, MailTicket } from "./MailTicket.ts";
import { TroubleText } from "./TroubleText.ts";

class GetEntry extends UiHttpApi.QueryService<GetEntry>()("staff/GetLogEntry", {
  ...queries,
  group: "logs",
  endpoint: "timelineEntry",
}) {}

/** Every system that wsctl asks, with the page on which it is set up. */
const placesOf = (named: NamedModules): Readonly<Record<string, ModulePlace>> => ({
  ...Record.map(named, ({ kind }, name) => modulePlace[kind](name)),
  [EuropeanUnion.database]: { tag: "TaxRules", href: StaffRoute.TaxRules.href() },
});

/** What was in front of the page is done. */
const Message = UiSchema.TaggedEnum({ Left: {} });

const { LogEntry: address } = Router.navigable(StaffRoute);

export const LogEntry = Html.component({
  name: "LogEntry",
  props: Schema.Struct({ route: StaffRoute.subset(["LogEntry"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { found: { query: GetEntry, args: ({ props: { route } }) => ({ params: route.params }) } },
})
  .make({
    init: () => null,
    update: { Left: ($) => $.run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)) },
    view: (h) => {
      const { route } = h.props;
      const { texts, visit, words } = h.reads;
      const { logs: own, titles } = texts;
      const { calls, incoming, mails, mistakes } = own;
      const { block } = texts.support.ticket;
      const { device } = words.messages.entrance.security.devices;
      const { format } = words;
      const link = (tag: StaffRoute["_tag"], href: string, name: string) =>
        visit.sees(tag) ? h.a.attr("href", href).children(name) : name;
      const text = (title: string, content: string) =>
        Part(
          h,
          { title, more: Copyable(h, { key: title, props: { text: content, isAlone: true } }) },
          h.pre.class("card").children(content),
        );
      const objects = (matters: ReadonlyArray<Matter>) =>
        h.span.class("row").children(
          ...Array.map(matters, (matter) => {
            const { href, tag } = pageOf(matter);
            return h.span.key(matter.id).children(link(tag, href, titles[tag]));
          }),
        );

      const ofCustomer = ({ customer }: Pick<TimelineView, "customer">) =>
        [titles.Customer, customer === null ? null : CustomerLink(h, words, visit, customer)] as const;

      /** Who, for whom and when, as nearly every entry has it. */
      const known = (entry: TimelineView) =>
        [
          ofCustomer(entry),
          [
            entry._tag === "Incoming" ? incoming.from : own.by,
            entry._tag === "Incoming" ? senderIn(texts, entry) : actorOf(h.reads, entry),
          ],
          [own.when, Moment(h, words, entry.createdAt)],
        ] as const;

      const figures = TimelineView.match({
        Activity: (entry) =>
          Figures(h, [
            ...known(entry),
            [
              own.person,
              entry.person === null
                ? null
                : link("User", StaffRoute.User.href({ params: { id: entry.person.id } }), entry.person.name),
            ],
            [own.address, entry.ip],
          ]),
        Call: (entry) => {
          const name = moduleName(entry.module, words.naming);
          return Figures(h, [
            ...known(entry),
            [
              own.failures.system,
              Option.match(Record.get(placesOf(words.naming.modules), entry.module), {
                onNone: () => name,
                onSome: ({ href, tag }) => link(tag, href, name),
              }),
            ],
            [own.daily.subject, Array.isReadonlyArrayEmpty(entry.matters) ? null : objects(entry.matters)],
            [calls.took, entry.took === null ? null : format.duration(Duration.millis(entry.took))],
          ]);
        },
        Mail: (entry) => Figures(h, [...known(entry), [mails.to, entry.recipient]]),
        Incoming: (entry) => {
          const { answers, filter, reason, recipient, ticket } = entry;
          const place = placeOf(reason);
          return Figures(h, [
            ...known(entry),
            [mails.to, recipient],
            [
              incoming.ticket,
              ticket === null
                ? null
                : link("Ticket", StaffRoute.Ticket.href({ params: { id: ticket.id } }), ticket.number),
            ],
            [
              incoming.answers,
              answers === null
                ? null
                : h.a.attr("href", StaffRoute.LogEntry.href({ params: { id: answers.id } })).children(answers.subject),
            ],
            [
              incoming.reason,
              reason === null
                ? null
                : place === null
                  ? incoming.reasons[reason]
                  : link(place.tag, place.href, incoming.reasons[reason]),
            ],
            [incoming.filter, filter],
          ]);
        },
        Failure: (entry) =>
          Figures(h, [...known(entry), [texts.sales.service.failed.attempts, format.number(entry.tries)]]),
        Mistake: (entry) =>
          Figures(h, [
            ofCustomer(entry),
            [own.when, Moment(h, words, entry.createdAt)],
            [device, words.messages.device(entry.device)],
            [mistakes.version, entry.version],
            [mistakes.trace, h.code(entry.trace)],
          ]),
      });

      const content = TimelineView.match({
        Activity: () => null,
        Call: ({ attempts, id: current, request, response }) =>
          h.div.class("stack stack-l").children(
            h.div.class("columns columns-l").children(text(calls.request, request), text(calls.response, response)),
            attempts.length > 1 &&
              Array.isReadonlyArrayNonEmpty(attempts) &&
              Part(
                h,
                { title: calls.same },
                Table(h, words, {
                  rows: attempts,
                  key: ({ id }) => id,
                  columns: [
                    {
                      name: own.when,
                      cell: ({ createdAt, id }) =>
                        h.a
                          .attr("href", StaffRoute.LogEntry.href({ params: { id } }))
                          .attr("aria-current", id === current ? "true" : undefined)
                          .children(Moment(h, words, createdAt)),
                    },
                    {
                      name: calls.result,
                      isShort: true,
                      cell: ({ failed }) =>
                        failed ? Status(h, "bad", calls.failed) : Status(h, "good", calls.succeeded),
                    },
                    {
                      name: calls.took,
                      isNumber: true,
                      cell: ({ took }) => (took === null ? null : format.duration(Duration.millis(took))),
                    },
                  ],
                }),
              ),
          ),
        Mail: (mail) => h.div.class("stack").children(MailTrouble(h, h.reads, mail), MailText(h, mail)),
        Incoming: ({ message, ...mail }) => {
          const said = message !== "" && h.div.class("card written").children(message);
          // Whoever wrote it can be answered, unless it says nothing of them or nothing at all.
          const canOpen =
            (mail.outcome === "refused" || mail.outcome === "ignored") &&
            mail.sender !== null &&
            `${mail.subject}${message}` !== "" &&
            visit.may("support.change");
          return canOpen
            ? h.div.class("columns columns-l").children(h.div(said), MailTicket(h, { props: { mail } }))
            : h.div(said);
        },
        Failure: ({ id, task, trouble }) =>
          Part(
            h,
            {
              title: own.daily.trouble,
              more: h.a.attr("href", StaffRoute.Failure.href({ params: { id } })).children(titles.Failure),
            },
            TroubleText(h, h.reads, trouble, task),
          ),
        Mistake: (mistake) =>
          h.div.class("stack stack-l").children(
            text(mistakes.journal, `journalctl -u wsctl --grep=code=${codeOf(mistake.trace)}`),
            // The time of which this page tells is not enough for a list.
            mistake.times > 1 &&
              Array.isReadonlyArrayNonEmpty(mistake.latest) &&
              Part(
                h,
                { title: mistakes.times },
                Figures(h, [
                  [mistakes.times, format.number(mistake.times)],
                  [mistakes.customers, format.number(mistake.customers)],
                  [mistakes.first, Moment(h, words, mistake.firstAt)],
                  [mistakes.last, Moment(h, words, mistake.lastAt)],
                ]),
                Table(h, words, {
                  rows: mistake.latest,
                  key: ({ id }) => id,
                  columns: [
                    {
                      name: own.when,
                      cell: ({ createdAt, id }) =>
                        h.a
                          .attr("href", StaffRoute.LogEntry.href({ params: { id } }))
                          .attr("aria-current", id === mistake.id ? "true" : undefined)
                          .children(Moment(h, words, createdAt)),
                    },
                    {
                      name: titles.Customer,
                      cell: ({ customer }) => (customer === null ? null : CustomerLink(h, words, visit, customer)),
                    },
                    { name: device, cell: (one) => words.messages.device(one.device) },
                    { name: mistakes.code, isShort: true, cell: ({ trace }) => h.code(codeOf(trace)) },
                  ],
                }),
              ),
          ),
      });

      return LoadedPage(h, words, h.queries.found, ({ entry, occasion, related }) =>
        Page(h, {
          props: { title: entryName(h.reads)(entry) },
          view: (page) =>
            h.article.class("stack stack-l").children(
              Head(h, {
                title: page.title(h.h1),
                state: EntryState(h, texts, entry),
                about: own.kinds[entry._tag],
                actions: [
                  entry._tag === "Mail" &&
                    entry.customer !== null &&
                    Array.isReadonlyArrayNonEmpty(entry.languages) &&
                    visit.may("customers.change") &&
                    LinkButton(h, {
                      label: mails.again,
                      icon: "send",
                      href: StaffRoute.LogEntry.href({ params: route.params, search: { do: "resend" } }),
                    }),
                  // What the makers of wsctl need to know of it, which are the same words for everyone.
                  entry._tag === "Mistake" &&
                    Copyable(h, {
                      props: {
                        label: words.messages.common.copy,
                        text: Array.join(
                          [
                            codeOf(entry.trace),
                            entry.trace,
                            `wsctl ${entry.version}`,
                            `${entry.method} ${entry.path}`,
                            DateTime.formatIso(entry.createdAt),
                          ],
                          "\n",
                        ),
                      },
                    }),
                  entry._tag === "Incoming" &&
                    entry.sender !== null &&
                    entry.reason !== "filtered" &&
                    BlockSender(h, {
                      props: {
                        subject: entry.sender,
                        label: block.label,
                        doubt: { question: block.question(entry.sender), consequence: block.consequence },
                        success: block.blocked,
                      },
                    }),
                ],
              }),
              entry._tag === "Mail" &&
                entry.customer !== null &&
                Array.isReadonlyArrayNonEmpty(entry.languages) &&
                MailAgain(h, {
                  props: {
                    customerId: entry.customer.id,
                    mail: entry,
                    isOpen: route.search.do === "resend",
                    back: StaffRoute.LogEntry.href({ params: route.params }),
                  },
                  onEmit: { Sent: () => Message.Left() },
                }),
              figures(entry),
              content(entry),
              Array.isReadonlyArrayNonEmpty(related) &&
                Part(
                  h,
                  {
                    title: own.related,
                    more:
                      occasion !== null &&
                      h.a
                        .attr("href", StaffRoute.Log.href({ search: { occasion } }))
                        .children(words.messages.common.all),
                  },
                  LogRows(h, h.reads, related),
                ),
            ),
        }),
      );
    },
  })
  .pipe(Component.provide([GetEntry.layer, blockLayer]));
