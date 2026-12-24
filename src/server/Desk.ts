/** What is on the desks of those who answer tickets. */
import { and, asc, count, eq, isNull, min, sql } from "drizzle-orm";
import { Array, DateTime, Effect, Number, Option, Struct } from "effect";

import type { AdminId } from "#domain/Ids";
import type { DeskOfColleague, TicketDesk, TicketTakers } from "#domain/TicketDesk";

import * as Colleagues from "./Colleagues.ts";
import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { first, known, Office } from "./Operation.ts";
import * as ReplyTimes from "./ReplyTimes.ts";
import { colleague, colleagueList, isSeen } from "./Support.ts";
import { isPending } from "./TicketConditions.ts";

const { admins, ticketReplies, tickets, ticketStatuses } = tables;

const isWaiting = eq(ticketStatuses.meaning, "waiting");

/** The tickets that wait for staff, among those that the one who asks sees. */
export const own = Effect.gen(function* () {
  const { read } = yield* Database;
  const { now } = yield* Office;
  const { adminId } = yield* colleague;
  const desk: TicketDesk = yield* known(
    first(
      read
        .select({
          waiting: count(),
          longest: min(tickets.queuedAt),
          own: sql`count(*) filter (where ${tickets.assigneeId} = ${adminId})`.mapWith(globalThis.Number),
          unassigned: sql`count(*) filter (where ${isNull(tickets.assigneeId)})`.mapWith(globalThis.Number),
          late: sql`count(*) filter (where ${ReplyTimes.dueOf(tickets)} < ${sql.param(now, tickets.createdAt)})`.mapWith(
            globalThis.Number,
          ),
        })
        .from(tickets)
        .innerJoin(ticketStatuses, eq(ticketStatuses.id, tickets.status))
        .where(and(isWaiting, yield* isSeen)),
    ),
  );
  return desk;
}).pipe(Effect.withSpan("Desk.own"));

/** The desks of all who take care of a ticket or have answered in one lately. */
export const ofColleagues = Effect.gen(function* () {
  const { read } = yield* Database;
  const { now, settings, today } = yield* Office;
  const isTheirs = yield* isSeen;
  const work = read
    .select({
      adminId: tickets.assigneeId,
      open: count().as("open"),
      waiting: sql<number>`count(*) filter (where ${isWaiting})`.as("waiting"),
    })
    .from(tickets)
    .innerJoin(ticketStatuses, eq(ticketStatuses.id, tickets.status))
    .where(and(isPending(tickets), isTheirs))
    .groupBy(tickets.assigneeId)
    .as("work");
  const given = read
    .select({
      adminId: ticketReplies.adminId,
      today:
        sql<number>`count(*) filter (where (${ticketReplies.createdAt} at time zone ${DateTime.zoneToString(settings.timeZone)})::date = ${today})`.as(
          "today",
        ),
      minutes: sql<number | null>`percentile_cont(0.5) within group (order by extract(epoch from
        ${ticketReplies.createdAt} - ${tickets.createdAt}) / 60) filter (where not exists (select from
        ${ticketReplies} as earlier where earlier.ticket_id = ${tickets.id} and earlier.author = 'staff'
        and not earlier.internal and earlier.id < ${ticketReplies.id}))`.as("minutes"),
    })
    .from(ticketReplies)
    .innerJoin(tickets, eq(tickets.id, ticketReplies.ticketId))
    .where(
      and(
        eq(ticketReplies.author, "staff"),
        eq(ticketReplies.internal, false),
        sql`${ticketReplies.createdAt} > ${sql.param(now, ticketReplies.createdAt)} - interval '7 days'`,
        isTheirs,
      ),
    )
    .groupBy(ticketReplies.adminId)
    .as("given");
  const found = yield* read
    .select({
      id: admins.id,
      name: admins.name,
      open: work.open,
      waiting: work.waiting,
      answersToday: given.today,
      firstAnswerMinutes: given.minutes,
    })
    .from(admins)
    .leftJoin(work, eq(work.adminId, admins.id))
    .leftJoin(given, eq(given.adminId, admins.id))
    .where(sql`${work.adminId} is not null or ${given.adminId} is not null`)
    .orderBy(asc(admins.name), asc(admins.id));
  return Array.map(found, ({ id, name, ...each }): DeskOfColleague => ({
    id,
    name,
    open: globalThis.Number(each.open ?? 0),
    waiting: globalThis.Number(each.waiting ?? 0),
    answersToday: globalThis.Number(each.answersToday ?? 0),
    firstAnswerMinutes: each.firstAnswerMinutes === null ? null : Number.round(each.firstAnswerMinutes, 0),
  }));
}).pipe(Effect.withSpan("Desk.ofColleagues"));

/** Those to whom a ticket can be given, and what they have to do already. */
export const takers = Effect.gen(function* () {
  const { read } = yield* Database;
  const loads = yield* read
    .select({ adminId: tickets.assigneeId, open: count() })
    .from(tickets)
    .innerJoin(ticketStatuses, eq(ticketStatuses.id, tickets.status))
    .where(and(isPending(tickets), yield* isSeen))
    .groupBy(tickets.assigneeId);
  const openOf = (id: AdminId | null) =>
    Option.match(
      Array.findFirst(loads, ({ adminId }) => adminId === id),
      { onNone: () => 0, onSome: Struct.get("open") },
    );
  const here = Array.map(yield* Colleagues.present, Struct.get("id"));
  const readers = yield* read.query.admins.findMany({ columns: { id: true, notices: true } });
  return {
    colleagues: Array.map(yield* colleagueList, (one) => ({
      ...one,
      open: openOf(one.id),
      isPresent: Array.contains(here, one.id),
      isTold: Array.some(readers, ({ id, notices }) => id === one.id && Array.contains(notices, "tickets")),
    })),
    unassigned: openOf(null),
  } satisfies TicketTakers;
}).pipe(Effect.withSpan("Desk.takers"));
