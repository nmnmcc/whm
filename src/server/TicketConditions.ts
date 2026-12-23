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

const { customers, services, ticketReplies, tickets, ticketStatuses } = tables;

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

/** The moment that is so long ago. Where nobody ever works, there is none. */
export const longAgo = Effect.fnUntraced(function* ({
  inWorkTime,
  minutes,
}: {
  readonly minutes: number;
  readonly inWorkTime: boolean;
}) {
  const { now } = yield* Office;
  const distance = Duration.minutes(minutes);
  return inWorkTime
    ? before(yield* ReplyTimes.rules, now, distance)
    : Option.some(DateTime.subtractDuration(now, distance));
});

const known = (is: SQL | undefined) => Effect.succeed(is ?? sql`false`);

const since = (column: AnyPgColumn, moment: Option.Option<DateTime.Utc>) =>
  Option.match(moment, { onNone: () => sql`false`, onSome: (at) => sql`${column} <= ${sql.param(at, column)}` });

/** What one condition asks of a ticket. */
const asks = Effect.fnUntraced(function* (condition: TicketCondition, ticket: typeof tickets) {
  const { now } = yield* Office;
  return yield* TicketCondition.match(condition, {
    Department: ({ departments }) => known(inArray(ticket.departmentId, departments)),
    Status: ({ ticketStatuses: statuses }) => known(inArray(ticket.status, statuses)),
    Meaning: ({ meanings }) => known(means(ticket.status, inArray(ticketStatuses.meaning, meanings))),
    Priority: ({ priorities }) => known(inArray(ticket.priority, priorities)),
    Unassigned: () => known(isNull(ticket.assigneeId)),
    Assignee: ({ admins }) => known(inArray(ticket.assigneeId, admins)),
    Group: ({ groups }) =>
      known(sql`exists (select from ${customers}
        where ${customers.id} = ${ticket.customerId} and ${inArray(customers.groupId, groups)})`),
    Product: ({ products }) =>
      known(sql`exists (select from ${services}
        where ${services.id} = ${ticket.serviceId} and ${inArray(services.productId, products)})`),
    Tag: ({ tags }) => known(sql`${ticket.tags} ?| ${sql.param([...tags])}::text[]`),
    Language: ({ languages }) => known(inArray(ticket.language, languages)),
    Source: ({ sources }) => known(inArray(ticket.source, sources)),
    Words: ({ words }) =>
      known(sql`exists (select from (select ${saidIn(ticket)} as words) as spoken
        where ${or(...Array.map(words, (each) => matching(each, sql`spoken.words`)))})`),
    Answered: () => known(isAnswered(ticket)),
    Late: () => known(sql`${ReplyTimes.dueOf(ticket)} < ${sql.param(now, ticket.createdAt)}`),
    Open: ({ atLeast }) =>
      known(sql`(select count(*) from ${tickets} as ${other} where ${isPending(other)} and case
        when ${ticket.customerId} is null then ${other.customerId} is null and ${other.guestEmail} = ${ticket.guestEmail}
        else ${other.customerId} = ${ticket.customerId} end) >= ${atLeast}`),
    Silence: (time) => Effect.map(longAgo(time), (moment) => since(ticket.lastReplyAt, moment)),
    Age: (time) => Effect.map(longAgo(time), (moment) => since(ticket.createdAt, moment)),
  });
});

/** Whether a ticket is one of those that are meant. Without any condition, all are. */
export const ofTickets = Effect.fnUntraced(function* ({ needs, of }: TicketConditions, ticket: typeof tickets) {
  const asked = yield* Effect.forEach(of, (condition) =>
    // What nobody knows of a ticket is not so.
    Effect.map(asks(condition, ticket), (is) => (condition.isNot ? sql`not coalesce(${is}, false)` : is)),
  );
  if (!Array.isReadonlyArrayNonEmpty(asked)) return sql`true`;
  return (needs === "all" ? and(...asked) : or(...asked)) ?? sql`true`;
});

/** The same for what is still to be done: tickets that are not done, unless something is said about their status. */
export const ofOpenTickets = Effect.fnUntraced(function* (conditions: TicketConditions, ticket: typeof tickets) {
  const isMeant = yield* ofTickets(conditions, ticket);
  const isAskedFor = Array.some(conditions.of, ({ _tag }) => _tag === "Status" || _tag === "Meaning");
  return isAskedFor ? isMeant : and(isPending(ticket), isMeant);
});
