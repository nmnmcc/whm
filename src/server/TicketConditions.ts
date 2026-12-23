/** Turns what staff say of tickets into questions to the database. */
import { and, inArray, isNull, ne, or, type SQL, sql, type SQLWrapper } from "drizzle-orm";
import { alias, type AnyPgColumn } from "drizzle-orm/pg-core";
import { Array, DateTime, Duration, Effect, Option } from "effect";

import { TicketCondition, type TicketConditions } from "#domain/TicketConditions";
import { before } from "#domain/WorkTime";

import * as tables from "./database/schema/index.ts";
import { folded, matching } from "./database/Search.ts";
import { Office } from "./Operation.ts";
import * as ReplyTimes from "./ReplyTimes.ts";

const { customers, services, ticketReplies, tickets, ticketStatuses, ticketWatchers } = tables;

/** The tickets among which one is counted. */
const other = alias(tickets, "other");

/** The subject of a ticket, and all that the side that asked has written there. */
const saidIn = ({ id, subject }: Pick<typeof tickets, "id" | "subject">) =>
  folded(sql`concat_ws(' ', ${subject}, (select string_agg(${ticketReplies.message}, ' ') from ${ticketReplies}
    where ${ticketReplies.ticketId} = ${id} and ${ticketReplies.author} <> 'staff' and not ${ticketReplies.held}))`);

const isAnswered = ({ id }: Pick<typeof tickets, "id">) =>
  sql`exists (select from ${ticketReplies} where ${ticketReplies.ticketId} = ${id}
    and ${ticketReplies.author} = 'staff' and not ${ticketReplies.internal})`;

const means = (status: SQLWrapper, meaning: SQL | undefined) =>
  sql`${status} in (select ${ticketStatuses.id} from ${ticketStatuses} where ${meaning})`;

/** Whether a ticket is not done, which nobody has to say who means only those that are open. */
export const isPending = ({ status }: { readonly status: SQLWrapper }) =>
  means(status, ne(ticketStatuses.meaning, "done"));

const since = (column: AnyPgColumn, moment: Option.Option<DateTime.Utc>) =>
  Option.match(moment, { onNone: () => sql`false`, onSome: (at) => sql`${column} <= ${sql.param(at, column)}` });

/** Tickets, by the name that they have in a question. */
type Tickets = typeof tickets;

/** What each condition asks of a ticket at present. */
const asking = Effect.gen(function* () {
  const { now } = yield* Office;
  const time = yield* ReplyTimes.rules;
  /** The moment that is so long ago. Where nobody ever works, there is none. */
  const ago = ({ inWorkTime, minutes }: { readonly minutes: number; readonly inWorkTime: boolean }) => {
    const distance = Duration.minutes(minutes);
    return inWorkTime ? before(time, now, distance) : Option.some(DateTime.subtractDuration(now, distance));
  };
  return (condition: TicketCondition, ticket: Tickets): SQL =>
    TicketCondition.match(condition, {
      Department: ({ departments }) => inArray(ticket.departmentId, departments),
      Status: ({ ticketStatuses: statuses }) => inArray(ticket.status, statuses),
      Meaning: ({ meanings }) => means(ticket.status, inArray(ticketStatuses.meaning, meanings)),
      Priority: ({ priorities }) => inArray(ticket.priority, priorities),
      Unassigned: () => isNull(ticket.assigneeId),
      Assignee: ({ admins }) => inArray(ticket.assigneeId, admins),
      Watcher: ({ admins }) => sql`exists (select from ${ticketWatchers}
        where ${ticketWatchers.ticketId} = ${ticket.id} and ${inArray(ticketWatchers.adminId, admins)})`,
      Group: ({ groups }) => sql`exists (select from ${customers}
        where ${customers.id} = ${ticket.customerId} and ${inArray(customers.groupId, groups)})`,
      Product: ({ products }) => sql`exists (select from ${services}
        where ${services.id} = ${ticket.serviceId} and ${inArray(services.productId, products)})`,
      Tag: ({ tags }) => sql`${ticket.tags} ?| ${sql.param([...tags])}::text[]`,
      Language: ({ languages }) => inArray(ticket.language, languages),
      Source: ({ sources }) => inArray(ticket.source, sources),
      Words: ({ words }) => sql`exists (select from (select ${saidIn(ticket)} as words) as spoken
        where ${or(...Array.map(words, (each) => matching(each, sql`spoken.words`)))})`,
      Answered: () => isAnswered(ticket),
      Late: () => sql`${ReplyTimes.dueOf(ticket)} < ${sql.param(now, ticket.createdAt)}`,
      Open: ({ atLeast }) => sql`(select count(*) from ${tickets} as ${other} where ${isPending(other)} and case
        when ${ticket.customerId} is null then ${other.customerId} is null and ${other.guestEmail} = ${ticket.guestEmail}
        else ${other.customerId} = ${ticket.customerId} end) >= ${atLeast}`,
      Silence: (long) => since(ticket.lastReplyAt, ago(long)),
      Age: (long) => since(ticket.createdAt, ago(long)),
    });
});

/** Tells whether a ticket is one of those that are meant. Without any condition, all are. */
export const ofTickets = Effect.fnUntraced(function* ({ needs, of }: TicketConditions) {
  const ask = yield* asking;
  return (ticket: Tickets): SQL => {
    // What nobody knows of a ticket is not so.
    const asked = Array.map(of, (condition) =>
      condition.isNot ? sql`not coalesce(${ask(condition, ticket)}, false)` : ask(condition, ticket),
    );
    return (needs === "all" ? and(...asked) : or(...asked)) ?? sql`true`;
  };
});

/** The same for what is still to be done: tickets that are not done, unless something is said about their status. */
export const ofOpenTickets = Effect.fnUntraced(function* (conditions: TicketConditions) {
  const isMeant = yield* ofTickets(conditions);
  const isAskedFor = Array.some(conditions.of, ({ _tag }) => _tag === "Status" || _tag === "Meaning");
  return (ticket: Tickets): SQL => (isAskedFor ? isMeant(ticket) : sql`(${isPending(ticket)} and ${isMeant(ticket)})`);
});
