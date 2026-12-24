/** One piece of work that wsctl has given up: each time that it was tried, what it was to do, and what came back. */
import { Array, Duration, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LinkButton } from "#components/Button";
import { Radios } from "#components/Control";
import { Front } from "#components/Front";
import { Loaded, LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Beside, Figures, Head, Part } from "#components/Record";
import { Facts, Moment, Status } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import type { ConnectionKind } from "#domain/Connections";
import { FailureId, ServiceId } from "#domain/Ids";
import type { Task } from "#domain/Job";
import type { FailureView } from "#domain/Logs";
import { Matter } from "#domain/Matter";
import type { StaffServiceView } from "#domain/Services";

import { commands, queries } from "../../Client.ts";
import { connectionsOf, CustomerLink, OrderLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ByHand, SetupAgain } from "../sales/FailedSetup.ts";
import { GetService } from "../sales/GetService.ts";
import { RetryButton } from "./Retry.ts";
import { objectName, TroubleText, workName } from "./TroubleText.ts";

const group = "logs";

class GetFailure extends UiHttpApi.QueryService<GetFailure>()("staff/GetFailure", {
  ...queries,
  group,
  endpoint: "failure",
}) {}
class DismissFailure extends UiHttpApi.CommandService<DismissFailure>()("staff/DismissFailure", {
  ...commands,
  group,
  endpoint: "dismiss",
}) {}

const DismissButton = Action.make("DismissButton", FailureId, {
  command: DismissFailure,
  needs: "settings.change",
  args: (id) => ({ params: { id } }),
});

interface Place {
  readonly tag: "Backups" | "Connections" | "Files" | "Plugins" | "Servers";
  readonly href: string;
}

const connected = (kind: ConnectionKind): Place => ({ tag: "Connections", href: connectionsOf(kind) });
const panel: Place = { tag: "Servers", href: StaffRoute.Servers.href() };
const backups: Place = { tag: "Backups", href: StaffRoute.Backups.href() };

/** Where the other system is set up that has a part in a work, and so may be what stands against it. */
const places: Readonly<Record<Task, Place | null>> = {
  create: panel,
  createSilently: panel,
  change: panel,
  suspendOverdue: panel,
  unsuspendPaid: panel,
  terminateOverdue: panel,
  terminateRequested: panel,
  terminateWithdrawn: panel,
  terminateOnDay: panel,
  suspendWithParent: panel,
  unsuspendWithParent: panel,
  terminateWithParent: panel,
  suspendLimit: panel,
  unsuspendLimit: panel,
  unsuspendOnDay: panel,
  rekey: panel,
  links: panel,
  usage: panel,
  compare: panel,
  alignStatus: panel,
  endTrial: panel,
  register: connected("registrar"),
  transfer: connected("registrar"),
  renew: connected("registrar"),
  sync: connected("registrar"),
  nameservers: connected("registrar"),
  contacts: connected("registrar"),
  idProtection: connected("registrar"),
  forwards: connected("registrar"),
  charge: connected("gateway"),
  book: connected("gateway"),
  forget: connected("gateway"),
  deliver: connected("accessPoint"),
  mail: connected("mail"),
  tell: connected("hook"),
  taxId: connected("authority"),
  taxIds: connected("authority"),
  hear: { tag: "Plugins", href: StaffRoute.Plugins.href() },
  move: { tag: "Files", href: StaffRoute.Files.href() },
  backup: backups,
  prune: backups,
  taxRates: null,
  mailbox: null,
  file: null,
  look: null,
  daily: null,
};

/** The page of what the work was about. */
const pageOf = Matter.match({
  Order: ({ id }) => ({ tag: "Order", href: StaffRoute.Order.href({ params: { id } }) }) as const,
  Quote: ({ id }) => ({ tag: "Quote", href: StaffRoute.Quote.href({ params: { id } }) }) as const,
  Ticket: ({ id }) => ({ tag: "Ticket", href: StaffRoute.Ticket.href({ params: { id } }) }) as const,
  Project: ({ id }) => ({ tag: "Project", href: StaffRoute.Project.href({ params: { id } }) }) as const,
  Payment: ({ id }) => ({ tag: "Transactions", href: StaffRoute.Transaction.href({ params: { id } }) }) as const,
  Server: ({ id }) => ({ tag: "Server", href: StaffRoute.Server.href({ params: { id } }) }) as const,
  Service: ({ id }) => ({ tag: "Service", href: StaffRoute.Service.href({ params: { id } }) }) as const,
  Domain: ({ id }) => ({ tag: "Domain", href: StaffRoute.Domain.href({ params: { id } }) }) as const,
  Invoice: ({ id }) => ({ tag: "Invoice", href: StaffRoute.Invoice.href({ params: { id } }) }) as const,
  Customer: ({ id }) => ({ tag: "Customer", href: StaffRoute.Customer.href({ params: { id } }) }) as const,
  MailAccount: ({ id }) => ({ tag: "MailAccount", href: StaffRoute.MailAccount.href({ params: { id } }) }) as const,
});

/** The service that was to be set up, if it was about that. Only of this can staff correct what is tried. */
const setupOf = ({ matter, task }: FailureView): ServiceId | null =>
  matter?._tag === "Service" && (task === "create" || task === "createSilently") ? matter.id : null;

const { Health: health, Service: servicePage } = Router.navigable(StaffRoute);

const Fate = Schema.Literals(["pending", "active"]);
const Dismissed = UiSchema.TaggedEnum({ Chosen: { fate: Fate }, Dismissed: {}, Made: {} });
const Settled = UiSchema.TaggedEnum({ Dismissed: {}, Made: {} });

/** Does without the setting up of a service: it goes on waiting, or somebody has done it by hand. */
const DismissSetup = Html.component({
  name: "DismissSetup",
  props: Schema.Struct({ id: FailureId, serviceId: ServiceId }),
  model: Schema.Struct({ fate: Fate }),
  message: Dismissed,
  events: Settled,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { service: { query: GetService, args: ({ props: { serviceId } }) => ({ params: { id: serviceId } }) } },
})
  .make({
    init: () => ({ fate: "pending" }),
    update: {
      Chosen: (_, { fate }) => ({ fate }),
      Dismissed: ($) => $.emit(Settled.Dismissed()),
      Made: ($) => $.emit(Settled.Made()),
    },
    view: (h, { fate }) => {
      const { texts, visit, words } = h.reads;
      const { failures: own } = texts.logs;
      const { common, vocabulary } = words.messages;
      const { id } = h.props;
      const back = StaffRoute.Failure.href({ params: { id } });

      const waiting = h.div.class("stack").children(
        h.p.class("faint small").children(own.consequence),
        h.div.class("row").children(
          DismissButton(h, {
            props: { subject: id, label: own.dismiss, look: "main" },
            onEmit: { Done: () => Dismissed.Dismissed() },
          }),
          LinkButton(h, { label: common.cancel, href: back }),
        ),
      );
      /** An order is cancelled as a whole, where one sees all of it and what is paid back. */
      const cancelling = ({ order }: StaffServiceView) => {
        if (order === null || !visit.sees("Order") || !visit.may("orders.change")) return null;
        const href = StaffRoute.Order.href({ params: { id: order.id }, search: { form: "cancel" } });
        return h.p(h.a.attr("href", href).children(own.cancelOrder));
      };

      return Loaded(h, words, h.queries.service, (service) =>
        h.div.class("stack").children(
          Radios(h, words, {
            id: "fate",
            name: "fate",
            label: own.fate,
            isRequired: true,
            value: fate,
            options: Array.map(Fate.literals, (value) => ({ value, label: vocabulary.serviceStatus[value] })),
            onPick: (next) => Dismissed.Chosen({ fate: next }),
          }),
          cancelling(service),
          fate === "pending"
            ? waiting
            : ByHand(h, { props: { service, back }, onEmit: { Finished: () => Dismissed.Made() } }),
        ),
      );
    },
  })
  .pipe(Component.provide([GetService.layer, DismissFailure.layer]));

const Again = UiSchema.TaggedEnum({ Finished: {} });

/** The setting up of a service with what staff correct. */
const RetrySetup = Html.component({
  name: "RetrySetup",
  props: Schema.Struct({ id: FailureId, serviceId: ServiceId }),
  model: Schema.Null,
  message: Again,
  events: Again,
  reads: { words: Words },
  queries: { service: { query: GetService, args: ({ props: { serviceId } }) => ({ params: { id: serviceId } }) } },
})
  .make({
    init: () => null,
    update: { Finished: ($) => $.emit(Again.Finished()) },
    view: (h) =>
      Loaded(h, h.reads.words, h.queries.service, (service) =>
        SetupAgain(h, {
          props: { service, back: StaffRoute.Failure.href({ params: { id: h.props.id } }) },
          onEmit: { Finished: () => Again.Finished() },
        }),
      ),
  })
  .pipe(Component.provide([GetService.layer]));

const Message = UiSchema.TaggedEnum({
  /** It is not there any more: it is tried again, or nobody wants it. */
  Gone: {},
  /** The service is set up. */
  Made: { id: ServiceId },
});

export const Failure = Html.component({
  name: "Failure",
  props: Schema.Struct({ route: StaffRoute.subset(["Failure"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { failure: { query: GetFailure, args: ({ props: { route } }) => ({ params: route.params }) } },
})
  .make({
    init: () => null,
    update: {
      Gone: ($) => $.run(health.push({}).pipe(Command.asNoop)),
      Made: ($, { id }) => $.run(servicePage.push({ params: { id } }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { logs, sales, setup, titles } = texts;
      const { calls, daily, failures: own } = logs;
      const { params, search } = h.props.route;

      const attemptsOf = ({ attempts }: FailureView) => {
        const rows = Array.map(attempts, (attempt, index) => ({ ...attempt, number: attempts.length - index }));
        return Part(
          h,
          { title: sales.service.failed.attempts },
          Table(h, words, {
            rows,
            key: ({ number }) => `${number}`,
            columns: [
              { name: own.number, isShort: true, cell: ({ number }) => format.number(number) },
              { name: logs.when, cell: ({ at }) => Moment(h, words, at) },
              {
                name: sales.service.failed.took,
                isNumber: true,
                cell: ({ took }) => (took === null ? null : format.duration(Duration.millis(took))),
              },
              { name: daily.trouble, cell: ({ trouble }) => TroubleText(h, { texts, words }, trouble) },
            ],
          }),
        );
      };

      /** What it was to do, without any secret. */
      const parametersOf = ({ amount, domain, server, task, username }: FailureView) => {
        const place = places[task];
        return Part(
          h,
          { title: own.parameters },
          Facts(h, [
            [setup.servers.hostname, server === null ? null : format.host(server.hostname)],
            [sales.username, username],
            [titles.Domain, domain === null ? null : format.host(domain)],
            [messages.document.total, amount === null ? null : format.money(amount)],
            [
              own.system,
              server !== null || place === null || !visit.sees(place.tag)
                ? null
                : h.a.attr("href", place.href).children(titles[place.tag]),
            ],
          ]),
        );
      };

      const answerOf = ({ call, matter }: FailureView) =>
        call !== null &&
        Part(
          h,
          {
            title: calls.response,
            more:
              matter !== null && visit.sees("ModuleCalls")
                ? h.a
                    .attr("href", StaffRoute.ModuleCalls.href({ search: { about: matter.id } }))
                    .children(titles.ModuleCalls)
                : null,
          },
          h.pre(call.request),
          h.pre(call.response),
        );

      return LoadedPage(h, words, h.queries.failure, (failure) => {
        const { createdAt, customer, id, matter, order, server, task, tries, trouble } = failure;
        const name = workName({ texts, words }, failure);
        const about = objectName(texts, failure);
        const page = matter === null ? null : pageOf(matter);
        const mayChange = visit.may("settings.change");
        const serviceId = setupOf(failure);
        const maySetUp = serviceId !== null && visit.may("services.commands");

        const actions = maySetUp
          ? [
              LinkButton(h, {
                label: messages.common.retry,
                look: "main",
                href: StaffRoute.Failure.href({ params, search: { do: "retry" } }),
              }),
              LinkButton(h, {
                label: own.dismiss,
                href: StaffRoute.Failure.href({ params, search: { do: "dismiss" } }),
              }),
            ]
          : [
              mayChange &&
                RetryButton(h, {
                  props: { subject: id, label: messages.common.retry, look: "main", success: own.retried },
                  onEmit: { Done: () => Message.Gone() },
                }),
              mayChange &&
                DismissButton(h, {
                  props: {
                    subject: id,
                    label: own.dismiss,
                    doubt: { question: own.question, consequence: own.consequence },
                  },
                  onEmit: { Done: () => Message.Gone() },
                }),
            ];

        const front = maySetUp ? search.do : undefined;
        const inFront = {
          retry: () =>
            serviceId !== null &&
            RetrySetup(h, {
              props: { id, serviceId },
              onEmit: { Finished: () => Message.Made({ id: serviceId }) },
            }),
          dismiss: () =>
            serviceId !== null &&
            DismissSetup(h, {
              props: { id, serviceId },
              onEmit: { Dismissed: () => Message.Gone(), Made: () => Message.Made({ id: serviceId }) },
            }),
        };

        return Page(h, {
          props: { title: name },
          view: (shown) =>
            h.section.class("stack stack-l").children(
              Head(h, { title: shown.title(h.h1), state: Status(h, "bad", calls.failed), actions }),
              Figures(h, [
                [
                  daily.subject,
                  page !== null && visit.sees(page.tag)
                    ? h.a.attr("href", page.href).children(about === "" ? titles[page.tag] : about)
                    : about,
                ],
                [titles.Customer, customer === null ? null : CustomerLink(h, words, visit, customer)],
                [titles.Order, order === null ? null : OrderLink(h, visit, order)],
                [
                  titles.Server,
                  server === null
                    ? null
                    : visit.sees("Server")
                      ? h.a.attr("href", StaffRoute.Server.href({ params: { id: server.id } })).children(server.name)
                      : server.name,
                ],
                [sales.service.failed.attempts, format.number(tries)],
                [sales.service.failed.last, Moment(h, words, createdAt)],
              ]),
              trouble._tag !== "Elsewhere" &&
                h.div.class("notice notice-bad").children(TroubleText(h, { texts, words }, trouble, task)),
              Beside(h, [parametersOf(failure), answerOf(failure)], attemptsOf(failure)),
              Front(h, {
                props: {
                  name: "do",
                  title: front === undefined ? null : front === "retry" ? messages.common.retry : own.dismiss,
                },
                slots: { form: front === undefined ? null : h.div.key(front).children(inFront[front]()) },
              }),
            ),
        });
      });
    },
  })
  .pipe(Component.provide([GetFailure.layer, DismissFailure.layer]));
