/** An account at a mail server: how it does, what lets wsctl in, and what came and went through it. */
import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Copyable } from "#components/Copyable";
import * as Fields from "#components/Fields";
import { Front } from "#components/Front";
import { Leave } from "#components/Leave";
import { Loaded, LoadedPage } from "#components/Loaded";
import * as More from "#components/More";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Figures, Head, Part } from "#components/Record";
import { Breaking, Day, Facts, Moment, Status } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import type { MailConnection } from "#domain/Connections";
import { MailAccountId } from "#domain/Ids";
import { TimelineEntry } from "#domain/Logs";
import { consentPath, recordFor, serversOf } from "#domain/MailAccounts";
import { addressIn } from "#domain/Site";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { outcomeMoods, senderNameIn, subjectIn } from "../logs/IncomingParts.ts";
import { ListTimeline } from "../logs/LogParts.ts";
import { MailBadge } from "../logs/MailParts.ts";
import { ListDepartments } from "../support/Desk.ts";
import { LastDays, LastTest, State } from "./ConnectionParts.ts";
import { ConnectionTest } from "./ConnectionTest.ts";
import { Credentials } from "./Credentials.ts";
import {
  EditForm,
  EditMailAccount,
  filled,
  MailAccountInputs,
  SecretForm,
  secretLabel,
  serviceLabel,
  wantsConsent,
} from "./MailAccountForm.ts";

class GetMailAccount extends UiHttpApi.QueryService<GetMailAccount>()("staff/GetMailAccount", {
  ...queries,
  group: "setup",
  endpoint: "mailAccount",
}) {}
/** What did not reach its reader. Beside what came in, the page asks the logs twice. */
class ListUndelivered extends UiHttpApi.QueryService<ListUndelivered>()("staff/ListUndelivered", {
  ...queries,
  group: "logs",
  endpoint: "timeline",
}) {}
class AskConsent extends UiHttpApi.CommandService<AskConsent>()("staff/AskConsent", {
  ...commands,
  group: "setup",
  endpoint: "askConsent",
  invalidates: () => [],
}) {}
class RemoveMailAccount extends UiHttpApi.CommandService<RemoveMailAccount>()("staff/RemoveMailAccount", {
  ...commands,
  group: "setup",
  endpoint: "removeMailAccount",
}) {}

const args = (id: MailAccountId) => ({ params: { id } });
const ConsentButton = Action.make("ConsentButton", MailAccountId, { command: AskConsent, args });
const Menu = More.make("Menu", MailAccountId, {
  remove: More.doing({
    command: RemoveMailAccount,
    needs: "settings.delete",
    args,
    backTo: () => StaffRoute.Connections.href({ search: { kind: "mail" } }),
  }),
});

/** How many of the last mails the page shows. */
const mailsShown = 10;

const Message = UiSchema.TaggedEnum({ Asked: { url: Schema.URLFromString }, Saved: {} });

const { MailAccount: address } = Router.navigable(StaffRoute);

export const MailAccount = Html.component({
  name: "MailAccount",
  props: Schema.Struct({ route: StaffRoute.subset(["MailAccount"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    connection: { query: GetMailAccount, args: ({ props: { route } }) => ({ params: route.params }) },
    departments: { query: ListDepartments, args: () => ({}) },
    arrivals: {
      query: ListTimeline,
      args: ({ props: { route }, reads: { visit } }) =>
        visit.sees("Log") ? { query: { kind: "Incoming" as const, mailAccountId: route.params.id } } : undefined,
    },
    undelivered: {
      query: ListUndelivered,
      args: ({ props: { route }, reads: { visit } }) =>
        visit.sees("Log")
          ? { query: { kind: "Mail" as const, only: "failed" as const, mailAccountId: route.params.id } }
          : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: {
      Asked: ($, { url }) => $.run(Leave.make({ to: url.href }).pipe(Command.asNoop)),
      Saved: ($) => $.run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { catalog, connections, logs, setup } = texts;
      const own = setup.mailAccounts;
      const { format, messages, translate } = words;
      const { common } = messages;
      const { params, search } = h.props.route;
      const { id } = params;
      const here = StaffRoute.MailAccount.href({ params });

      /** What came into the mailbox, and what became of it. */
      const arrivals = () =>
        Part(
          h,
          {
            title: own.arrivals,
            more: h.a
              .attr("href", StaffRoute.Log.href({ search: { kind: "Incoming", mailAccountId: id } }))
              .children(common.all),
          },
          Loaded(h, words, h.queries.arrivals, ({ entries }) =>
            Table(h, words, {
              rows: Array.take(Array.filter(entries, TimelineEntry.guards.Incoming), mailsShown),
              key: (mail) => mail.id,
              empty: { add: null },
              columns: [
                { name: logs.when, isShort: true, cell: ({ createdAt }) => Moment(h, words, createdAt) },
                { name: logs.incoming.from, cell: (mail) => Breaking(h, senderNameIn(texts, mail)) },
                {
                  name: texts.support.tickets.subject,
                  isName: true,
                  cell: (mail) =>
                    h.a
                      .attr("href", StaffRoute.LogEntry.href({ params: { id: mail.id } }))
                      .children(subjectIn(texts, mail)),
                },
                {
                  name: logs.calls.result,
                  cell: ({ outcome, reason, ticket }) =>
                    ticket !== null && visit.sees("Ticket")
                      ? h.a.attr("href", StaffRoute.Ticket.href({ params: { id: ticket.id } })).children(ticket.number)
                      : Status(
                          h,
                          outcomeMoods[outcome],
                          reason === null ? logs.incoming.outcomes[outcome] : logs.incoming.reasons[reason],
                        ),
                },
              ],
            }),
          ),
        );

      /** What wsctl sent and nobody got. */
      const undelivered = () =>
        Part(
          h,
          {
            title: own.undelivered,
            more: h.a
              .attr("href", StaffRoute.Log.href({ search: { kind: "Mail", only: "failed", mailAccountId: id } }))
              .children(common.all),
          },
          Loaded(h, words, h.queries.undelivered, ({ entries }) =>
            Table(h, words, {
              rows: Array.take(Array.filter(entries, TimelineEntry.guards.Mail), mailsShown),
              key: (mail) => mail.id,
              empty: { add: null },
              columns: [
                { name: logs.when, isShort: true, cell: ({ createdAt }) => Moment(h, words, createdAt) },
                { name: logs.mails.to, cell: ({ recipient }) => Breaking(h, recipient) },
                {
                  name: texts.support.tickets.subject,
                  isName: true,
                  cell: (mail) =>
                    h.a.attr("href", StaffRoute.LogEntry.href({ params: { id: mail.id } })).children(mail.subject),
                },
                { name: logs.calls.result, isShort: true, cell: (mail) => MailBadge(h, texts, mail) },
              ],
            }),
          ),
        );

      /** What the domain says of who may send for it, and what it could say where it says nothing. */
      const records = ({ account, records: known }: MailConnection) =>
        known !== null &&
        Part(
          h,
          { title: own.records },
          Table(h, words, {
            rows: known,
            key: ({ proof }) => proof,
            empty: { add: null },
            columns: [
              { name: own.record, isShort: true, cell: ({ proof }) => proof },
              { name: setup.name, cell: ({ name }) => Breaking(h, name) },
              {
                name: own.value,
                cell: ({ proof, text }) => {
                  const value = text ?? recordFor(proof, account);
                  return value === null ? "–" : h.code(Copyable(h, { key: proof, props: { text: value } }));
                },
              },
              {
                name: setup.state,
                isShort: true,
                cell: ({ text }) => (text === null ? Status(h, "warn", own.missing) : Status(h, "good", own.found)),
              },
            ],
          }),
        );

      return LoadedPage(h, words, h.queries.connection, (known) => {
        const { account, dueAt, returned, secrets, standing, today } = known;
        const { address: title, departmentId, isOpen, sends, service } = account;
        const { imap, smtp } = serversOf(service);
        const reads = departmentId !== null;
        const secretName = secretLabel(texts, service);

        const consent = (look: "main" | "side") =>
          ConsentButton(h, {
            key: "consent",
            props: { subject: id, label: isOpen ? own.consentAgain : own.consent, look },
            onEmit: { Done: ({ result }) => Message.Asked({ url: result }) },
          });
        const edit = () =>
          Loaded(h, words, h.queries.departments, (departments) =>
            EditForm(h, {
              props: { subject: id, initial: filled(account) },
              onEmit: { Sent: () => Message.Saved() },
              view: (form) =>
                MailAccountInputs(h, words, texts, form, {
                  departments,
                  isStored: true,
                  site: visit.site,
                  back: here,
                }),
            }),
          );
        const exchange = () =>
          SecretForm(h, {
            props: { subject: id, initial: { ...filled(account), secretEndsOn: null } },
            onEmit: { Sent: () => Message.Saved() },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                fields.secret(fields.cell("secret"), { label: connections.newSecret, isStored: false }),
                fields.optionalDay(fields.cell("secretEndsOn"), { label: connections.endsOn }),
                fields.finish(connections.replace, here),
              );
            },
          });
        /** What is in front of the page, with what it is called. */
        const front = {
          edit: { title, form: edit },
          secret: { title: connections.replacing(secretName), form: exchange },
        } as const;
        const shown = search.do === undefined ? null : front[search.do];

        return Page(h, {
          props: { title },
          view: (page) =>
            h.section
              .key(id)
              .class("stack stack-l")
              .children(
                Head(h, {
                  title: page.title(h.h1),
                  state: State(h, words, texts, standing),
                  about: serviceLabel(texts, service._tag),
                  actions: [
                    // Before that there is nothing that could be tested.
                    isOpen
                      ? ConnectionTest(h, {
                          props: { connection: { _tag: "Mail", id }, name: title, look: "main" },
                        })
                      : consent("main"),
                    Opening(h, {
                      key: "edit",
                      props: {
                        label: common.edit,
                        href: StaffRoute.MailAccount.href({ params, search: { do: "edit" } }),
                      },
                    }),
                    isOpen && wantsConsent(service) && consent("side"),
                    Menu(h, {
                      props: {
                        subject: id,
                        entries: [
                          {
                            name: "remove",
                            label: common.remove,
                            icon: "delete",
                            isBad: true,
                            doubt: { question: catalog.question(title), consequence: catalog.consequence },
                          },
                        ],
                      },
                    }),
                  ],
                }),
                Figures(h, [
                  [
                    connections.succeededAt,
                    standing.succeededAt === null ? "–" : Moment(h, words, standing.succeededAt),
                  ],
                  [own.receivedToday, reads ? format.number(today.received) : null],
                  [own.unreadToday, reads ? format.number(today.unread) : null],
                  [own.nextAt, dueAt === null ? null : Moment(h, words, dueAt)],
                  [own.sentToday, sends ? format.number(today.sent) : null],
                  [own.returned, sends ? format.number(returned) : null],
                  [connections.endsOn, standing.secretEndsOn === null ? null : Day(h, words, standing.secretEndsOn)],
                ]),
                LastDays(h, words, texts, standing.days),
                h.div
                  .class("columns columns-l")
                  .children(
                    LastTest(h, words, texts, standing.test),
                    h.section
                      .class("card stack")
                      .children(
                        h.h2(connections.configuration),
                        Facts(h, [
                          [
                            setup.servers.username,
                            "username" in service && service.username !== "" ? service.username : null,
                          ],
                          [own.hostname.imap, imap === null ? null : imap.hostname],
                          [own.hostname.smtp, smtp === null ? null : smtp.hostname],
                          [
                            own.department,
                            reads
                              ? Loaded(h, words, h.queries.departments, (departments) =>
                                  h.span(
                                    ...Array.flatMap(departments, (one) =>
                                      one.id === departmentId ? [translate(one.name)] : [],
                                    ),
                                  ),
                                )
                              : own.unread,
                          ],
                          [own.sends, sends ? common.yes : common.no],
                          ...("clientId" in service
                            ? [
                                [
                                  own.clientId,
                                  Copyable(h, { key: "client", props: { text: service.clientId } }),
                                ] as const,
                                [
                                  own.register,
                                  Copyable(h, { key: "address", props: { text: addressIn(visit.site, consentPath) } }),
                                ] as const,
                              ]
                            : []),
                        ]),
                      ),
                  ),
                Credentials(h, words, texts, {
                  secrets,
                  labelOf: (name) => (name === "grant" ? own.granted : secretName),
                  // The consent is given at the provider.
                  replacing: (name) =>
                    name === "grant" ? null : StaffRoute.MailAccount.href({ params, search: { do: "secret" } }),
                }),
                reads && visit.sees("Log") && arrivals(),
                records(known),
                sends && visit.sees("Log") && undelivered(),
                Front(h, {
                  props: { title: shown === null ? null : shown.title, name: "do" },
                  slots: { form: h.div.key(search.do ?? "none").children(shown === null ? null : shown.form()) },
                }),
              ),
        });
      });
    },
  })
  .pipe(
    Component.provide([
      GetMailAccount.layer,
      ListDepartments.layer,
      ListTimeline.layer,
      ListUndelivered.layer,
      AskConsent.layer,
      RemoveMailAccount.layer,
      EditMailAccount.layer,
    ]),
  );
