/** Conversations with customers and guests, and the departments that hold them. */
import { Array, Option, pipe, Schema, String } from "effect";

import { Activity } from "./Activity.ts";
import { TicketPlanView } from "./Automation.ts";
import {
  ActivityId,
  AdminId,
  AttachmentId,
  CannedReplyId,
  ContactId,
  CustomerId,
  DepartmentId,
  ServiceId,
  TicketId,
  TicketReplyId,
} from "./Ids.ts";
import { Language } from "./Language.ts";
import { expects } from "./Problem.ts";
import { GroupName, ServiceName } from "./Reference.ts";
import { Body, Email, Line, OptionalLine, Tag } from "./Text.ts";
import { TicketStatus, TicketStatusId } from "./TicketStatus.ts";
import { TranslatedLine, TranslatedNotes } from "./Translated.ts";
import { ActorKind, Notation, Priority, ReplyAuthor, TicketMeaning } from "./Vocabulary.ts";

/** Characters that nobody takes for one another. */
export const numberAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const numberLength = 8;

/** Begins the subject of each mail about a ticket, so that an answer to it finds the ticket again. */
export const ticketTag = (number: string): string => `[#${number}]`;

const number = `[${numberAlphabet}]{${numberLength}}`;
const tag = `\\[#(${number})\\]`;

/** By what people name a ticket, in mails and in links. */
export const TicketNumber = Schema.String.check(Schema.isPattern(new RegExp(`^${number}$`))).pipe(
  Schema.brand("TicketNumber"),
);
export type TicketNumber = typeof TicketNumber.Type;

/** The number of the ticket that a mail with this subject answers. */
export const taggedNumber = (subject: string): Option.Option<TicketNumber> =>
  Option.flatMap(String.match(new RegExp(tag))(subject), ([, found]) =>
    Schema.decodeUnknownOption(TicketNumber)(found),
  );

/** A subject without the numbers of tickets, such as those of somebody else. */
export const withoutTags = (subject: string): string =>
  String.trim(String.replaceAll(new RegExp(`${tag}\\s*`, "g"), "")(subject));

/** How many files a message can have. */
export const maxAttachments = 10;

/** Which files the operator accepts. */
export const AttachmentLimits = Schema.Struct({
  /** What their names may end in, such as `.pdf`. */
  types: Schema.Array(Schema.String),
  /** How large each can be. */
  megabytes: Schema.Int,
});
export type AttachmentLimits = typeof AttachmentLimits.Type;

/** Whether a file is of a type that is accepted, as far as its name shows it. */
export const isAcceptedType = (name: string, types: AttachmentLimits["types"]): boolean =>
  pipe(
    String.toLowerCase(name),
    String.match(/\.[^.]+$/u),
    Option.exists(([extension]) => Array.contains(types, extension)),
  );

const subject = { departmentId: DepartmentId, subject: Line, message: Body, priority: Priority };

/** A question of a customer, or one that staff ask a customer. */
export const TicketInput = Schema.Struct({
  ...subject,
  /** The service it is about. */
  serviceId: Schema.NullOr(ServiceId),
});
export type TicketInput = typeof TicketInput.Type;

/** A question of someone without an account, or one that staff ask them. */
export const GuestTicketInput = Schema.Struct({
  ...subject,
  name: Line,
  email: Email,
  /** The language they read whm in. */
  language: Language,
});
export type GuestTicketInput = typeof GuestTicketInput.Type;

/** Where a new ticket is found. A guest needs its key as well. */
export const OpenedTicket = Schema.Struct({
  id: TicketId,
  number: TicketNumber,
  key: Schema.NullOr(Schema.Redacted(Schema.String)),
});
export type OpenedTicket = typeof OpenedTicket.Type;

export const ReplyInput = Schema.Struct({ message: Body });
export type ReplyInput = typeof ReplyInput.Type;

/**
 * The last thing that had happened to the ticket when someone began to write.
 * If it is told, and somebody else has done something since, nothing happens
 * but a refusal.
 */
const seen = Schema.optionalKey(Schema.NullOr(ActivityId));

/** What staff write. */
export const StaffReplyInput = Schema.Struct({
  ...ReplyInput.fields,
  seen,
  /** A note that only staff see. */
  internal: Schema.optionalKey(Schema.Boolean),
  /** What becomes of the ticket. Left out, an answer makes it answered and a note changes nothing. */
  status: Schema.optionalKey(TicketStatusId),
});
export type StaffReplyInput = typeof StaffReplyInput.Type;

/** How staff file a ticket. */
export const TicketEdit = Schema.Struct({
  subject: Line,
  /** The service of the customer that it is about. */
  serviceId: Schema.NullOr(ServiceId),
  departmentId: DepartmentId,
  status: TicketStatusId,
  priority: Priority,
  assigneeId: Schema.NullOr(AdminId),
  /** Whether it stands at the top of the list. */
  pinned: Schema.Boolean,
  /** Words by which staff find it again. */
  tags: Schema.Array(Tag).check(Schema.isMaxLength(20), Schema.isUnique()),
  /** Who gets a copy of each answer and may answer by mail. */
  copies: Schema.Array(Email).check(
    Schema.isMaxLength(20),
    Schema.makeFilter((copies) => new Set(copies).size === copies.length, expects("unique")),
  ),
});
export type TicketEdit = typeof TicketEdit.Type;

export const TicketEditInput = Schema.Struct({ ...TicketEdit.fields, seen });
export type TicketEditInput = typeof TicketEditInput.Type;

/** The customer to whom a ticket is given, and the contact who asks for them. */
export const TicketOwner = Schema.Struct({ customerId: CustomerId, contactId: Schema.NullOr(ContactId) });
export type TicketOwner = typeof TicketOwner.Type;

/** Some tickets. As many are on a page of the list. */
const some = Schema.Array(TicketId).check(Schema.isMaxLength(50), Schema.isUnique());

/** Tickets that are about the same. The oldest takes in the others. */
export const TicketMerger = Schema.Struct({
  tickets: some.check(Schema.isMinLength(2)),
});
export type TicketMerger = typeof TicketMerger.Type;

export const SomeTickets = Schema.Struct({ tickets: some });
export type SomeTickets = typeof SomeTickets.Type;

/** What is done with some tickets at once. To merge fewer than two does nothing. */
export const TicketsHandling = Schema.Struct({
  ...SomeTickets.fields,
  does: Schema.Literals(["close", "pin", "unpin", "merge"]),
});
export type TicketsHandling = typeof TicketsHandling.Type;

/** Messages of a ticket that are about something else, and the ticket that they become. */
export const TicketSplit = Schema.Struct({
  replies: Schema.Array(TicketReplyId).check(Schema.isMinLength(1)),
  departmentId: DepartmentId,
  subject: Line,
  priority: Priority,
  /** Whether a mail with the new number goes to the side that asked. */
  tells: Schema.Boolean,
});
export type TicketSplit = typeof TicketSplit.Type;

/** How good an answer was, from one to five stars. */
export const Rating = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 5 }));

/** A line in the list of a customer's tickets. */
export const TicketEntry = Schema.Struct({
  id: TicketId,
  number: TicketNumber,
  subject: Schema.String,
  department: TranslatedLine,
  status: TicketStatus,
  priority: Priority,
  lastReplyAt: Schema.DateTimeUtc,
});
export type TicketEntry = typeof TicketEntry.Type;

export const AttachmentView = Schema.Struct({ id: AttachmentId, name: Schema.String, size: Schema.Int });

/** A message as the other side sees it. Of staff it tells the name and nothing else. */
export const ReplyView = Schema.Struct({
  id: TicketReplyId,
  author: ReplyAuthor,
  /** Is not known if the account of the author does not exist any more. */
  name: Schema.NullOr(Schema.String),
  message: Schema.String,
  notation: Notation,
  rating: Schema.NullOr(Schema.Int),
  createdAt: Schema.DateTimeUtc,
  /** When staff changed what it says. */
  editedAt: Schema.NullOr(Schema.DateTimeUtc),
  attachments: Schema.Array(AttachmentView),
});
export type ReplyView = typeof ReplyView.Type;

/** Whether messages stand with the latest one first, as an operator can have it. */
export const isLatestFirst = (replies: ReadonlyArray<Pick<ReplyView, "id">>): boolean =>
  Option.exists(Option.all([Array.head(replies), Array.last(replies)]), ([first, last]) => first.id > last.id);

/** A ticket with its messages, for whoever opened it. */
export const TicketView = Schema.Struct({
  ...TicketEntry.fields,
  service: Schema.NullOr(ServiceName),
  /** The numbers of the tickets that have become a part of this one. They lead to it. */
  formerNumbers: Schema.Array(TicketNumber),
  replies: Schema.Array(ReplyView),
});
export type TicketView = typeof TicketView.Type;

/** Who asks. */
export const Requester = Schema.TaggedUnion({
  Customer: {
    id: CustomerId,
    name: Schema.String,
    email: Email,
    group: Schema.NullOr(GroupName),
    /** The contact who opened the ticket for the customer. */
    contact: Schema.NullOr(Schema.Struct({ id: ContactId, name: Schema.String, email: Email })),
  },
  Guest: { name: Schema.String, email: Email },
});
export type Requester = typeof Requester.Type;

/** Someone who works on tickets. */
export const Colleague = Schema.Struct({ id: AdminId, name: Schema.String });
export type Colleague = typeof Colleague.Type;

/** The same with the departments whose tickets they see. Without any, they see all. */
export const ColleagueView = Schema.Struct({ ...Colleague.fields, departmentIds: Schema.Array(DepartmentId) });
export type ColleagueView = typeof ColleagueView.Type;

/** A line in the list of tickets that staff work on. */
export const StaffTicketEntry = Schema.Struct({
  ...TicketEntry.fields,
  requester: Requester,
  assignee: Schema.NullOr(Colleague),
  pinned: Schema.Boolean,
  tags: Schema.Array(Tag),
});
export type StaffTicketEntry = typeof StaffTicketEntry.Type;

export const StaffReplyView = Schema.Struct({ ...ReplyView.fields, internal: Schema.Boolean });
export type StaffReplyView = typeof StaffReplyView.Type;

/** Something that happened to a ticket. */
export const TicketEvent = Schema.Struct({
  id: ActivityId,
  actor: ActorKind,
  /** The administrator, the customer or the contact who acted. */
  name: Schema.NullOr(Schema.String),
  activity: Activity,
  createdAt: Schema.DateTimeUtc,
});
export type TicketEvent = typeof TicketEvent.Type;

/** How many of the last events a ticket is shown with. */
export const mostEvents = 50;

export const StaffTicketView = Schema.Struct({
  ...StaffTicketEntry.fields,
  departmentId: DepartmentId,
  copies: Schema.Array(Email),
  /** The language to answer in. */
  language: Language,
  createdAt: Schema.DateTimeUtc,
  service: Schema.NullOr(ServiceName),
  formerNumbers: Schema.Array(TicketNumber),
  replies: Schema.Array(StaffReplyView),
  /** Who gets a mail about everything that happens to it. */
  watchers: Schema.Array(Colleague),
  /** What happened to it, the latest first. */
  events: Schema.Array(TicketEvent),
  /** What is to happen to it later, or was. */
  plans: Schema.Array(TicketPlanView),
});
export type StaffTicketView = typeof StaffTicketView.Type;

export const TicketFilter = Schema.Struct({
  /** Part of a subject, a name or an address, or a number. */
  search: Schema.optionalKey(OptionalLine),
  /** `pending` stands for every ticket that is not done, `waiting` for those where the next word is with the staff. */
  status: Schema.optionalKey(Schema.Union([Schema.Literals(["pending", "waiting"]), TicketStatusId])),
  departmentId: Schema.optionalKey(DepartmentId),
  customerId: Schema.optionalKey(CustomerId),
  assigneeId: Schema.optionalKey(AdminId),
  tag: Schema.optionalKey(Tag),
  before: Schema.optionalKey(TicketId),
});
export type TicketFilter = typeof TicketFilter.Type;

/** How many tickets have a status. */
export const TicketCount = Schema.Struct({ status: TicketStatusId, meaning: TicketMeaning, count: Schema.Int });

/** How many words the list of tickets offers to choose by. */
export const mostTags = 200;

/** A department that someone can write to. */
export const DepartmentChoice = Schema.Struct({
  id: DepartmentId,
  name: TranslatedLine,
  description: TranslatedNotes,
});

export const DepartmentInput = Schema.Struct({
  name: TranslatedLine,
  /** Mail to this address becomes a ticket, and news of tickets go there. */
  email: Schema.NullOr(Email),
  description: TranslatedNotes,
  /** Takes no tickets of guests. */
  customersOnly: Schema.Boolean,
  /** Is not offered to anyone, but takes mail. */
  hidden: Schema.Boolean,
  position: Schema.Int,
});
export type DepartmentInput = typeof DepartmentInput.Type;

export const DepartmentView = Schema.Struct({
  ...DepartmentInput.fields,
  id: DepartmentId,
  staff: Schema.Array(Colleague),
});

/** An answer that staff can insert. */
export const CannedReplyInput = Schema.Struct({ name: Line, message: Body });
export type CannedReplyInput = typeof CannedReplyInput.Type;

export const CannedReplyView = Schema.Struct({ ...CannedReplyInput.fields, id: CannedReplyId });
