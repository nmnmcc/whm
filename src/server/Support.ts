/**
 * Tickets: what customers and guests ask, and what staff answer.
 *
 * Two sides write to a ticket. The side that asks is a `Requester`, who is a
 * customer or a guest with the key of the ticket, and finds no other tickets.
 * Administrators find the tickets of their departments, or every ticket if
 * they belong to no department.
 */
import { and, count, eq, gt, inArray, ne, or, sql } from "drizzle-orm";
import { Array, Context, DateTime, Duration, Effect, Option, Predicate, Redacted, Struct } from "effect";
import { Mac } from "effect/crypto";

import { NotFound } from "#domain/Errors";
import type {
  AdminId,
  AttachmentId,
  CannedReplyId,
  ContactId,
  CustomerId,
  DepartmentId,
  ServiceId,
  TicketId,
  TicketReplyId,
} from "#domain/Ids";
import type { Language } from "#domain/Language";
import type { OpenMessage } from "#domain/Message";
import { pageOf, size } from "#domain/Page";
import {
  type Admission,
  type CannedReplyInput,
  type DepartmentInput,
  type GuestTicketInput,
  maxCopies,
  numberAlphabet,
  numberLength,
  type ReplyInput,
  type Requester as RequesterView,
  type StaffReplyInput,
  type StaffTicketEntry,
  type StaffTicketView,
  type TicketEdit,
  type TicketEntry,
  type TicketFilter,
  type TicketInput,
  TicketNumber,
  type TicketView,
} from "#domain/Support";
import type { Email } from "#domain/Text";
import type { Translated } from "#domain/Translated";
import { WaitingTicketStatus } from "#domain/Vocabulary";

import { Actor, type ActorKind, columns } from "./Actor.ts";
import { sending, type StoredFile, type Upload, withFiles } from "./Attachments.ts";
import { Database, type Failure, Writer } from "./database/Database.ts";
import { isAfter } from "./database/Paging.ts";
import * as tables from "./database/schema/index.ts";
import { given, matching, searchable } from "./database/Search.ts";
import { mail, mailAdmin, mailCustomer, mailStaff } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import { Account, asked, audit, first, known, Office, officeWording, operation, withAccount } from "./Operation.ts";
import { ofName } from "./Reference.ts";
import * as Tokens from "./security/Tokens.ts";
import { serviceOf } from "./Services.ts";

const { attachments, cannedReplies, departments, incomingMails, ticketReplies, tickets } = tables;

export type Ticket = typeof tickets.$inferSelect;
type Files = ReadonlyArray<StoredFile>;

/** Who writes a message. */
export type Author =
  | { readonly author: "staff"; readonly adminId: AdminId }
  | { readonly author: "customer"; readonly contactId: ContactId | null }
  /** The sender is known if it is someone else than who asked, such as a colleague who gets copies. */
  | { readonly author: "guest"; readonly sender: Email | null };

/** Whose ticket it is. */
export type Owner =
  | { readonly customerId: CustomerId; readonly contactId: ContactId | null; readonly language: Language }
  | { readonly guestName: string; readonly guestEmail: Email; readonly language: Language };

const referenceOf = ({ id, number }: Pick<Ticket, "id" | "number">) => ({ ticketId: id, ticket: number });

/** Adds a message to a ticket. */
const add = Effect.fnUntraced(function* (
  ticketId: TicketId,
  author: Author,
  values: { readonly message: string; readonly internal?: boolean; readonly held?: boolean },
  files: Files,
) {
  const writer = yield* Writer;
  const { id: replyId } = yield* known(
    first(
      writer
        .insert(ticketReplies)
        .values({ ...values, ...author, ticketId })
        .returning({ id: ticketReplies.id }),
    ),
  );
  if (Array.isReadonlyArrayNonEmpty(files)) {
    yield* writer.insert(attachments).values(Array.map(files, (file) => ({ ...file, replyId })));
  }
  return replyId;
});

const update = (id: TicketId, values: Partial<typeof tickets.$inferInsert>) =>
  Writer.use((writer) => writer.update(tickets).set(values).where(eq(tickets.id, id)));

/** Writes to the side that asked: the customer or guest, whoever opened the ticket for them, and those who get copies. */
const tellRequester = Effect.fnUntraced(function* (ticket: Ticket, message: OpenMessage) {
  const { contactId, copies, customerId, guestEmail } = ticket;
  const { read } = yield* Database;
  if (Predicate.isNull(customerId)) {
    const to = Array.dedupe([...Array.fromNullishOr(guestEmail), ...copies]);
    return yield* mail({ _tag: "Addresses", customerId, to }, message);
  }
  const { contacts, email } = yield* known(
    read.query.customers.findFirst({
      where: { id: customerId },
      columns: { email: true },
      with: { contacts: { columns: { id: true, email: true, copies: true } } },
    }),
  );
  yield* mailCustomer(customerId, message);
  const asking = Array.filter(contacts, ({ id }) => id === contactId);
  const told = Array.filter(contacts, (contact) => Array.contains(contact.copies, "support"));
  const others = Array.difference(Array.dedupe([...Array.map(asking, ({ email: address }) => address), ...copies]), [
    email,
    ...Array.map(told, ({ email: address }) => address),
  ]);
  return Array.isReadonlyArrayEmpty(others)
    ? undefined
    : yield* mail({ _tag: "Addresses", customerId, to: others }, message);
});

/** How many tickets someone can open within an hour and be sent a confirmation of each. */
const confirmations = 5;

/**
 * Whether someone opens so many tickets that they get no more confirmations.
 * Otherwise a program that answers every mail would never stop talking with
 * wsctl, and a stranger could have wsctl flood the address of somebody else.
 */
const opensMany = Effect.fnUntraced(function* ({ customerId, guestEmail }: Ticket) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const opened = yield* writer.$count(
    tickets,
    and(
      Predicate.isNull(customerId)
        ? eq(tickets.guestEmail, sql.param(guestEmail, tickets.guestEmail))
        : eq(tickets.customerId, customerId),
      gt(tickets.createdAt, DateTime.subtractDuration(now, Duration.hours(1))),
    ),
  );
  return opened > confirmations;
});

/** Who gets copies, with others as far as there is room. */
const withCopies = (copies: ReadonlyArray<Email>, others: ReadonlyArray<Email>) =>
  Array.take(Array.dedupe([...copies, ...others]), maxCopies);

type Question = Pick<TicketInput, "departmentId" | "message" | "priority" | "subject"> &
  Partial<Pick<TicketInput, "serviceId">>;

/** Opens a ticket with its first message. */
export const begin = Effect.fn("Support.begin")(function* (
  owner: Owner,
  author: Author,
  { message, ...values }: Question,
  files: Files,
  /** Who gets copies of the answers. */
  copies: ReadonlyArray<Email> = [],
) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const isOurs = author.author === "staff";
  const ticket = yield* known(
    first(
      writer
        .insert(tickets)
        .values({
          ...values,
          ...owner,
          number: TicketNumber.make(yield* Tokens.text(numberLength, numberAlphabet)),
          accessKey: "customerId" in owner ? null : yield* Tokens.text(32, numberAlphabet),
          copies: withCopies([], copies),
          status: isOurs ? "answered" : "open",
          createdAt: now,
          lastReplyAt: now,
        })
        .returning(),
    ),
  );
  const replyId = yield* add(ticket.id, author, { message }, files);
  if (isOurs) yield* tellRequester(ticket, { _tag: "TicketReplied", replyId });
  else {
    // Whom someone has named hears nothing before staff have written. Otherwise wsctl would write to anybody for them.
    if (!(yield* opensMany(ticket))) yield* tellRequester({ ...ticket, copies: [] }, { _tag: "TicketOpened", replyId });
    yield* mailStaff({ _tag: "StaffTicket", replyId });
  }
  yield* audit({ _tag: "TicketOpened", ...referenceOf(ticket) }, ticket.customerId);
  const { accessKey: key, id, number } = ticket;
  return { id, number, replyId, key: Predicate.isNull(key) ? null : Redacted.make(key) };
});

/** Adds what the side that asked writes. A closed ticket is open again. */
export const receive = Effect.fn("Support.receive")(function* (
  ticket: Ticket,
  author: Author,
  { message }: ReplyInput,
  files: Files,
  /** Who gets copies from now on as well. */
  copies: ReadonlyArray<Email> = [],
) {
  const { now } = yield* Office;
  const replyId = yield* add(ticket.id, author, { message }, files);
  yield* update(ticket.id, {
    status: "customer_reply",
    lastReplyAt: now,
    copies: withCopies(ticket.copies, copies),
  });
  yield* mailStaff({ _tag: "StaffTicket", replyId });
  yield* audit({ _tag: "TicketReplied", ...referenceOf(ticket) }, ticket.customerId);
  return replyId;
});

/** Keeps what someone has written who has no part in the ticket. Staff are told, who decide what becomes of it. */
export const hold = Effect.fn("Support.hold")(function* (
  ticketId: TicketId,
  sender: Email,
  { message }: ReplyInput,
  files: Files,
) {
  const replyId = yield* add(ticketId, { author: "guest", sender }, { message, held: true }, files);
  yield* mailStaff({ _tag: "StaffHeldMail", replyId });
  return replyId;
});

/** The contact who acts for the customer, unless it is the owner. */
const contactOf = (actor: ActorKind) => (actor._tag === "Customer" ? actor.contactId : null);

/** The departments that take the tickets of visitors. Guests cannot write to those that are for customers only. */
const openTo = (visitor: "customer" | "guest") => ({
  hidden: false,
  ...(visitor === "guest" ? { customersOnly: false } : {}),
});

const checkDepartment = Effect.fnUntraced(function* (id: DepartmentId, visitor: "customer" | "guest") {
  const { read } = yield* Database;
  const found = yield* read.query.departments.findFirst({ where: { id, ...openTo(visitor) }, columns: { id: true } });
  return found === undefined ? yield* refuse("department_closed") : undefined;
});

const checkService = (id: ServiceId | null) => (Predicate.isNull(id) ? Effect.void : Effect.asVoid(serviceOf(id)));

/** The account as the one whose ticket it is, with the language of the contact who asks. */
const ownerOf = Effect.fnUntraced(function* (contactId: ContactId | null) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const contact = Predicate.isNull(contactId)
    ? undefined
    : yield* asked(
        read.query.contacts.findFirst({
          where: { id: contactId, customerId: customer.id },
          columns: { language: true },
        }),
      );
  return { customerId: customer.id, contactId, language: contact?.language ?? customer.language } satisfies Owner;
});

/** Opens a ticket for the customer, or for the contact who acts for them. */
export const open = Effect.fn("Support.open")(function* (input: TicketInput, files: Files) {
  const contactId = contactOf(yield* Actor);
  yield* checkDepartment(input.departmentId, "customer");
  yield* checkService(input.serviceId);
  return yield* begin(yield* ownerOf(contactId), { author: "customer", contactId }, input, files);
});

/** How many tickets a visitor can open without an account. */
const ticketsOfGuests: Limits.Limit = { limit: 10, window: "1 hour" };

/** Opens a ticket for someone without an account, with the files that they send. */
export const openAsGuest = Effect.fn("Support.openAsGuest")(function* <E = never, R = never>(
  { email, language, name, ...question }: GuestTicketInput,
  uploads: ReadonlyArray<Upload<E, R>>,
) {
  const { ip } = columns(yield* Actor);
  yield* Limits.allow(["ticket", Limits.visitorOf(ip)], ticketsOfGuests);
  const owner = { guestName: name, guestEmail: email, language };
  return yield* withFiles(uploads, (files) =>
    operation(
      Effect.andThen(
        checkDepartment(question.departmentId, "guest"),
        begin(owner, { author: "guest", sender: null }, question, files),
      ),
    ),
  );
});

/** The side that asks, and how it finds its tickets. */
export class Requester extends Context.Service<
  Requester,
  {
    readonly author: Author;
    readonly find: (number: TicketNumber) => Effect.Effect<Ticket, NotFound | Failure>;
  }
>()("wsctl/server/Support/Requester") {}

/** Runs an effect for the customer of the account, or the contact who acts for them. */
export const asCustomer = Effect.provideServiceEffect(
  Requester,
  Effect.gen(function* () {
    const { read } = yield* Database;
    const { customer } = yield* Account;
    const contactId = contactOf(yield* Actor);
    return Requester.of({
      author: { author: "customer", contactId },
      find: (number) => asked(read.query.tickets.findFirst({ where: { number, customerId: customer.id } })),
    });
  }),
);

const encoder = new TextEncoder();

/** Runs an effect for someone who has the key of a ticket. */
export const asGuest = (key: Redacted.Redacted) =>
  Effect.provideServiceEffect(
    Requester,
    Effect.gen(function* () {
      const { read } = yield* Database;
      const shown = encoder.encode(Redacted.value(key));
      return Requester.of({
        author: { author: "guest", sender: null },
        find: (number) =>
          asked(read.query.tickets.findFirst({ where: { number, customerId: { isNull: true } } })).pipe(
            Effect.filterOrFail(
              ({ accessKey }) =>
                Predicate.isNotNull(accessKey) && Mac.timingSafeEqual(encoder.encode(accessKey), shown),
              () => new NotFound(),
            ),
          ),
      });
    }),
  );

/** Adds a message to one's own ticket. */
export const reply = Effect.fn("Support.reply")(function* (number: TicketNumber, input: ReplyInput, files: Files) {
  const { author, find } = yield* Requester;
  yield* receive(yield* find(number), author, input, files);
});

/** Closes one's own ticket. Another message opens it again. */
export const close = Effect.fn("Support.close")(function* (number: TicketNumber) {
  const { find } = yield* Requester;
  const { customerId, status, ...ticket } = yield* find(number);
  if (status === "closed") return;
  yield* update(ticket.id, { status: "closed" });
  yield* audit({ _tag: "TicketClosed", ...referenceOf(ticket) }, customerId);
});

/** Closes a ticket that nobody has written in since it was answered. */
export const closeAnswered = Effect.fn("Support.closeAnswered")(function* (id: TicketId) {
  const writer = yield* Writer;
  const { customerId, ...ticket } = yield* asked(
    first(
      writer
        .update(tickets)
        .set({ status: "closed" })
        .where(and(eq(tickets.id, id), eq(tickets.status, "answered")))
        .returning({ id: tickets.id, number: tickets.number, customerId: tickets.customerId }),
    ),
  );
  yield* audit({ _tag: "TicketClosed", ...referenceOf(ticket) }, customerId);
});

/** Says how good an answer in one's own ticket was. */
export const rate = Effect.fn("Support.rate")(function* (number: TicketNumber, replyId: TicketReplyId, rating: number) {
  const writer = yield* Writer;
  const { find } = yield* Requester;
  const { id } = yield* find(number);
  const isAnswer = and(
    eq(ticketReplies.id, replyId),
    eq(ticketReplies.ticketId, id),
    eq(ticketReplies.author, "staff"),
    eq(ticketReplies.internal, false),
  );
  yield* asked(first(writer.update(ticketReplies).set({ rating }).where(isAnswer).returning({ id: ticketReplies.id })));
});

interface Listed extends Pick<Ticket, "id" | "lastReplyAt" | "number" | "priority" | "status" | "subject"> {
  readonly department: { readonly name: Translated };
}

const entryOf = ({ department, id, lastReplyAt, number, priority, status, subject }: Listed): TicketEntry => ({
  id,
  lastReplyAt,
  number,
  priority,
  status,
  subject,
  department: department.name,
});

/** Goes on after a ticket in the order of the latest messages. */
const following = (before: TicketId | undefined) =>
  before === undefined
    ? {}
    : {
        RAW: ({ id, lastReplyAt }: Pick<typeof tickets, "id" | "lastReplyAt">) =>
          isAfter({ id, at: lastReplyAt }, { table: tickets, id: tickets.id, at: tickets.lastReplyAt }, before),
      };

const latest = { orderBy: { lastReplyAt: "desc", id: "desc" }, limit: size + 1 } as const;

/** The tickets of the account, those with the latest messages first. */
export const list = Effect.fn("Support.list")(function* (before?: TicketId) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const found = yield* read.query.tickets.findMany({
    ...latest,
    where: { customerId: customer.id, ...following(before) },
    with: { department: { columns: { name: true } } },
  });
  return pageOf(Array.map(found, entryOf));
});

/** The messages that both sides see: neither notes nor mails that staff have not let in. */
const shared = { internal: false, held: false } as const;

/** A ticket with its messages, with those that only staff see if they are asked for. */
const load = Effect.fnUntraced(function* (id: TicketId, side: "for staff" | "for the requester") {
  const { read } = yield* Database;
  const named = { columns: { name: true } } as const;
  const person = { columns: { id: true, name: true, email: true } } as const;
  return yield* known(
    read.query.tickets.findFirst({
      where: { id },
      with: {
        department: named,
        customer: { ...person, with: ofName.with },
        contact: person,
        assignee: { columns: { id: true, name: true } },
        service: { columns: { id: true, domain: true }, with: { product: named } },
        replies: {
          where: side === "for staff" ? {} : shared,
          orderBy: { id: "asc" },
          with: {
            admin: named,
            contact: named,
            mail: { columns: { id: true } },
            attachments: { columns: { id: true, name: true, size: true }, orderBy: { id: "asc" } },
          },
        },
      },
    }),
  );
});
type Loaded = Effect.Success<ReturnType<typeof load>>;

const serviceIn = ({ service }: Loaded) =>
  Predicate.isNull(service) ? null : { ...service, product: service.product.name };

/** A message with the name of its author. */
const replyOf =
  ({ customer, guestName }: Loaded) =>
  ({
    admin,
    attachments: files,
    author,
    contact,
    createdAt,
    id,
    message,
    rating,
    sender,
  }: Loaded["replies"][number]) => {
    const names = { staff: admin?.name, customer: contact?.name ?? customer?.name, guest: sender ?? guestName };
    return { id, author, name: names[author] ?? null, message, rating, createdAt, attachments: files };
  };

/** One's own ticket with its messages. */
export const view = Effect.fn("Support.view")(function* (number: TicketNumber) {
  const { find } = yield* Requester;
  const { id } = yield* find(number);
  const ticket = yield* load(id, "for the requester");
  return {
    ...entryOf(ticket),
    service: serviceIn(ticket),
    replies: Array.map(ticket.replies, replyOf(ticket)),
  } satisfies TicketView;
});

/** A file in one's own ticket. Those of messages that only staff see are not found. */
export const attachment = Effect.fn("Support.attachment")(function* (number: TicketNumber, id: AttachmentId) {
  const { read } = yield* Database;
  const { find } = yield* Requester;
  const { id: ticketId } = yield* find(number);
  return yield* sending(
    yield* asked(read.query.attachments.findFirst({ where: { id, reply: { ticketId, ...shared } } })),
  );
});

/** The administrator who acts, and the departments they belong to. */
const colleague = Effect.gen(function* () {
  const { read } = yield* Database;
  const actor = yield* Actor;
  if (actor._tag !== "Admin") return yield* new NotFound();
  const { id } = actor;
  const found = yield* asked(
    read.query.admins.findFirst({
      where: { id },
      columns: { id: true },
      with: { departments: { columns: { id: true } } },
    }),
  );
  return { adminId: id, departmentIds: Array.map(found.departments, Struct.get("id")) };
});
type Colleague = Effect.Success<typeof colleague>;

/** Whoever works for some departments only sees their tickets, and those that someone has given to them. */
const seenBy = ({ adminId, departmentIds }: Colleague) =>
  Array.isReadonlyArrayEmpty(departmentIds)
    ? {}
    : { OR: [{ departmentId: { in: departmentIds } }, { assigneeId: adminId }] };

/** The same as a condition on the table of tickets. Nothing is said if all of them are seen. */
export const isSeen = Effect.map(colleague, ({ adminId, departmentIds }) =>
  Array.isReadonlyArrayEmpty(departmentIds)
    ? undefined
    : or(inArray(tickets.departmentId, departmentIds), eq(tickets.assigneeId, adminId)),
);

/** Changes a ticket that the administrator sees, under the lock of its customer. */
const asStaff = Effect.fnUntraced(function* <A, E, R>(
  id: TicketId,
  change: (ticket: Ticket, adminId: AdminId) => Effect.Effect<A, E, R>,
) {
  const { read } = yield* Database;
  const who = yield* colleague;
  const ticket = yield* asked(read.query.tickets.findFirst({ where: { id, ...seenBy(who) } }));
  const changed = change(ticket, who.adminId);
  return yield* Predicate.isNull(ticket.customerId) ? changed : withAccount(ticket.customerId)(changed);
});

/** Opens a ticket to ask something of the customer. */
export const openFor = Effect.fn("Support.openFor")(function* (input: TicketInput, files: Files) {
  const { adminId } = yield* colleague;
  yield* checkService(input.serviceId);
  return yield* begin(yield* ownerOf(null), { author: "staff", adminId }, input, files);
});

/** Opens a ticket to ask something of someone without an account. */
export const openForGuest = Effect.fn("Support.openForGuest")(function* (
  { email, language, name, ...question }: GuestTicketInput,
  files: Files,
) {
  const { adminId } = yield* colleague;
  const owner = { guestName: name, guestEmail: email, language };
  return yield* begin(owner, { author: "staff", adminId }, question, files);
});

/** Adds an answer, which is sent to the side that asked, or a note, which only staff see. */
export const answer = Effect.fn("Support.answer")(function* (
  id: TicketId,
  { internal = false, message, status }: StaffReplyInput,
  files: Files,
) {
  const { now } = yield* Office;
  return yield* asStaff(
    id,
    Effect.fnUntraced(function* (ticket, adminId) {
      const replyId = yield* add(id, { author: "staff", adminId }, { message, internal }, files);
      if (internal) {
        if (status !== undefined) yield* update(id, { status });
        yield* audit({ _tag: "TicketNoted", ...referenceOf(ticket) });
        return replyId;
      }
      yield* update(id, { status: status ?? "answered", lastReplyAt: now });
      yield* tellRequester(ticket, { _tag: "TicketReplied", replyId });
      yield* audit({ _tag: "TicketReplied", ...referenceOf(ticket) }, ticket.customerId);
      return replyId;
    }),
  );
});

/** Finds a mail that waits in a ticket, for staff to decide about. */
const heldIn = Effect.fnUntraced(function* (ticketId: TicketId, id: TicketReplyId) {
  const { read } = yield* Database;
  const { sender } = yield* asked(
    read.query.ticketReplies.findFirst({ where: { id, ticketId, held: true }, columns: { sender: true } }),
  );
  return yield* known(Effect.succeed(sender ?? undefined));
});

/** Lets a mail into the ticket, so that the side that asked sees it, and its sender as well if they get copies. */
export const admit = Effect.fn("Support.admit")(function* (
  id: TicketId,
  replyId: TicketReplyId,
  { copies }: Admission,
) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  yield* asStaff(
    id,
    Effect.fnUntraced(function* (ticket) {
      const sender = yield* heldIn(id, replyId);
      yield* writer.update(ticketReplies).set({ held: false }).where(eq(ticketReplies.id, replyId));
      yield* writer.update(incomingMails).set({ outcome: "answered" }).where(eq(incomingMails.replyId, replyId));
      yield* update(id, {
        status: "customer_reply",
        lastReplyAt: now,
        copies: withCopies(ticket.copies, copies ? [sender] : []),
      });
      yield* audit({ _tag: "TicketMailAdmitted", ...referenceOf(ticket), sender }, ticket.customerId);
    }),
  );
});

/** Does without a mail that waits in a ticket. The log of the mails keeps what it said. */
export const dismissMail = Effect.fn("Support.dismissMail")(function* (id: TicketId, replyId: TicketReplyId) {
  const writer = yield* Writer;
  yield* asStaff(
    id,
    Effect.fnUntraced(function* (ticket) {
      const sender = yield* heldIn(id, replyId);
      yield* writer
        .update(incomingMails)
        .set({ outcome: "ignored", reason: "dismissed" })
        .where(eq(incomingMails.replyId, replyId));
      yield* writer.delete(ticketReplies).where(eq(ticketReplies.id, replyId));
      yield* audit({ _tag: "TicketMailDismissed", ...referenceOf(ticket), sender });
    }),
  );
});

/** Tells an administrator that a colleague has given them a ticket, if they want such mails. */
const tellAssignee = Effect.fnUntraced(function* (ticketId: TicketId, assigneeId: AdminId) {
  const { read } = yield* Database;
  const { notices } = yield* asked(
    read.query.admins.findFirst({ where: { id: assigneeId }, columns: { notices: true } }),
  );
  if (Array.contains(notices, "tickets")) yield* mailAdmin(assigneeId, { _tag: "StaffAssignment", ticketId });
});

export const edit = Effect.fn("Support.edit")(function* (id: TicketId, values: TicketEdit) {
  const { assigneeId } = values;
  yield* asStaff(
    id,
    Effect.fnUntraced(function* (ticket, adminId) {
      yield* update(id, values);
      if (Predicate.isNotNull(assigneeId) && assigneeId !== ticket.assigneeId && assigneeId !== adminId) {
        yield* tellAssignee(id, assigneeId);
      }
      yield* audit({ _tag: "TicketEdited", ...referenceOf(ticket) });
    }),
  );
});

/** Who asks. The database makes sure that a ticket is either a customer's or a guest's. */
const requesterOf = ({
  contact,
  customer,
  guestEmail,
  guestName,
}: Pick<Loaded, "contact" | "customer" | "guestEmail" | "guestName">): Effect.Effect<RequesterView> =>
  Predicate.isNotNull(customer)
    ? Effect.succeed({ _tag: "Customer", ...customer, contact })
    : Option.all({ name: Option.fromNullOr(guestName), email: Option.fromNullOr(guestEmail) }).pipe(
        Effect.fromOption,
        Effect.orDie,
        Effect.map((guest) => ({ _tag: "Guest", ...guest })),
      );

const searched = (text: string) => ({
  OR: [
    { RAW: (ticket: Parameters<typeof searchable.ticket>[0]) => given(matching(text, searchable.ticket(ticket))) },
    {
      customer: {
        RAW: (customer: Parameters<typeof searchable.customer>[0]) =>
          given(matching(text, searchable.customer(customer))),
      },
    },
  ],
});

const having = (status: NonNullable<TicketFilter["status"]>) =>
  status === "pending"
    ? ({ ne: "closed" } as const)
    : status === "waiting"
      ? { in: [...WaitingTicketStatus.literals] }
      : status;

/** The tickets that an administrator works on, those with the latest messages first. */
export const staffList = Effect.fn("Support.staffList")(function* ({
  before,
  search,
  status,
  ...filter
}: TicketFilter) {
  const { read } = yield* Database;
  const who = yield* colleague;
  const person = { columns: { id: true, name: true, email: true } } as const;
  const found = yield* read.query.tickets.findMany({
    ...latest,
    where: {
      AND: [
        seenBy(who),
        filter,
        status === undefined ? {} : { status: having(status) },
        search === undefined || search === "" ? {} : searched(search),
        following(before),
      ],
    },
    with: {
      department: { columns: { name: true } },
      customer: { ...person, with: ofName.with },
      contact: person,
      assignee: { columns: { id: true, name: true } },
    },
  });
  const entries = yield* Effect.forEach(found, (ticket) =>
    Effect.map(requesterOf(ticket), (requester): StaffTicketEntry => ({
      ...entryOf(ticket),
      requester,
      assignee: ticket.assignee,
      flagged: ticket.flagged,
    })),
  );
  return pageOf(entries);
});

/** How many tickets wait for an administrator in each status. */
export const counts = Effect.gen(function* () {
  const { read } = yield* Database;
  const { adminId, departmentIds } = yield* colleague;
  return yield* read
    .select({ status: tickets.status, count: count() })
    .from(tickets)
    .where(
      and(
        ne(tickets.status, "closed"),
        Array.isReadonlyArrayEmpty(departmentIds)
          ? undefined
          : or(inArray(tickets.departmentId, departmentIds), eq(tickets.assigneeId, adminId)),
      ),
    )
    .groupBy(tickets.status);
}).pipe(Effect.withSpan("Support.counts"));

/** A ticket with its messages and notes. */
export const staffView = Effect.fn("Support.staffView")(function* (id: TicketId) {
  const { read } = yield* Database;
  const who = yield* colleague;
  yield* asked(read.query.tickets.findFirst({ where: { id, ...seenBy(who) }, columns: { id: true } }));
  const ticket = yield* load(id, "for staff");
  const { assignee, copies, createdAt, departmentId, flagged, replies } = ticket;
  return {
    ...entryOf(ticket),
    requester: yield* requesterOf(ticket),
    service: serviceIn(ticket),
    assignee,
    copies,
    createdAt,
    departmentId,
    flagged,
    language: ticket.language,
    replies: Array.map(replies, (message) => ({
      ...replyOf(ticket)(message),
      internal: message.internal,
      held: message.held,
      sender: message.sender,
      mail: message.mail?.id ?? null,
    })),
  } satisfies StaffTicketView;
});

/** A file in a ticket that the administrator sees. */
export const staffAttachment = Effect.fn("Support.staffAttachment")(function* (id: AttachmentId) {
  const { read } = yield* Database;
  const who = yield* colleague;
  return yield* sending(
    yield* asked(read.query.attachments.findFirst({ where: { id, reply: { ticket: seenBy(who) } } })),
  );
});

/** The departments that someone can write to. */
export const departmentChoices = Effect.fn("Support.departmentChoices")(function* (visitor: "customer" | "guest") {
  const { read } = yield* Database;
  return yield* read.query.departments.findMany({
    where: openTo(visitor),
    orderBy: { position: "asc", id: "asc" },
    columns: { id: true, name: true, description: true },
  });
});

/** All departments, with the staff in them. */
export const departmentList = Effect.gen(function* () {
  const { read } = yield* Database;
  const found = yield* read.query.departments.findMany({
    orderBy: { position: "asc", id: "asc" },
    with: { admins: { columns: { id: true, name: true }, orderBy: { name: "asc" } } },
  });
  return Array.map(found, ({ admins, ...department }) => ({ ...department, staff: admins }));
}).pipe(Effect.withSpan("Support.departmentList"));

const departmentSaved = Effect.fnUntraced(function* ({ name }: DepartmentInput) {
  const { translate } = yield* officeWording;
  yield* audit({ _tag: "RecordSaved", record: "department", name: translate(name) });
});

export const addDepartment = Effect.fn("Support.addDepartment")(function* (input: DepartmentInput) {
  const writer = yield* Writer;
  const { id } = yield* known(first(writer.insert(departments).values(input).returning({ id: departments.id })));
  yield* departmentSaved(input);
  return id;
});

export const editDepartment = Effect.fn("Support.editDepartment")(function* (id: DepartmentId, input: DepartmentInput) {
  const writer = yield* Writer;
  yield* asked(
    first(writer.update(departments).set(input).where(eq(departments.id, id)).returning({ id: departments.id })),
  );
  yield* departmentSaved(input);
});

/** Removes a department that has no tickets. */
export const removeDepartment = Effect.fn("Support.removeDepartment")(function* (id: DepartmentId) {
  const writer = yield* Writer;
  const { translate } = yield* officeWording;
  const { name } = yield* asked(
    first(writer.delete(departments).where(eq(departments.id, id)).returning({ name: departments.name })),
  );
  yield* audit({ _tag: "RecordDeleted", record: "department", name: translate(name) });
});

export const cannedReplyList = Database.use(({ read }) =>
  read.query.cannedReplies.findMany({ orderBy: { name: "asc", id: "asc" } }),
);

const cannedReplySaved = (name: string) => audit({ _tag: "RecordSaved", record: "cannedReply", name });

export const addCannedReply = Effect.fn("Support.addCannedReply")(function* (input: CannedReplyInput) {
  const writer = yield* Writer;
  const { id } = yield* known(first(writer.insert(cannedReplies).values(input).returning({ id: cannedReplies.id })));
  yield* cannedReplySaved(input.name);
  return id;
});

export const editCannedReply = Effect.fn("Support.editCannedReply")(function* (
  id: CannedReplyId,
  input: CannedReplyInput,
) {
  const writer = yield* Writer;
  yield* asked(
    first(writer.update(cannedReplies).set(input).where(eq(cannedReplies.id, id)).returning({ id: cannedReplies.id })),
  );
  yield* cannedReplySaved(input.name);
});

export const removeCannedReply = Effect.fn("Support.removeCannedReply")(function* (id: CannedReplyId) {
  const writer = yield* Writer;
  const { name } = yield* asked(
    first(writer.delete(cannedReplies).where(eq(cannedReplies.id, id)).returning({ name: cannedReplies.name })),
  );
  yield* audit({ _tag: "RecordDeleted", record: "cannedReply", name });
});
