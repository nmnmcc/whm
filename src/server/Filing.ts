/**
 * What staff do with a ticket besides answering it: who takes care of it, whom
 * it belongs to, what its messages say, and which tickets are one.
 */
import { and, desc, eq, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { Array, DateTime, Effect, Option, Order, pipe, Predicate, Schema, String, Struct } from "effect";

import type { TicketChange } from "#domain/Activity";
import { NotFound } from "#domain/Errors";
import type { AdminId, CustomerId, ServiceId, TicketId, TicketReplyId } from "#domain/Ids";
import { type Redaction, redacted } from "#domain/Redaction";
import type {
  CopiesInput,
  SomeTickets,
  TicketEdit,
  TicketEditInput,
  TicketHandover,
  TicketMerger,
  TicketNumber,
  TicketOwner,
  TicketPeople,
  TicketRemoval,
  TicketsEdit,
  TicketsHandover,
  TicketSplit,
} from "#domain/Support";
import { withTags } from "#domain/Text";
import { TicketField } from "#domain/Vocabulary";
import { statusName } from "#localization/Statuses";

import * as Colleagues from "./Colleagues.ts";
import { counting, foreseen } from "./Consequences.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Incoming from "./Incoming.ts";
import { refuse } from "./Ledger.ts";
import { asked, audit, first, inquiry, known, ofAccount, Office, officeWording, operation } from "./Operation.ts";
import { itemName, ofService } from "./Reference.ts";
import * as Sendings from "./Sendings.ts";
import {
  askOpinion,
  asStaff,
  attend,
  checkService,
  colleague,
  create,
  leave,
  locking,
  openedOf,
  ownerOf,
  record,
  referenceOf,
  Requester,
  say,
  seenBy,
  settle,
  state as stateShown,
  tellAssignee,
  tellRequester,
  tellWatchers,
  type Ticket,
  update,
  copiesNow,
  withCopies,
} from "./Support.ts";
import * as TicketFields from "./TicketFields.ts";

const {
  attachments,
  billables,
  emailLogs,
  incomingMails,
  objections,
  projects,
  projectTickets,
  ticketAliases,
  ticketBillables,
  ticketDrafts,
  ticketFees,
  ticketPlans,
  ticketReplies,
  tickets,
  ticketWatchers,
} = tables;

type Described = Readonly<Record<TicketField, string | null>>;

/** What each part of a ticket says, in the words of the operator. */
const described = Effect.fnUntraced(function* (id: TicketId) {
  const { read } = yield* Database;
  const wording = yield* officeWording;
  const { format, messages, translate } = wording;
  const { report, vocabulary } = messages;
  const named = { columns: { name: true } } as const;
  const {
    assignee,
    closedBy,
    contact,
    copies,
    customer,
    department,
    guestName,
    pinned,
    priority,
    service,
    state,
    subject,
    tags,
  } = yield* known(
    read.query.tickets.findFirst({
      where: { id },
      with: {
        state: stateShown,
        assignee: named,
        contact: { columns: { name: true, email: true } },
        customer: named,
        department: named,
        service: ofService,
      },
    }),
  );
  const product = Predicate.isNull(service) ? null : translate(itemName(service));
  const domain = service?.domain ?? null;
  return {
    requester: contact?.name ?? contact?.email ?? customer?.name ?? guestName,
    subject,
    department: translate(department.name),
    status: statusName(wording, state),
    priority: vocabulary.priority[priority],
    assignee: assignee?.name ?? null,
    service: product === null || domain === null ? product : messages.invoice.named(product, format.host(domain)),
    copies: Array.isReadonlyArrayNonEmpty(copies) ? format.list(Array.map(copies, Struct.get("email"))) : null,
    pinned: pinned ? report.answer.yes : null,
    tags: Array.isReadonlyArrayNonEmpty(tags) ? format.list(tags) : null,
    closedBy: Predicate.isNull(closedBy) ? null : vocabulary.closers[closedBy],
  } satisfies Described;
});

/** Changes a ticket, and writes into the log what is different then. */
export const changing = Effect.fnUntraced(function* <A, E, R>(ticket: Ticket, change: Effect.Effect<A, E, R>) {
  const { read } = yield* Database;
  const filedIn = known(
    read.query.tickets.findFirst({
      where: { id: ticket.id },
      columns: { departmentId: true },
      with: { state: stateShown },
    }),
  );
  const [before, former] = yield* Effect.all([described(ticket.id), filedIn]);
  yield* change;
  const [after, { departmentId, state }] = yield* Effect.all([described(ticket.id), filedIn]);
  const isTurned = (former.state.meaning === "done") !== (state.meaning === "done");
  const changes = pipe(
    TicketField.literals,
    // That it is closed or open again stands in the log already.
    Array.filter((field) => before[field] !== after[field] && !(field === "status" && isTurned)),
    // What a subject said before may be the very thing that has to go.
    Array.map((field): TicketChange => ({ field, from: field === "subject" ? null : before[field], to: after[field] })),
  );
  if (Array.isReadonlyArrayNonEmpty(changes)) {
    yield* record(ticket, {
      _tag: "TicketEdited",
      ...referenceOf(ticket),
      changes,
      departmentId: departmentId === former.departmentId ? null : departmentId,
    });
  } else if (isTurned) yield* tellWatchers(ticket.id);
  yield* askOpinion(ticket);
});

/** Files a ticket in another way, and tells whoever takes care of it now. */
const file = Effect.fnUntraced(function* (ticket: Ticket, adminId: AdminId, { copies, ...filing }: TicketEdit) {
  const { id } = ticket;
  const { assigneeId, serviceId } = filing;
  if (Predicate.isNotNullish(serviceId) && serviceId !== ticket.serviceId) {
    yield* Predicate.isNull(ticket.customerId) ? new NotFound() : ofAccount(ticket.customerId)(checkService(serviceId));
  }
  const isGiven = Predicate.isNotNullish(assigneeId) && assigneeId !== ticket.assigneeId;
  if (isGiven) yield* Colleagues.requireAble(assigneeId, "Ticket");
  const values = {
    ...filing,
    ...(copies === undefined ? {} : { copies: copiesNow(ticket.copies, "staff", copies) }),
  };
  yield* changing(ticket, Array.isReadonlyArrayEmpty(Struct.keys(values)) ? Effect.void : update(id, values));
  yield* Sendings.follow(id, Struct.pick(values, ["assigneeId", "status"]));
  if (isGiven && assigneeId !== adminId) yield* tellAssignee(id, assigneeId);
});

export const edit = Effect.fn("Filing.edit")(function* (id: TicketId, { seen, ...filing }: TicketEditInput) {
  return yield* asStaff(id, (ticket, adminId) => file(ticket, adminId, filing), seen);
});

/** Gives a ticket of somebody who has left to another, or to nobody. */
export const passOn = Effect.fn("Filing.passOn")((id: TicketId, from: AdminId, assigneeId: AdminId | null) =>
  locking(
    id,
    Effect.fnUntraced(function* (ticket) {
      if (ticket.assigneeId !== from) return;
      yield* changing(ticket, update(id, { assigneeId }));
      yield* Sendings.follow(id, { assigneeId });
    }),
  ),
);

/**
 * Gives a ticket to a department and to somebody there. Whoever does that can leave them a note, and may see the ticket no
 * more afterwards. When it is to be answered stays as it was, as the customer has waited all the same.
 */
export const handOver = Effect.fn("Filing.handOver")(function* (
  id: TicketId,
  { assigneeId, departmentId, note, seen, watches }: Omit<TicketHandover, "watches"> & { readonly watches?: boolean },
) {
  return yield* asStaff(
    id,
    Effect.fnUntraced(function* (ticket, adminId) {
      const isGiven = Predicate.isNotNull(assigneeId) && assigneeId !== ticket.assigneeId;
      if (isGiven) yield* Colleagues.requireAble(assigneeId, "Ticket");
      if (watches !== undefined) yield* watches ? attend(id, adminId) : leave(id, adminId);
      yield* changing(ticket, update(id, { assigneeId, departmentId }));
      yield* Sendings.follow(id, { assigneeId });
      if (String.isNonEmpty(note)) yield* say(ticket, adminId, { message: note, internal: true }, []);
      if (isGiven && assigneeId !== adminId) yield* tellAssignee(id, assigneeId);
    }),
    seen,
  );
});

/** Says who else gets the answers in one's own ticket. They hear nothing before staff have written. */
export const share = Effect.fn("Filing.share")(function* (number: TicketNumber, { copies }: CopiesInput) {
  const { find } = yield* Requester;
  const ticket = yield* find(number);
  yield* changing(ticket, update(ticket.id, { copies: copiesNow(ticket.copies, "customer", copies) }));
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

/** Parts a ticket from the projects and the billable items of anybody but the one who asks there now. */
const partFromOthers = Effect.fnUntraced(function* (id: TicketId, customerId: CustomerId | null) {
  const writer = yield* Writer;
  const isOther = (owner: AnyPgColumn) => (customerId === null ? isNotNull(owner) : ne(owner, customerId));
  const theirProjects = writer.select({ id: projects.id }).from(projects).where(isOther(projects.customerId));
  const theirItems = writer.select({ id: billables.id }).from(billables).where(isOther(billables.customerId));
  yield* writer
    .delete(projectTickets)
    .where(and(eq(projectTickets.ticketId, id), inArray(projectTickets.projectId, theirProjects)));
  yield* writer
    .delete(ticketBillables)
    .where(and(eq(ticketBillables.ticketId, id), inArray(ticketBillables.billableId, theirItems)));
});

/**
 * Gives a ticket to a customer, be it of another one, of a guest, or of another contact. It is still about its service
 * if that goes along.
 */
export const move = Effect.fn("Filing.move")(function* (
  id: TicketId,
  { contactId, customerId }: TicketOwner,
  along: ReadonlyArray<ServiceId> = [],
) {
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
        yield* writer.delete(objections).where(eq(objections.ticketId, id));
        // What was proposed to somebody is not for somebody else.
        yield* writer.delete(ticketFees).where(eq(ticketFees.ticketId, id));
        yield* partFromOthers(id, customerId);
      }
      yield* changing(
        ticket,
        update(id, {
          ...owner,
          guestName: null,
          guestEmail: null,
          accessKey: null,
          openerKey: null,
          accessEndsAt: null,
          serviceId:
            isSame || (Predicate.isNotNull(ticket.serviceId) && Array.contains(along, ticket.serviceId))
              ? ticket.serviceId
              : null,
        }),
      );
    }),
  );
});

/** Changes who has to do with a ticket, on both sides. */
export const involve = Effect.fn("Filing.involve")(function* (
  id: TicketId,
  { closedBy, copies, owner, seen, watchers }: TicketPeople,
) {
  const writer = yield* Writer;
  return yield* asStaff(
    id,
    Effect.fnUntraced(function* (ticket) {
      const watching = yield* writer
        .select({ adminId: ticketWatchers.adminId })
        .from(ticketWatchers)
        .where(eq(ticketWatchers.ticketId, id));
      const before = Array.map(watching, Struct.get("adminId"));
      yield* Effect.forEach(Array.difference(watchers, before), (adminId) =>
        Effect.andThen(Colleagues.requireAble(adminId, "Ticket"), attend(id, adminId)),
      );
      yield* Effect.forEach(Array.difference(before, watchers), (adminId) => leave(id, adminId));
      yield* changing(ticket, update(id, { closedBy, copies: copiesNow(ticket.copies, "staff", copies) }));
      const isOther = owner?.customerId !== ticket.customerId || owner.contactId !== ticket.contactId;
      if (owner !== undefined && isOther) yield* move(id, owner);
    }),
    seen,
  );
});

/** The customer who has asked, if a ticket is of one. */
const holderOf = Effect.fnUntraced(function* (id: TicketId) {
  const { read } = yield* Database;
  const { customerId } = yield* asked(read.query.tickets.findFirst({ where: { id }, columns: { customerId: true } }));
  return customerId;
});

/** What would come of giving a ticket to a customer. */
export const foreseeMove = Effect.fn("Filing.foreseeMove")(function* (id: TicketId, owner: TicketOwner) {
  const holder = yield* inquiry(holderOf(id));
  const both = Predicate.isNull(holder) ? [owner.customerId] : [holder, owner.customerId];
  return yield* foreseen(both, move(id, owner));
});

/** Those of some tickets that whoever asks sees. */
const ticketsSeen = Effect.fnUntraced(function* (ids: ReadonlyArray<TicketId>) {
  const { read } = yield* Database;
  const found = yield* read.query.tickets.findMany({
    where: { id: { in: [...ids] }, ...seenBy(yield* colleague) },
    columns: { id: true },
  });
  return Array.map(found, Struct.get("id"));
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

/** A message that is in the ticket. About a mail that waits there staff decide in another way. */
const isReply = (ticketId: TicketId, id: TicketReplyId) =>
  and(eq(ticketReplies.ticketId, ticketId), eq(ticketReplies.id, id), eq(ticketReplies.held, false));

/** The mails that a ticket has left in wsctl: those that told of it, and those that came in for it. */
const mailsOf = (of: ReadonlyArray<TicketId>) => ({
  sent: inArray(emailLogs.ticketId, of),
  received: inArray(incomingMails.ticketId, of),
});

/** What holds some words in a ticket. A mail that came in quotes what others wrote before it. */
const holding = Effect.fnUntraced(function* (id: TicketId, { words }: Redaction) {
  const { read } = yield* Database;
  const { received, sent } = mailsOf([id]);
  const holds = (...columns: ReadonlyArray<AnyPgColumn>) =>
    or(...Array.flatMap(columns, (column) => Array.map(words, (word) => sql`strpos(${column}, ${word}) > 0`)));
  return yield* Effect.all({
    replies: read
      .select({ id: ticketReplies.id, message: ticketReplies.message })
      .from(ticketReplies)
      .where(and(eq(ticketReplies.ticketId, id), holds(ticketReplies.message))),
    sent: read
      .select({ id: emailLogs.id, subject: emailLogs.subject, body: emailLogs.body })
      .from(emailLogs)
      .where(and(sent, holds(emailLogs.subject, emailLogs.body))),
    received: read
      .select({ id: incomingMails.id, subject: incomingMails.subject, message: incomingMails.message })
      .from(incomingMails)
      .where(and(received, holds(incomingMails.subject, incomingMails.message))),
  });
});

/** Blacks out some words wherever they stand in a ticket and in its mails. The log says that it was done, and not to what. */
export const redact = Effect.fn("Filing.redact")(function* (id: TicketId, redaction: Redaction) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const without = (text: string) => redacted(text, redaction.words);
  yield* asStaff(
    id,
    Effect.fnUntraced(function* (ticket) {
      const { received, replies, sent } = yield* holding(id, redaction);
      // Somebody else has done it by now, and the log is not to say it twice.
      yield* asked(Effect.succeed(Option.getOrUndefined(Array.head([...replies, ...sent, ...received]))));
      yield* writer
        .update(tickets)
        .set({ subject: without(ticket.subject) })
        .where(eq(tickets.id, id));
      yield* Effect.forEach(replies, (reply) =>
        writer
          .update(ticketReplies)
          .set({ message: without(reply.message), editedAt: now })
          .where(eq(ticketReplies.id, reply.id)),
      );
      yield* Effect.forEach(sent, (mail) =>
        writer
          .update(emailLogs)
          .set({ subject: without(mail.subject), body: without(mail.body) })
          .where(eq(emailLogs.id, mail.id)),
      );
      yield* Effect.forEach(received, (mail) =>
        writer
          .update(incomingMails)
          .set({ subject: without(mail.subject), message: without(mail.message) })
          .where(eq(incomingMails.id, mail.id)),
      );
      yield* record(ticket, { _tag: "TicketRedacted", ...referenceOf(ticket) });
    }),
  );
});

/** In how much some words stand that are to be blacked out. */
export const foreseeRedaction = Effect.fn("Filing.foreseeRedaction")(function* (id: TicketId, redaction: Redaction) {
  const { read } = yield* Database;
  yield* asked(read.query.tickets.findFirst({ where: { id, ...seenBy(yield* colleague) }, columns: { id: true } }));
  const { received, replies, sent } = yield* holding(id, redaction);
  return [...counting("Messages", replies.length), ...counting("Copies", sent.length + received.length)];
});

/** Deletes a message with its files, and the mail that it came with. */
export const removeReply = Effect.fn("Filing.removeReply")(function* (ticketId: TicketId, id: TicketReplyId) {
  const writer = yield* Writer;
  return yield* asStaff(
    ticketId,
    Effect.fnUntraced(function* (ticket) {
      yield* asked(first(writer.select({ id: ticketReplies.id }).from(ticketReplies).where(isReply(ticketId, id))));
      yield* writer.delete(incomingMails).where(eq(incomingMails.replyId, id));
      yield* writer.delete(ticketReplies).where(eq(ticketReplies.id, id));
      yield* settle(ticketId);
      yield* record(ticket, { _tag: "TicketMessageDeleted", ...referenceOf(ticket) });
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
 * Makes one ticket of several. All that was said is in the one that stays, and
 * belongs to whoever asked there. The numbers of the others lead to it.
 * Answers which one it is.
 */
export const merge = Effect.fn("Filing.merge")(function* ({ into, tickets: ids }: TicketMerger) {
  const { read } = yield* Database;
  const writer = yield* Writer;
  const who = yield* colleague;
  const found = yield* read.query.tickets.findMany({ where: { id: { in: [...ids] }, ...seenBy(who) } });
  if (found.length !== ids.length || !Array.isArrayNonEmpty(found)) return yield* new NotFound();
  const all = Array.sort(found, byAge);
  const id = into ?? all[0].id;
  const others = Array.filter(all, (one) => one.id !== id);
  if (others.length === all.length) return yield* new NotFound();
  yield* asStaff(
    id,
    Effect.fnUntraced(function* (ticket) {
      const formerIds = Array.map(others, Struct.get("id"));
      yield* Effect.forEach(others, (other) => (isOfSame(ticket, other) ? Effect.void : nameWriters(other)));
      yield* writer.update(ticketReplies).set({ ticketId: id }).where(inArray(ticketReplies.ticketId, formerIds));
      yield* writer.update(incomingMails).set({ ticketId: id }).where(inArray(incomingMails.ticketId, formerIds));
      yield* writer.update(emailLogs).set({ ticketId: id }).where(inArray(emailLogs.ticketId, formerIds));
      const strangers = Array.map(
        Array.filter(others, (other) => !isOfSame(ticket, other)),
        Struct.get("id"),
      );
      yield* writer.update(ticketAliases).set({ accessKey: null }).where(inArray(ticketAliases.ticketId, strangers));
      yield* writer.delete(objections).where(inArray(objections.ticketId, strangers));
      yield* writer.delete(ticketFees).where(inArray(ticketFees.ticketId, strangers));
      yield* writer.update(ticketFees).set({ ticketId: id }).where(inArray(ticketFees.ticketId, formerIds));
      yield* writer.update(objections).set({ ticketId: id }).where(inArray(objections.ticketId, formerIds));
      yield* writer.update(ticketAliases).set({ ticketId: id }).where(inArray(ticketAliases.ticketId, formerIds));
      yield* writer.update(ticketPlans).set({ ticketId: id }).where(inArray(ticketPlans.ticketId, formerIds));
      yield* writer.update(ticketBillables).set({ ticketId: id }).where(inArray(ticketBillables.ticketId, formerIds));
      const worked = yield* writer
        .select({ projectId: projectTickets.projectId })
        .from(projectTickets)
        .where(inArray(projectTickets.ticketId, formerIds));
      if (Array.isReadonlyArrayNonEmpty(worked)) {
        yield* writer
          .insert(projectTickets)
          .values(Array.map(worked, ({ projectId }) => ({ projectId, ticketId: id })))
          .onConflictDoNothing();
      }
      yield* partFromOthers(id, ticket.customerId);
      yield* TicketFields.takeOver(id, formerIds);
      const watching = yield* writer
        .select({ adminId: ticketWatchers.adminId })
        .from(ticketWatchers)
        .where(inArray(ticketWatchers.ticketId, formerIds));
      if (Array.isReadonlyArrayNonEmpty(watching)) {
        yield* writer
          .insert(ticketWatchers)
          .values(Array.map(watching, ({ adminId }) => ({ ticketId: id, adminId })))
          .onConflictDoNothing();
      }
      yield* Sendings.giveUp(formerIds);
      // Of what somebody has begun in several of them, the latest stays.
      const begun = yield* writer
        .select()
        .from(ticketDrafts)
        .where(inArray(ticketDrafts.ticketId, formerIds))
        .orderBy(desc(ticketDrafts.changedAt));
      if (Array.isReadonlyArrayNonEmpty(begun)) {
        yield* writer
          .insert(ticketDrafts)
          .values(Array.map(begun, (draft) => ({ ...draft, ticketId: id })))
          .onConflictDoNothing();
      }
      yield* writer.delete(tickets).where(inArray(tickets.id, formerIds));
      yield* writer.insert(ticketAliases).values(
        Array.map(others, (other) => ({
          id: other.id,
          number: other.number,
          accessKey: isOfSame(ticket, other) && other.accessEndsAt === null ? other.accessKey : null,
          ticketId: id,
        })),
      );
      yield* update(id, {
        // What became a part of it is not for whoever had only typed an address.
        openerKey: null,
        createdAt: all[0].createdAt,
        status: Array.max(all, byLastReply).status,
        assigneeId: pipe(
          Array.prepend(others, ticket),
          Array.map(Struct.get("assigneeId")),
          Array.findFirst(Predicate.isNotNull),
          Option.getOrNull,
        ),
        copies: withCopies([], Array.flatMap(all, Struct.get("copies"))),
        tags: withTags(ticket.tags, Array.flatMap(others, Struct.get("tags"))),
        pinned: Array.some(all, Struct.get("pinned")),
      });
      yield* settle(id);
      const merged = Array.map(others, Struct.get("number"));
      yield* record(ticket, { _tag: "TicketsMerged", ...referenceOf(ticket), merged }, ticket);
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
      const told = Array.filter(chosen, ({ held, internal }) => !held && !internal);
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
          "source",
        ]),
        ...values,
        status: last.author === "staff" ? "answered" : "open",
        createdAt: begin.createdAt,
      });
      yield* writer.update(ticketReplies).set({ ticketId: made.id }).where(isChosen);
      yield* writer.update(incomingMails).set({ ticketId: made.id }).where(inArray(incomingMails.replyId, replies));
      yield* writer.update(emailLogs).set({ ticketId: made.id }).where(inArray(emailLogs.replyId, replies));
      yield* settle(id);
      yield* settle(made.id);
      if (tells) yield* tellRequester(made, { _tag: "TicketOpened", replyId: begin.id });
      yield* record(ticket, { _tag: "TicketSplit", ...referenceOf(ticket), into: made.number }, ticket);
      yield* audit({ _tag: "TicketOpened", ...referenceOf(made) }, ticket.customerId);
      return yield* openedOf(made);
    }),
  );
});

/** Does something with one ticket after the other. Those that somebody has deleted meanwhile are left out. */
const withEach = <A, E, R>(ids: ReadonlyArray<TicketId>, change: (id: TicketId) => Effect.Effect<A, E, R>) =>
  Effect.forEach(
    ids,
    (id) =>
      operation(change(id)).pipe(
        Effect.asVoid,
        Effect.catchIf(Schema.is(NotFound), () => Effect.void),
      ),
    { discard: true },
  );

/** Files some tickets in the same way. */
export const editSome = Effect.fn("Filing.editSome")(
  ({ tagged = [], tickets: ids, untagged = [], ...filing }: TicketsEdit) =>
    withEach(ids, (id) =>
      asStaff(id, (ticket, adminId) =>
        file(ticket, adminId, { ...filing, tags: withTags(Array.difference(ticket.tags, untagged), tagged) }),
      ),
    ),
);

/** Gives some tickets to a department and to somebody there. Whoever watches one of them goes on doing so. */
export const handOverSome = Effect.fn("Filing.handOverSome")(({ tickets: ids, ...handover }: TicketsHandover) =>
  withEach(ids, (id) => handOver(id, handover)),
);

/** The address from which whoever asked writes. */
const senderOf = Effect.fnUntraced(function* (id: TicketId) {
  const { read } = yield* Database;
  const { contact, customer, guestEmail } = yield* known(
    read.query.tickets.findFirst({
      where: { id },
      columns: { guestEmail: true },
      with: { contact: { columns: { email: true } }, customer: { columns: { email: true } } },
    }),
  );
  return yield* known(Effect.succeed(guestEmail ?? contact?.email ?? customer?.email ?? undefined));
});

/** Ignores mail from whoever asked, as theirs is unwanted, and deletes the ticket. */
const block = (id: TicketId) =>
  Effect.andThen(
    asStaff(id, () => Effect.flatMap(senderOf(id), Incoming.block)),
    remove(id),
  );

/** What goes with some tickets. */
export const foreseeRemoval = Effect.fn("Filing.foreseeRemoval")(function* ({ tickets: ids }: SomeTickets) {
  const { read } = yield* Database;
  const seen = yield* ticketsSeen(ids);
  const { received, sent } = mailsOf(seen);
  const theirs = inArray(ticketReplies.ticketId, seen);
  const counts = yield* Effect.all({
    messages: read.$count(ticketReplies, theirs),
    files: read.$count(
      attachments,
      inArray(attachments.replyId, read.select({ id: ticketReplies.id }).from(ticketReplies).where(theirs)),
    ),
    sent: read.$count(emailLogs, sent),
    received: read.$count(incomingMails, received),
  });
  return [
    ...counting("Tickets", seen.length),
    ...counting("Messages", counts.messages),
    ...counting("Files", counts.files),
    ...counting("Copies", counts.sent + counts.received),
  ];
});

export const removeSome = Effect.fn("Filing.removeSome")(({ block: blocks, tickets: ids }: TicketRemoval) =>
  withEach(ids, blocks ? block : remove),
);
