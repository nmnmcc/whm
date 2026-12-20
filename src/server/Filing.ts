/**
 * What staff do with a ticket besides answering it: who takes care of it, whom
 * it belongs to, what its messages say, and which tickets are one.
 */
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { Array, DateTime, Effect, Option, Order, pipe, Predicate, Struct } from "effect";

import type { TicketChange } from "#domain/Activity";
import { NotFound } from "#domain/Errors";
import type { AdminId, TicketId, TicketReplyId } from "#domain/Ids";
import type { TicketEditInput, TicketMerger, TicketOwner, TicketSplit } from "#domain/Support";
import { TicketField } from "#domain/Vocabulary";
import { statusName } from "#localization/Statuses";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { mailAdmin } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import { asked, audit, first, known, ofAccount, Office, officeWording } from "./Operation.ts";
import {
  asStaff,
  checkService,
  colleague,
  create,
  latestEvent,
  openedOf,
  ownerOf,
  referenceOf,
  seenBy,
  state as stateShown,
  tellRequester,
  type Ticket,
  update,
} from "./Support.ts";

const { emailLogs, ticketAliases, ticketPlans, ticketReplies, tickets } = tables;

type Described = Readonly<Record<TicketField, string | null>>;

/** What each part of a ticket says, in the words of the operator. */
const described = Effect.fnUntraced(function* (id: TicketId) {
  const { read } = yield* Database;
  const wording = yield* officeWording;
  const { format, messages, translate } = wording;
  const { report, vocabulary } = messages;
  const named = { columns: { name: true } } as const;
  const { assignee, contact, copies, customer, department, guestName, pinned, priority, service, state, subject } =
    yield* known(
      read.query.tickets.findFirst({
        where: { id },
        with: {
          state: stateShown,
          assignee: named,
          contact: named,
          customer: named,
          department: named,
          service: { columns: { domain: true }, with: { product: named } },
        },
      }),
    );
  const product = Predicate.isNull(service) ? null : translate(service.product.name);
  const domain = service?.domain ?? null;
  return {
    requester: contact?.name ?? customer?.name ?? guestName,
    subject,
    department: translate(department.name),
    status: statusName(wording, state),
    priority: vocabulary.priority[priority],
    assignee: assignee?.name ?? null,
    service: product === null || domain === null ? product : messages.invoice.named(product, format.host(domain)),
    copies: Array.isReadonlyArrayNonEmpty(copies) ? format.list(copies) : null,
    pinned: pinned ? report.answer.yes : null,
  } satisfies Described;
});

/** Changes a ticket, and writes into the log what is different then. */
export const changing = Effect.fnUntraced(function* <A, E, R>(ticket: Ticket, change: Effect.Effect<A, E, R>) {
  const before = yield* described(ticket.id);
  yield* change;
  const after = yield* described(ticket.id);
  const changes = pipe(
    TicketField.literals,
    Array.filter((field) => before[field] !== after[field]),
    // What a subject said before may be the very thing that has to go.
    Array.map((field): TicketChange => ({ field, from: field === "subject" ? null : before[field], to: after[field] })),
  );
  if (Array.isReadonlyArrayNonEmpty(changes)) {
    yield* audit({ _tag: "TicketEdited", ...referenceOf(ticket), changes });
  }
});

/** Tells an administrator that a colleague has given them a ticket, if they want such mails. */
export const tellAssignee = Effect.fnUntraced(function* (ticketId: TicketId, assigneeId: AdminId) {
  const { read } = yield* Database;
  const { notices } = yield* asked(
    read.query.admins.findFirst({ where: { id: assigneeId }, columns: { notices: true } }),
  );
  if (Array.contains(notices, "tickets")) yield* mailAdmin(assigneeId, { _tag: "StaffAssignment", ticketId });
});

/** Files a ticket in another way. */
export const edit = Effect.fn("Filing.edit")(function* (id: TicketId, { seen, ...values }: TicketEditInput) {
  const { assigneeId, serviceId } = values;
  return yield* asStaff(
    id,
    Effect.fnUntraced(function* (ticket, adminId) {
      if (serviceId !== ticket.serviceId && Predicate.isNotNull(serviceId)) {
        if (Predicate.isNull(ticket.customerId)) return yield* new NotFound();
        yield* ofAccount(ticket.customerId)(checkService(serviceId));
      }
      yield* changing(ticket, update(id, values));
      if (Predicate.isNotNull(assigneeId) && assigneeId !== ticket.assigneeId && assigneeId !== adminId) {
        yield* tellAssignee(id, assigneeId);
      }
      return yield* latestEvent(id);
    }),
    seen,
  );
});

/**
 * Names those who wrote as the side that asked, as that will be somebody else.
 * Otherwise what they wrote would stand there under the name of the other.
 */
const nameWriters = Effect.fnUntraced(function* ({ customerId, guestEmail, id }: Ticket) {
  const { read } = yield* Database;
  const writer = yield* Writer;
  const by = (author: "customer" | "guest") => and(eq(ticketReplies.ticketId, id), eq(ticketReplies.author, author));
  if (Predicate.isNull(customerId)) {
    yield* writer
      .update(ticketReplies)
      .set({ sender: guestEmail })
      .where(and(by("guest"), isNull(ticketReplies.sender)));
    return;
  }
  const { contacts, email } = yield* known(
    read.query.customers.findFirst({
      where: { id: customerId },
      columns: { email: true },
      with: { contacts: { columns: { id: true, email: true } } },
    }),
  );
  yield* Effect.forEach(contacts, (contact) =>
    writer
      .update(ticketReplies)
      .set({ author: "guest", contactId: null, sender: contact.email })
      .where(and(by("customer"), eq(ticketReplies.contactId, contact.id))),
  );
  yield* writer.update(ticketReplies).set({ author: "guest", sender: email }).where(by("customer"));
});

/** Gives a ticket to a customer, be it of another one, of a guest, or of another contact. */
export const move = Effect.fn("Filing.move")(function* (id: TicketId, { contactId, customerId }: TicketOwner) {
  const writer = yield* Writer;
  return yield* asStaff(
    id,
    Effect.fnUntraced(function* (ticket) {
      const owner = yield* ofAccount(customerId)(ownerOf(contactId));
      const isSame = ticket.customerId === customerId;
      if (!isSame) {
        yield* nameWriters(ticket);
        // Whoever had the ticket has no way into it any more.
        yield* writer.update(ticketAliases).set({ accessKey: null }).where(eq(ticketAliases.ticketId, id));
      }
      yield* changing(
        ticket,
        update(id, {
          ...owner,
          guestName: null,
          guestEmail: null,
          accessKey: null,
          serviceId: isSame ? ticket.serviceId : null,
        }),
      );
      return yield* latestEvent(id);
    }),
  );
});

/** Deletes a ticket with all that was said in it. */
export const remove = Effect.fn("Filing.remove")(function* (id: TicketId) {
  const writer = yield* Writer;
  yield* asStaff(
    id,
    Effect.fnUntraced(function* (ticket) {
      yield* writer.delete(tickets).where(eq(tickets.id, id));
      yield* audit({ _tag: "TicketDeleted", ...referenceOf(ticket) }, ticket.customerId);
    }),
  );
});

/** Takes the time of the last message anew. A ticket has one at least that the side that asked can see. */
const settle = Effect.fnUntraced(function* (id: TicketId) {
  const writer = yield* Writer;
  const last = yield* first(
    writer
      .select({ createdAt: ticketReplies.createdAt })
      .from(ticketReplies)
      .where(and(eq(ticketReplies.ticketId, id), eq(ticketReplies.internal, false)))
      .orderBy(desc(ticketReplies.id))
      .limit(1),
  );
  if (last === undefined) return yield* refuse("ticket_without_message");
  return yield* update(id, { lastReplyAt: last.createdAt });
});

const isReply = (ticketId: TicketId, id: TicketReplyId) =>
  and(eq(ticketReplies.ticketId, ticketId), eq(ticketReplies.id, id));

/** Changes what a message says, here and in the log of the mails that repeat it. */
export const editReply = Effect.fn("Filing.editReply")(function* (
  ticketId: TicketId,
  id: TicketReplyId,
  message: string,
) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  return yield* asStaff(
    ticketId,
    Effect.fnUntraced(function* (ticket) {
      const before = yield* asked(
        first(writer.select({ message: ticketReplies.message }).from(ticketReplies).where(isReply(ticketId, id))),
      );
      yield* writer.update(ticketReplies).set({ message, editedAt: now }).where(isReply(ticketId, id));
      yield* writer
        .update(emailLogs)
        .set({ body: sql`replace(${emailLogs.body}, ${before.message}, ${message})` })
        .where(eq(emailLogs.replyId, id));
      yield* audit({ _tag: "TicketMessageEdited", ...referenceOf(ticket) });
      return yield* latestEvent(ticketId);
    }),
  );
});

/** Deletes a message with its files. */
export const removeReply = Effect.fn("Filing.removeReply")(function* (ticketId: TicketId, id: TicketReplyId) {
  const writer = yield* Writer;
  return yield* asStaff(
    ticketId,
    Effect.fnUntraced(function* (ticket) {
      yield* asked(
        first(writer.delete(ticketReplies).where(isReply(ticketId, id)).returning({ id: ticketReplies.id })),
      );
      yield* settle(ticketId);
      yield* audit({ _tag: "TicketMessageDeleted", ...referenceOf(ticket) });
      return yield* latestEvent(ticketId);
    }),
  );
});

/** Whether the same customer or guest has asked. */
const isOfSame = (one: Ticket, other: Ticket): boolean =>
  one.customerId === other.customerId && one.guestEmail === other.guestEmail;

const byAge = Order.combineAll([
  Order.mapInput(DateTime.Order, ({ createdAt }: Ticket) => createdAt),
  Order.mapInput(Order.String, ({ id }: Ticket) => id),
]);
const byLastReply = Order.mapInput(DateTime.Order, ({ lastReplyAt }: Ticket) => lastReplyAt);

/**
 * Makes one ticket of several. All that was said is in the oldest then, and
 * belongs to whoever asked there. The numbers of the others lead to it.
 * Answers which one it is.
 */
export const merge = Effect.fn("Filing.merge")(function* ({ tickets: ids }: TicketMerger) {
  const { read } = yield* Database;
  const writer = yield* Writer;
  const who = yield* colleague;
  const found = yield* read.query.tickets.findMany({ where: { id: { in: [...ids] }, ...seenBy(who) } });
  if (found.length !== ids.length || !Array.isArrayNonEmpty(found)) return yield* new NotFound();
  const [{ id }, ...others] = Array.sort(found, byAge);
  yield* asStaff(
    id,
    Effect.fnUntraced(function* (ticket) {
      const formerIds = Array.map(others, Struct.get("id"));
      yield* Effect.forEach(others, (other) => (isOfSame(ticket, other) ? Effect.void : nameWriters(other)));
      yield* writer.update(ticketReplies).set({ ticketId: id }).where(inArray(ticketReplies.ticketId, formerIds));
      const strangers = Array.map(
        Array.filter(others, (other) => !isOfSame(ticket, other)),
        Struct.get("id"),
      );
      yield* writer.update(ticketAliases).set({ accessKey: null }).where(inArray(ticketAliases.ticketId, strangers));
      yield* writer.update(ticketAliases).set({ ticketId: id }).where(inArray(ticketAliases.ticketId, formerIds));
      yield* writer.update(ticketPlans).set({ ticketId: id }).where(inArray(ticketPlans.ticketId, formerIds));
      yield* writer.delete(tickets).where(inArray(tickets.id, formerIds));
      yield* writer.insert(ticketAliases).values(
        Array.map(others, (other) => ({
          id: other.id,
          number: other.number,
          accessKey: isOfSame(ticket, other) ? other.accessKey : null,
          ticketId: id,
        })),
      );
      const all = Array.prepend(others, ticket);
      const { lastReplyAt, status } = Array.max(all, byLastReply);
      yield* update(id, {
        lastReplyAt,
        status,
        assigneeId: pipe(
          all,
          Array.map(Struct.get("assigneeId")),
          Array.findFirst(Predicate.isNotNull),
          Option.getOrNull,
        ),
        copies: Array.dedupe(Array.flatMap(all, Struct.get("copies"))),
        pinned: Array.some(all, Struct.get("pinned")),
      });
      yield* audit(
        { _tag: "TicketsMerged", ...referenceOf(ticket), merged: Array.map(others, Struct.get("number")) },
        ticket.customerId,
      );
    }),
  );
  return id;
});

/** Makes a ticket of some messages, for whoever asked in the one that they are in. */
export const split = Effect.fn("Filing.split")(function* (id: TicketId, { replies, tells, ...values }: TicketSplit) {
  const writer = yield* Writer;
  const isChosen = and(eq(ticketReplies.ticketId, id), inArray(ticketReplies.id, replies));
  return yield* asStaff(
    id,
    Effect.fnUntraced(function* (ticket) {
      const chosen = yield* writer.select().from(ticketReplies).where(isChosen).orderBy(ticketReplies.id);
      if (chosen.length !== replies.length) return yield* new NotFound();
      const told = Array.filter(chosen, ({ internal }) => !internal);
      if (!Array.isArrayNonEmpty(told)) return yield* refuse("ticket_without_message");
      const { 0: begin } = told;
      const last = Array.lastNonEmpty(told);
      const made = yield* create({
        ...Struct.pick(ticket, [
          "contactId",
          "copies",
          "customerId",
          "guestEmail",
          "guestName",
          "language",
          "serviceId",
        ]),
        ...values,
        status: last.author === "staff" ? "answered" : "open",
        createdAt: begin.createdAt,
        lastReplyAt: last.createdAt,
      });
      yield* writer.update(ticketReplies).set({ ticketId: made.id }).where(isChosen);
      yield* settle(id);
      if (tells) yield* tellRequester(made, { _tag: "TicketOpened", replyId: begin.id });
      yield* audit({ _tag: "TicketSplit", ...referenceOf(ticket), into: made.number }, ticket.customerId);
      yield* audit({ _tag: "TicketOpened", ...referenceOf(made) }, ticket.customerId);
      return openedOf(made);
    }),
  );
});
