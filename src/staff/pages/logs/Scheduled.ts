/** How something that the daily work will do is told: what it is, and for what. */
import { Array } from "effect";
import { UiHttpApi } from "effect/ui";

import type { Wording } from "#components/Words";
import type { ScheduleEntry } from "#domain/DailySchedule";
import { DailySubject } from "#domain/DailyWork";
import { Renewing } from "#domain/Renewals";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { queries } from "../../Client.ts";
import { type Reader, serviceTitle } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";

export class ListSchedule extends UiHttpApi.QueryService<ListSchedule>()("staff/ListSchedule", {
  ...queries,
  group: "logs",
  endpoint: "dailySchedule",
}) {}

/** The task, of which a reminder is one of two kinds. */
export const taskName = (
  { messages: { vocabulary } }: Wording,
  { logs }: StaffTexts,
  { day, dueOn, task }: ScheduleEntry,
): string =>
  task === "remind" && dueOn !== null && dueOn < day ? logs.daily.plan.overdueNotice : vocabulary.scheduledTask[task];

/** What a record is called for which something is done. */
export const subjectName = (words: Wording, texts: StaffTexts, subject: DailySubject): string => {
  const { plan } = texts.logs.daily;
  return DailySubject.match(subject, {
    Customer: ({ customer }) => (customer.name === "" ? words.messages.common.erased : customer.name),
    Invoice: ({ invoice }) => plan.invoice(invoice.number ?? ""),
    Order: ({ order }) => plan.order(order.number),
    Service: ({ service }) => serviceTitle(words, texts, service),
    Domain: ({ name }) => words.format.host(name),
  });
};

/** How many of the things that an invoice will be for are named. */
const named = 2;

/** What it is done for, without the customer. */
export const objectName = (
  words: Wording,
  texts: StaffTexts,
  { dueOn, renews, subject, task }: ScheduleEntry,
): string => {
  const { format } = words;
  const { plan } = texts.logs.daily;
  if (task === "invoice") {
    const names = Array.map(
      Array.take(renews, named),
      Renewing.match({
        Service: (service) => serviceTitle(words, texts, service),
        Domain: ({ name }) => format.host(name),
      }),
    );
    const more = renews.length - names.length;
    if (dueOn === null) return plan.others;
    return plan.from(
      more > 0 ? plan.more(format.list(names), format.count(more)) : format.list(names),
      format.day(dueOn),
    );
  }
  return subjectName(words, texts, subject);
};

/** Its page, for whoever may open that. */
export const objectPage = ({ sees }: Reader, subject: DailySubject): string | null =>
  DailySubject.match(subject, {
    Customer: ({ customer: { id } }) => (sees("Customer") ? StaffRoute.Customer.href({ params: { id } }) : null),
    Invoice: ({ invoice: { id } }) => (sees("Invoice") ? StaffRoute.Invoice.href({ params: { id } }) : null),
    Order: ({ order: { id } }) => (sees("Order") ? StaffRoute.Order.href({ params: { id } }) : null),
    Service: ({ service: { id } }) => (sees("Service") ? StaffRoute.Service.href({ params: { id } }) : null),
    Domain: ({ id }) => (sees("Domain") ? StaffRoute.Domain.href({ params: { id } }) : null),
  });
