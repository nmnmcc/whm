/** Conversations with customers and guests, and the departments that hold them. */
import { Array, Option, pipe, Schema, String } from "effect";

import {
  AdminId,
  AttachmentId,
  CannedReplyId,
  ContactId,
  CustomerId,
  DepartmentId,
  IncomingMailId,
  MailFilterId,
  ServiceId,
  TicketId,
  TicketReplyId,
} from "./Ids.ts";
import { Language } from "./Language.ts";
import { expects, fitting } from "./Problem.ts";
import { GroupName, ServiceName } from "./Reference.ts";
import { Body, Email, Line, OptionalLine } from "./Text.ts";
import { TranslatedLine, TranslatedNotes } from "./Translated.ts";
import { MailFilterKind, Priority, ReplyAuthor, TicketStatus } from "./Vocabulary.ts";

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
  /** The language they read wsctl in. */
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

/** What staff write. */
export const StaffReplyInput = Schema.Struct({
  ...ReplyInput.fields,
  /** A note that only staff see. */
  internal: Schema.optionalKey(Schema.Boolean),
  /** What becomes of the ticket. Left out, an answer makes it answered and a note changes nothing. */
  status: Schema.optionalKey(TicketStatus),
});
export type StaffReplyInput = typeof StaffReplyInput.Type;

/** How many people can get copies of a ticket. */
export const maxCopies = 20;

/** How staff file a ticket. */
export const TicketEdit = Schema.Struct({
  departmentId: DepartmentId,
  status: TicketStatus,
  priority: Priority,
  assigneeId: Schema.NullOr(AdminId),
  flagged: Schema.Boolean,
  /** Who gets a copy of each answer and may answer by mail. */
  copies: Schema.Array(Email).check(
    Schema.isMaxLength(maxCopies),
    Schema.makeFilter((copies) => new Set(copies).size === copies.length, expects("unique")),
  ),
});
export type TicketEdit = typeof TicketEdit.Type;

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
  rating: Schema.NullOr(Schema.Int),
  createdAt: Schema.DateTimeUtc,
  attachments: Schema.Array(AttachmentView),
});
export type ReplyView = typeof ReplyView.Type;

/** A ticket with its messages, for whoever opened it. */
export const TicketView = Schema.Struct({
  ...TicketEntry.fields,
  service: Schema.NullOr(ServiceName),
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

const Colleague = Schema.Struct({ id: AdminId, name: Schema.String });

/** A line in the list of tickets that staff work on. */
export const StaffTicketEntry = Schema.Struct({
  ...TicketEntry.fields,
  requester: Requester,
  assignee: Schema.NullOr(Colleague),
  flagged: Schema.Boolean,
});
export type StaffTicketEntry = typeof StaffTicketEntry.Type;

export const StaffReplyView = Schema.Struct({
  ...ReplyView.fields,
  internal: Schema.Boolean,
  /** It came by mail from someone who has no part in the ticket, and only staff see it until they let it in. */
  held: Schema.Boolean,
  /** The address of its sender, if they are not the one who asked. */
  sender: Schema.NullOr(Email),
  /** The whole mail, if it came as one. */
  mail: Schema.NullOr(IncomingMailId),
});
export type StaffReplyView = typeof StaffReplyView.Type;

export const StaffTicketView = Schema.Struct({
  ...StaffTicketEntry.fields,
  departmentId: DepartmentId,
  copies: Schema.Array(Email),
  /** The language to answer in. */
  language: Language,
  createdAt: Schema.DateTimeUtc,
  service: Schema.NullOr(ServiceName),
  replies: Schema.Array(StaffReplyView),
});
export type StaffTicketView = typeof StaffTicketView.Type;

export const TicketFilter = Schema.Struct({
  /** Part of a subject, a name or an address, or a number. */
  search: Schema.optionalKey(OptionalLine),
  /** `pending` stands for every ticket that is not closed, `waiting` for those where the next word is with the staff. */
  status: Schema.optionalKey(Schema.Literals([...TicketStatus.literals, "pending", "waiting"])),
  departmentId: Schema.optionalKey(DepartmentId),
  customerId: Schema.optionalKey(CustomerId),
  assigneeId: Schema.optionalKey(AdminId),
  before: Schema.optionalKey(TicketId),
});
export type TicketFilter = typeof TicketFilter.Type;

/** How many tickets have a status. */
export const TicketCount = Schema.Struct({ status: TicketStatus, count: Schema.Int });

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

/** What becomes of a mail that waits in a ticket. */
export const Admission = Schema.Struct({
  /** Its sender gets copies from now on, and has a part in the ticket. */
  copies: Schema.Boolean,
});
export type Admission = typeof Admission.Type;

const asSender = Schema.is(Schema.Union([Email, Schema.String.check(Schema.isPattern(/^@[^\s@.]+(\.[^\s@.]+)+$/))]));

/** Mails that nobody wants: those of an address or, if it begins with `@`, of everyone there, and those with some words. */
export const MailFilterInput = Schema.Struct({ kind: MailFilterKind, value: Line }).check(
  fitting<{ readonly kind: MailFilterKind; readonly value: string }>(
    "value",
    "email",
    ({ kind, value }) => kind !== "sender" || asSender(value),
  ),
);
export type MailFilterInput = typeof MailFilterInput.Type;

export const MailFilterView = Schema.Struct({ ...MailFilterInput.fields, id: MailFilterId });
export type MailFilterView = typeof MailFilterView.Type;

/** An answer that staff can insert. */
export const CannedReplyInput = Schema.Struct({ name: Line, message: Body });
export type CannedReplyInput = typeof CannedReplyInput.Type;

export const CannedReplyView = Schema.Struct({ ...CannedReplyInput.fields, id: CannedReplyId });
