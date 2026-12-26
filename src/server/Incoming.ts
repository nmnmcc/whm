/** The log of the mails that came in, and what keeps those out that nobody wants. */
import { and, eq, getTableColumns, gt, inArray, sql } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, pipe, String, Struct } from "effect";

import {
  type DepartmentId,
  IncomingMailId,
  type MailAccountId,
  type MailFilterId,
  type MailId,
  type TicketId,
  type TicketReplyId,
} from "#domain/Ids";
import type { IncomingEntry } from "#domain/Incoming";
import type { TimelineFilter } from "#domain/Logs";
import type { LogFilter, RecordId } from "#domain/Matter";
import { pageOf, size } from "#domain/Page";
import type { MailFilterInput } from "#domain/Support";
import type { Email } from "#domain/Text";
import { normalized } from "#domain/Unicode";
import type { IgnoredMail, MailFilterKind, MailOutcome, RefusedMail } from "#domain/Vocabulary";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { given, searchable, since } from "./database/Search.ts";
import { inLog } from "./Logs.ts";
import { Occasion } from "./Occasion.ts";
import { asked, audit, first, known, Office } from "./Operation.ts";
import { ofName } from "./Reference.ts";
import * as Sight from "./Sight.ts";

const { incomingMails, mailFilters, tickets } = tables;

/** What a mail says of itself, for the log. */
export interface Arrival {
  readonly sender: Email | null;
  readonly senderName: string;
  readonly recipient: Email | null;
  /** The department that it was written to, if it was one. */
  readonly departmentId: DepartmentId | null;
  readonly subject: string;
  readonly message: string;
  /** The mail of wsctl that it answers, if it answers one. */
  readonly answers: MailId | null;
}

/** What became of it. */
export type Verdict =
  | {
      readonly outcome: "answered" | "held" | "opened";
      readonly ticketId: TicketId;
      readonly replyId: TicketReplyId;
    }
  | { readonly outcome: "ignored"; readonly reason: IgnoredMail; readonly filter: string | null }
  | { readonly outcome: "refused"; readonly reason: RefusedMail; readonly ticketId: TicketId | null };

/** Enters a mail in the log, with the mailbox that it was read from, if no program has brought it. */
export const record = Effect.fn("Incoming.record")(function* (
  arrival: Arrival,
  verdict: Verdict,
  accountId: MailAccountId | null,
) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  yield* writer
    .insert(incomingMails)
    .values({ ...arrival, ...verdict, accountId, createdAt: now, occasion: yield* Occasion });
});

/** How many mails of one sender are read, and in which time. Nobody writes more, but a program that answers itself does. */
const most = 10;
const within = Duration.minutes(15);

/** Whether someone has sent so much that no more of it is read for now. */
export const sendsMany = Effect.fnUntraced(function* (sender: Email) {
  const { read } = yield* Database;
  const { now } = yield* Office;
  const recent = yield* read.$count(
    incomingMails,
    and(
      eq(incomingMails.sender, sender),
      inArray(incomingMails.outcome, ["opened", "answered", "held"]),
      gt(incomingMails.createdAt, DateTime.subtractDuration(now, within)),
    ),
  );
  return recent >= most;
});

/** How many mails of a sender were refused within a day. */
export const refusedToday = Effect.fnUntraced(function* (sender: Email) {
  const { read } = yield* Database;
  const { now } = yield* Office;
  return yield* read.$count(
    incomingMails,
    and(
      eq(incomingMails.sender, sender),
      eq(incomingMails.outcome, "refused"),
      gt(incomingMails.createdAt, DateTime.subtractDuration(now, Duration.days(1))),
    ),
  );
});

/** The form in which words are compared. */
const plain = (text: string): string => pipe(text, normalized("NFKC"), String.toLowerCase);

type Examined = Pick<Arrival, "message" | "subject"> & { readonly sender: Email };

const isMeant: Readonly<Record<MailFilterKind, (mail: Examined, value: string) => boolean>> = {
  sender: ({ sender }, value) => (String.startsWith("@")(value) ? String.endsWith(value)(sender) : sender === value),
  subject_start: ({ subject }, value) => String.startsWith(value)(plain(subject)),
  subject: ({ subject }, value) => String.includes(value)(plain(subject)),
  text: ({ message }, value) => String.includes(value)(plain(message)),
};

/** The first filter that does not want a mail. */
export const filterFor = Effect.fnUntraced(function* (mail: Examined) {
  const { read } = yield* Database;
  const found = yield* read.query.mailFilters.findMany({ orderBy: { id: "asc" } });
  return Array.findFirst(found, ({ kind, value }) => isMeant[kind](mail, plain(value)));
});

const entry = {
  id: true,
  sender: true,
  senderName: true,
  recipient: true,
  subject: true,
  outcome: true,
  reason: true,
  createdAt: true,
} as const;
const ofTicket = { ticket: { columns: { id: true, number: true }, with: { customer: ofName } } } as const;

type Found = Omit<IncomingEntry, "customer" | "ticket"> & {
  readonly ticket: (NonNullable<IncomingEntry["ticket"]> & Pick<IncomingEntry, "customer">) | null;
};

const entryOf = <Mail extends Found>({ ticket, ...mail }: Mail) => ({
  ...mail,
  customer: ticket?.customer ?? null,
  ticket: ticket === null ? null : Struct.pick(ticket, ["id", "number"]),
});

/** What became of the mails that nobody gets to read. */
export const unread = ["ignored", "refused"] as const satisfies ReadonlyArray<MailOutcome>;

/** The mails that came in, the latest first. */
export const list = Effect.fn("Incoming.list")(function* (
  filter: LogFilter & Pick<TimelineFilter, "before" | "mailAccountId" | "only">,
) {
  const { read } = yield* Database;
  const { before, mailAccountId, only } = filter;
  const isAsked = yield* inLog(filter);
  const isTheirs = yield* Sight.ofArrivals;
  const found = yield* read.query.incomingMails.findMany({
    where: {
      id: since(IncomingMailId, before),
      accountId: given(mailAccountId),
      outcome: given(only === undefined ? undefined : { in: [...unread] }),
      RAW: (kept) =>
        given(
          and(
            isTheirs(kept),
            isAsked(
              {
                createdAt: kept.createdAt,
                occasion: kept.occasion,
                names: sql`jsonb_build_array(${kept.ticketId})`,
                customerId: sql`(select ${tickets.customerId} from ${tickets} where ${tickets.id} = ${kept.ticketId})`,
              },
              searchable.incoming(kept),
            ),
          ),
        ),
    },
    columns: entry,
    with: ofTicket,
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  return pageOf(Array.map(found, entryOf));
});

/** The accounts in which an address stands: that of the account, of its owner or of a contact. */
const accountsOf = Effect.fnUntraced(function* (email: Email) {
  const { read } = yield* Database;
  return yield* read.query.customers.findMany({
    ...ofName,
    where: { status: { ne: "closed" }, OR: [{ email }, { owner: { email } }, { contacts: { email } }] },
    orderBy: { id: "asc" },
    limit: 5,
  });
});

/** One of them with its whole text. */
export const view = Effect.fn("Incoming.view")(function* (id: RecordId) {
  const { read } = yield* Database;
  const isTheirs = yield* Sight.ofArrivals;
  const maySee = yield* Sight.ofMails;
  const { answers, occasion, ...found } = yield* asked(
    read.query.incomingMails.findFirst({
      where: { id: IncomingMailId.make(id), RAW: (kept) => given(isTheirs(kept)) },
      columns: { ...entry, answers: true, message: true, filter: true, occasion: true },
      with: ofTicket,
    }),
  );
  const answered =
    answers === null
      ? undefined
      : yield* read.query.emailLogs.findFirst({
          columns: { id: true, subject: true },
          where: { mailId: answers, RAW: (kept) => given(maySee(kept)) },
          orderBy: { id: "asc" },
        });
  const isUnread = Array.contains<MailOutcome>(unread, found.outcome);
  return {
    occasion,
    entry: {
      ...entryOf(found),
      answers: answered ?? null,
      accounts: isUnread && found.sender !== null ? yield* accountsOf(found.sender) : [],
    },
  };
});

/** A mail that nobody got to read, as it is taken up. Nobody else does so meanwhile. */
export const takeUp = Effect.fn("Incoming.takeUp")(function* (id: IncomingMailId) {
  const writer = yield* Writer;
  const isTheirs = yield* Sight.ofArrivals;
  return yield* asked(
    first(
      writer
        .select(Struct.pick(getTableColumns(incomingMails), ["message", "sender", "senderName", "subject"]))
        .from(incomingMails)
        .where(and(eq(incomingMails.id, id), inArray(incomingMails.outcome, [...unread]), isTheirs(incomingMails)))
        .for("update"),
    ),
  );
});

/** Says of such a mail that it has become a ticket after all. */
export const opened = Effect.fn("Incoming.opened")(function* (
  id: IncomingMailId,
  place: { readonly ticketId: TicketId; readonly replyId: TicketReplyId },
) {
  const writer = yield* Writer;
  yield* writer
    .update(incomingMails)
    .set({ ...place, outcome: "opened", reason: null, filter: null })
    .where(eq(incomingMails.id, id));
});

export const filters = Effect.gen(function* () {
  const { read } = yield* Database;
  return yield* read.query.mailFilters.findMany({ orderBy: { kind: "asc", value: "asc", id: "asc" } });
}).pipe(Effect.withSpan("Incoming.filters"));

/** Keeps such mails out from now on. */
export const addFilter = Effect.fn("Incoming.addFilter")(function* ({ kind, value }: MailFilterInput) {
  const writer = yield* Writer;
  const { id } = yield* known(
    first(
      writer
        .insert(mailFilters)
        .values({ kind, value: kind === "sender" ? String.toLowerCase(value) : value })
        .returning({ id: mailFilters.id }),
    ),
  );
  yield* audit({ _tag: "RecordSaved", record: "mailFilter", name: value });
  return id;
});

/** Ignores mail from an address from now on, unless that is so already. */
export const block = Effect.fn("Incoming.block")(function* (sender: Email) {
  const writer = yield* Writer;
  const added = yield* writer
    .insert(mailFilters)
    .values({ kind: "sender", value: String.toLowerCase(sender) })
    .onConflictDoNothing()
    .returning({ id: mailFilters.id });
  if (Array.isReadonlyArrayNonEmpty(added)) yield* audit({ _tag: "RecordSaved", record: "mailFilter", name: sender });
});

export const removeFilter = Effect.fn("Incoming.removeFilter")(function* (id: MailFilterId) {
  const writer = yield* Writer;
  const { value } = yield* asked(
    first(writer.delete(mailFilters).where(eq(mailFilters.id, id)).returning({ value: mailFilters.value })),
  );
  yield* audit({ _tag: "RecordDeleted", record: "mailFilter", name: value });
});
