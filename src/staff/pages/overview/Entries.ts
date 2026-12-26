/** What waits, as people see it in the queue: what it is called, where it is dealt with, and how it stands. */
import { DateTime } from "effect";
import type { Html } from "effect/ui/html";

import { Day, Moment, Status } from "#components/Show";
import { DisputeBadge, InvoiceBadge } from "#components/Status";
import type { Wording } from "#components/Words";
import { DisputeId, FailureId, PayoutRequestId, TodoId } from "#domain/Ids";
import { type Due, type QueueEntry, Waiting } from "#domain/Workbench";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { HitBadge, holderOf, shown } from "../../Hits.ts";
import { neededNames } from "../../Permissions.ts";
import { StaffRoute } from "../../routes.ts";
import { workName } from "../logs/TroubleText.ts";

interface Reads {
  readonly words: Wording;
  readonly texts: StaffTexts;
}

/** What an entry is called, and the page on which somebody does something about it. */
export const placeOf = (
  reads: Reads,
  { assignee, id, record, what }: QueueEntry,
): { readonly name: string; readonly href: string | null } => {
  const { texts, words } = reads;
  // Only what waits for a record that is gone has none, and that has a name of its own.
  const found = record === null ? { name: "–", href: null } : shown(words)(record);
  return Waiting.match(what, {
    Ticket: () => found,
    Order: () => found,
    Service: () => found,
    Cancellation: () => found,
    Invoice: () => found,
    Invoices: ({ count }) => ({
      name: texts.billing.invoices.count(words.format.count(count)),
      href: StaffRoute.Queue.href({ search: { kind: "Invoice", assignee: assignee?.id ?? "nobody" } }),
    }),
    Domain: () => ({ name: found.name, href: StaffRoute.DomainFindings.href({ search: { only: "open" } }) }),
    Dispute: () => ({ name: found.name, href: StaffRoute.Dispute.href({ params: { id: DisputeId.make(id) } }) }),
    Payout: ({ amount }) => ({
      name: texts.billing.payouts.title(words.format.money(amount)),
      href: StaffRoute.PayoutRequest.href({ params: { id: PayoutRequestId.make(id) } }),
    }),
    Quote: () => found,
    Permission: ({ asker }) => ({ name: asker.name, href: StaffRoute.Admin.href({ params: { id: asker.id } }) }),
    Todo: ({ title }) => ({ name: title, href: StaffRoute.Todo.href({ params: { id: TodoId.make(id) } }) }),
    Failure: ({ subject, task }) => ({
      name: workName(reads, { subject, task }),
      href: StaffRoute.Failure.href({ params: { id: FailureId.make(id) } }),
    }),
  });
};

/** What there is to know of it besides its name, such as what is owed, why a payment is disputed or what a to-do is about. */
export const aboutOf = ({ texts, words }: Reads, { record, what }: QueueEntry): string =>
  Waiting.guards.Invoices(what)
    ? words.format.money(what.total)
    : Waiting.guards.Dispute(what)
      ? what.reason
      : Waiting.guards.Permission(what)
        ? neededNames(texts, words, what.needs)
        : Waiting.isAnyOf(["Todo", "Failure"])(what) && record !== null
          ? shown(words)(record).name
          : "";

/** Whose it is. */
export const customerOf = ({ texts, words }: Reads, { record, what }: QueueEntry): string | null =>
  Waiting.guards.Invoices(what)
    ? texts.overview.queue.customers(words.format.count(what.customers))
    : record === null
      ? null
      : holderOf(record);

/** How it stands, as far as that says more than that it waits. */
export const stateOf = <M>(h: Html.H<M>, { texts, words }: Reads, { record, what }: QueueEntry) => {
  const own = () => (record === null ? null : HitBadge(h, words, record));
  const overdue = () => Status(h, "bad", texts.billing.overdue);
  return Waiting.match(what, {
    Ticket: own,
    Order: ({ invoice }) => (invoice === null ? own() : InvoiceBadge(h, words, invoice.status)),
    Service: own,
    Cancellation: ({ cause }) => Status(h, "info", words.messages.vocabulary.endCause[cause]),
    Invoice: overdue,
    Invoices: overdue,
    Domain: own,
    Dispute: () => DisputeBadge(h, words, "answer"),
    Payout: ({ source }) => words.messages.vocabulary.payoutSource[source],
    Quote: ({ wish }) => (wish === null ? null : words.messages.vocabulary.quoteWish[wish]),
    Permission: () => null,
    Todo: () => texts.planning.todos.open,
    Failure: () => Status(h, "bad", words.messages.vocabulary.queueKind.Failure),
  });
};

/** Whether it should have been done. */
export const isLate = ({ openedAt, today }: Wording, due: Due): boolean =>
  due._tag === "Day" ? due.day < today : DateTime.isLessThan(due.at, openedAt);

/** Until when, in red once that is over. */
export const DueText = <M>(h: Html.H<M>, words: Wording, due: Due) =>
  h.span
    .class(isLate(words, due) && "late")
    .children(due._tag === "Day" ? Day(h, words, due.day) : Moment(h, words, due.at));
