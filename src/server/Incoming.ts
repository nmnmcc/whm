/** The log of the mails that came in, and what keeps those out that nobody wants. */
import { and, type AnyColumn, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Option, pipe, String } from "effect";

import type { IncomingMailId, MailFilterId, TicketId, TicketReplyId } from "#domain/Ids";
import type { IncomingFilter } from "#domain/Incoming";
import { pageOf, size } from "#domain/Page";
import type { MailFilterInput } from "#domain/Support";
import type { Email } from "#domain/Text";
import { normalized } from "#domain/Unicode";
import type { IgnoredMail, MailFilterKind, RefusedMail } from "#domain/Vocabulary";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after, containing, given } from "./database/Search.ts";
import { asked, audit, first, known, Office } from "./Operation.ts";
import * as Sight from "./Sight.ts";

const { incomingMails, mailFilters } = tables;

/** What a mail says of itself, for the log. */
export interface Arrival {
  readonly sender: Email | null;
  readonly senderName: string;
  readonly recipient: Email | null;
  readonly subject: string;
  readonly message: string;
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

/** Enters a mail in the log. */
export const record = Effect.fn("Incoming.record")(function* (arrival: Arrival, verdict: Verdict) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  yield* writer.insert(incomingMails).values({ ...arrival, ...verdict, createdAt: now });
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
const ofTicket = { ticket: { columns: { id: true, number: true } } } as const;

/**
 * Whether whoever reads the log may read a mail of it. Those that are in no ticket are for everybody who may look at
 * tickets.
 */
const isReadable = Effect.map(
  Sight.ofTickets,
  (some) => (ticketId: AnyColumn) =>
    Option.match(some, { onNone: () => sql`false`, onSome: (isSeen) => or(isNull(ticketId), isSeen(ticketId)) }),
);

/** The mails that came in, the latest first. */
export const list = Effect.fn("Incoming.list")(function* ({ before, outcome, search }: IncomingFilter) {
  const { read } = yield* Database;
  const like = { ilike: containing(search ?? "") };
  const isTheirs = yield* isReadable;
  const found = yield* read.query.incomingMails.findMany({
    where: {
      id: after(before),
      outcome: given(outcome),
      RAW: ({ ticketId }) => given(isTheirs(ticketId)),
      ...(search === undefined || search === ""
        ? {}
        : { OR: [{ subject: like }, { sender: like }, { senderName: like }, { recipient: like }] }),
    },
    columns: entry,
    with: ofTicket,
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  return pageOf(found);
});

/** One of them with its whole text. */
export const view = Effect.fn("Incoming.view")(function* (id: IncomingMailId) {
  const { read } = yield* Database;
  const isTheirs = yield* isReadable;
  return yield* asked(
    read.query.incomingMails.findFirst({
      where: { id, RAW: ({ ticketId }) => given(isTheirs(ticketId)) },
      columns: { ...entry, message: true, filter: true },
      with: ofTicket,
    }),
  );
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
