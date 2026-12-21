/** Work that wsctl gave up, and the daily work, which staff can order at any time. */
import { Icon } from "@nmnmcc/material/Icon";
import { Array, Option, Record, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head, Part } from "#components/Record";
import { Empty, Moment, Pager } from "#components/Show";
import { nextOf } from "#components/Table";
import { Words } from "#components/Words";
import { FailureId } from "#domain/Ids";
import { type Task, Trouble } from "#domain/Job";
import { type FailureEntry, Matter } from "#domain/Logs";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

const group = "logs";

class ListFailures extends UiHttpApi.QueryService<ListFailures>()("staff/ListFailures", {
  ...queries,
  group,
  endpoint: "failures",
}) {}
class RetryFailure extends UiHttpApi.CommandService<RetryFailure>()("staff/RetryFailure", {
  ...commands,
  group,
  endpoint: "retry",
}) {}
class RetryAllFailures extends UiHttpApi.CommandService<RetryAllFailures>()("staff/RetryAllFailures", {
  ...commands,
  group,
  endpoint: "retryAll",
}) {}
class DismissFailure extends UiHttpApi.CommandService<DismissFailure>()("staff/DismissFailure", {
  ...commands,
  group,
  endpoint: "dismiss",
}) {}
class OrderDaily extends UiHttpApi.CommandService<OrderDaily>()("staff/OrderDaily", {
  ...commands,
  group,
  endpoint: "orderDaily",
}) {}

const RetryButton = Action.make("RetryButton", FailureId, {
  command: RetryFailure,
  needs: "settings.change",
  args: (id) => ({ params: { id } }),
});
const RetryAllButton = Action.make("RetryAllButton", Schema.Null, { command: RetryAllFailures, args: () => ({}) });
const DismissButton = Action.make("DismissButton", FailureId, {
  command: DismissFailure,
  needs: "settings.change",
  args: (id) => ({ params: { id } }),
});
const DailyButton = Action.make("DailyButton", Schema.Null, {
  command: OrderDaily,
  needs: "settings.change",
  args: () => ({}),
});

type Outside =
  | "accessPoint"
  | "authority"
  | "backup"
  | "mail"
  | "mailbox"
  | "panel"
  | "processor"
  | "rates"
  | "registrar"
  | "store"
  | "wsctl";

/** Which other system has a part in a work, and so may be what stands against it. */
const outside: Readonly<Record<Task, Outside>> = {
  create: "panel",
  createSilently: "panel",
  change: "panel",
  suspendOverdue: "panel",
  unsuspendPaid: "panel",
  terminateOverdue: "panel",
  terminateRequested: "panel",
  terminateWithdrawn: "panel",
  terminateOnDay: "panel",
  suspendWithParent: "panel",
  unsuspendWithParent: "panel",
  terminateWithParent: "panel",
  links: "panel",
  register: "registrar",
  transfer: "registrar",
  renew: "registrar",
  sync: "registrar",
  nameservers: "registrar",
  contacts: "registrar",
  idProtection: "registrar",
  forwards: "registrar",
  charge: "processor",
  deliver: "accessPoint",
  mail: "mail",
  taxId: "authority",
  taxIds: "authority",
  taxRates: "rates",
  mailbox: "mailbox",
  usage: "panel",
  look: "wsctl",
  daily: "wsctl",
  move: "store",
  backup: "backup",
};

interface Place {
  readonly tag:
    | "AccessPoints"
    | "Authorities"
    | "Backups"
    | "Files"
    | "Gateways"
    | "MailAccounts"
    | "Registrars"
    | "Servers";
  readonly href: string;
}

/** Where that system is set up. */
const places: Readonly<Record<Outside, Place | null>> = {
  panel: { tag: "Servers", href: StaffRoute.Servers.href() },
  registrar: { tag: "Registrars", href: StaffRoute.Registrars.href() },
  processor: { tag: "Gateways", href: StaffRoute.Gateways.href() },
  authority: { tag: "Authorities", href: StaffRoute.Authorities.href() },
  accessPoint: { tag: "AccessPoints", href: StaffRoute.AccessPoints.href() },
  mail: { tag: "MailAccounts", href: StaffRoute.MailAccounts.href() },
  store: { tag: "Files", href: StaffRoute.Files.href() },
  backup: { tag: "Backups", href: StaffRoute.Backups.href() },
  mailbox: null,
  rates: null,
  wsctl: null,
};

/** The page of what the work was about. */
const pageOf = Matter.match({
  Service: ({ id }) => ({ tag: "Service", href: StaffRoute.Service.href({ params: { id } }) }) as const,
  Domain: ({ id }) => ({ tag: "Domain", href: StaffRoute.Domain.href({ params: { id } }) }) as const,
  Invoice: ({ id }) => ({ tag: "Invoice", href: StaffRoute.Invoice.href({ params: { id } }) }) as const,
  Customer: ({ id }) => ({ tag: "Customer", href: StaffRoute.Customer.href({ params: { id } }) }) as const,
  MailAccount: ({ id }) => ({ tag: "MailAccount", href: StaffRoute.MailAccount.href({ params: { id } }) }) as const,
});

export const Failures = Html.component({
  name: "Failures",
  props: Schema.Struct({ route: StaffRoute.subset(["Failures"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { failures: { query: ListFailures, args: ({ props }) => ({ query: props.route.search }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { common, rule: rules, vocabulary } = words.messages;
      const { daily, failures: own } = texts.logs;
      const mayChange = visit.may("settings.change");

      /** What was said, and what to do about it. */
      const troubleOf = (trouble: Trouble, task: Task) =>
        Trouble.match(trouble, {
          Rule: ({ detail, rule }) =>
            h.div
              .class("stack stack-s")
              .children(
                h.p(rules[rule]),
                detail !== null && h.pre(detail),
                h.p.class("faint").children(own.advice.rule),
              ),
          Elsewhere: ({ detail }) =>
            h.div
              .class("stack stack-s")
              .children(h.pre(detail), h.p.class("faint").children(own.advice[outside[task]])),
          Fault: ({ detail }) =>
            h.div
              .class("stack stack-s")
              .children(h.p(own.advice.fault), h.details(h.summary(own.fault), h.pre(detail))),
        });

      const failed = ({ createdAt, id, matter, subject, task, trouble }: FailureEntry) => {
        const system = trouble._tag === "Elsewhere" ? places[outside[task]] : null;
        const links = Array.filter(
          [...(matter === null ? [] : [pageOf(matter)]), ...(system === null ? [] : [system])],
          ({ tag }) => visit.sees(tag),
        );
        const about = task === "mail" ? Option.getOrElse(Record.get(names, subject), () => subject) : subject;
        return h.li
          .key(id)
          .class("card stack")
          .children(
            h.div.children(
              h.h2
                .class("with-icon")
                .children(
                  Icon(h, "error"),
                  h.span(about === "" ? vocabulary.task[task] : own.about(vocabulary.task[task], about)),
                ),
              h.p.class("faint small").children(Moment(h, words, createdAt)),
            ),
            troubleOf(trouble, task),
            Array.isReadonlyArrayNonEmpty(links) &&
              h.p
                .class("row")
                .children(
                  ...Array.map(links, ({ href, tag }) => h.a.key(tag).attr("href", href).children(texts.titles[tag])),
                ),
            mayChange &&
              h.div.class("row").children(
                RetryButton(h, { key: `retry:${id}`, props: { subject: id, label: common.retry } }),
                DismissButton(h, {
                  key: `dismiss:${id}`,
                  props: {
                    subject: id,
                    label: own.dismiss,
                    doubt: { question: own.question, consequence: own.consequence },
                  },
                }),
              ),
          );
      };
      /** Mails are known by what they are for. */
      const names: Readonly<Record<string, string>> = texts.templates.title;

      return Page(h, {
        props: { title: texts.titles.Failures },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, {
              title: page.title(h.h1),
              about: own.intro,
              actions: [
                mayChange && Option.exists(AsyncResult.value(h.queries.failures), ({ entries }) => entries.length > 1)
                  ? RetryAllButton(h, { props: { subject: null, label: own.retryAll, success: own.retried } })
                  : null,
              ],
            }),
            Loaded(h, words, h.queries.failures, (failures) =>
              h.div.class("stack").children(
                Array.isReadonlyArrayEmpty(failures.entries)
                  ? Empty(h, { icon: "task_alt", text: own.none })
                  : h.ul.class("stack").children(...Array.map(failures.entries, failed)),
                Pager(h, words, h.props.route.search.before, nextOf(failures), (search) =>
                  StaffRoute.Failures.href({ search }),
                ),
              ),
            ),
            mayChange &&
              Part(
                h,
                { title: daily.title },
                h.p(daily.about),
                h.div(DailyButton(h, { props: { subject: null, label: daily.order, success: daily.ordered } })),
              ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      ListFailures.layer,
      RetryFailure.layer,
      RetryAllFailures.layer,
      DismissFailure.layer,
      OrderDaily.layer,
    ]),
  );
