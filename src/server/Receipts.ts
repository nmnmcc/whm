/**
 * What becomes of a mail to many: whether it arrives, and what its reader does
 * then. Whoever answers it writes to a department, which makes a ticket, and
 * staff learn of that as far as they may see the ticket. Whoever has had enough
 * wants no more news.
 */
import { and, eq, exists, inArray, isNotNull, notInArray, sql, type SQLWrapper } from "drizzle-orm";
import { Array, type DateTime, Effect, Option, Struct } from "effect";

import type { MailState } from "#domain/Campaigns";
import type { CustomerId, MailId } from "#domain/Ids";
import { endsWithin, type TicketAnswer } from "#domain/Receipts";

import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { unread } from "./Incoming.ts";
import { ofName } from "./Reference.ts";
import * as Sight from "./Sight.ts";

const { activities, emailLogs, incomingMails, tickets } = tables;

/** What became of a mail that was ordered. One that did not get to everybody in the account has failed. */
export const outcomeOf = Effect.fnUntraced(function* (mailId: SQLWrapper) {
  const { read } = yield* Database;
  const having = (outcome: typeof emailLogs.error | typeof emailLogs.sentAt) =>
    exists(
      read
        .select({ one: sql`1` })
        .from(emailLogs)
        .where(and(eq(emailLogs.mailId, mailId), isNotNull(outcome))),
    );
  return sql<Exclude<MailState, "waiting">>`case when ${having(emailLogs.error)} then 'failed'
    when ${having(emailLogs.returned)} then 'returned' when ${having(emailLogs.sentAt)} then 'sent' else 'ordered' end`;
});

/** What the log says of some mails. Of one to several readers that counts which did not arrive. */
export const logsOf = Effect.fnUntraced(function* (mailIds: ReadonlyArray<MailId>) {
  const { read } = yield* Database;
  const found = yield* read.query.emailLogs.findMany({
    columns: { id: true, mailId: true, error: true, returned: true },
    where: { mailId: { in: [...mailIds] } },
    orderBy: { id: "asc" },
  });
  return (mailId: MailId) => {
    const own = Array.filter(found, (mail) => mail.mailId === mailId);
    const mail = Array.findFirst(own, ({ error }) => error !== null).pipe(
      Option.orElse(() => Array.findFirst(own, ({ returned }) => returned !== null)),
      Option.orElse(() => Array.head(own)),
    );
    return {
      error: Option.getOrNull(Option.map(mail, ({ error, returned }) => error ?? returned)),
      mailId: Option.getOrNull(Option.map(mail, Struct.get("id"))),
    };
  };
});

/** The names of some customers, each of whom is found once or not at all. */
export const namesOf = Effect.fnUntraced(function* (ids: ReadonlyArray<CustomerId>) {
  const { read } = yield* Database;
  const found = yield* read.query.customers.findMany({ ...ofName, where: { id: { in: [...ids] } } });
  return (id: CustomerId) => Array.filter(found, (customer) => customer.id === id);
});

/** The mails that got into a ticket which whoever looks may see. */
const isSeen = Effect.map(Sight.ofArrivals, (isTheirs) =>
  and(notInArray(incomingMails.outcome, [...unread]), isTheirs(incomingMails)),
);

/** Whether a mail was answered. */
export const isAnswered = Effect.gen(function* () {
  const { read } = yield* Database;
  const seen = yield* isSeen;
  return (mailId: SQLWrapper) =>
    exists(
      read
        .select({ one: sql`1` })
        .from(incomingMails)
        .where(and(eq(incomingMails.answers, mailId), seen)),
    );
});

/** The first answers to some mails. */
export const answersTo = Effect.fnUntraced(function* (mailIds: ReadonlyArray<MailId>) {
  const { read } = yield* Database;
  const found = yield* read
    .select({
      mailId: incomingMails.answers,
      id: tickets.id,
      number: tickets.number,
      at: incomingMails.createdAt,
    })
    .from(incomingMails)
    .innerJoin(tickets, eq(tickets.id, incomingMails.ticketId))
    .where(and(inArray(incomingMails.answers, [...mailIds]), yield* isSeen))
    .orderBy(incomingMails.id);
  return (mailId: MailId): TicketAnswer | null =>
    Option.getOrNull(
      Option.map(
        Array.findFirst(found, (answer) => answer.mailId === mailId),
        Struct.pick(["id", "number", "at"]),
      ),
    );
});

/** When a customer has ended the news soon after a moment, or nothing if they did not. */
export const endedNews = (customerId: SQLWrapper, since: SQLWrapper) =>
  sql<DateTime.Utc | null>`(select min(${activities.createdAt}) from ${activities}
    where ${activities.customerId} = ${customerId} and ${activities.activity} ->> '_tag' = 'ConsentWithdrawn'
      and ${activities.createdAt} between ${since} and ${since} + make_interval(days => ${endsWithin}))`.mapWith(
    activities.createdAt,
  );
