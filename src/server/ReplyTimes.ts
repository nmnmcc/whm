/**
 * Until when tickets are to be answered. Somebody waits from the first message that staff have not answered until they
 * do. When an answer is due is settled as the wait begins, so that other hours and other targets are for those who
 * write from then on.
 */
import { and, count, eq, gte, inArray, isNotNull, isNull, lte, notInArray, or, type SQL, sql } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Equal, Number, Option, pipe, Struct } from "effect";

import { addDays } from "#domain/CalendarDate";
import type { DepartmentId, TicketId, TicketReplyId } from "#domain/Ids";
import {
  countedDays,
  daysAhead,
  type Kept,
  type ReminderReader,
  noTargets,
  type ReplyReminder,
  type ReplyTimesInput,
  type ReplyTimesView,
  type SupportHours,
  targetOf,
} from "#domain/ReplyTimes";
import { after, always, before } from "#domain/WorkTime";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { asked, audit, first, known, Office, officeWording } from "./Operation.ts";

const {
  departments,
  replyReminders,
  replyTimes,
  ticketReminders,
  ticketReplies,
  tickets,
  ticketStatuses,
  ticketWaits,
} = tables;

/** Until somebody has said something else, somebody is always there, and nothing is ever due. */
const unsaid = { week: always, restDays: [], targets: noTargets, showsTargets: false, showsHours: false } as const;

/** What the operator has said for all departments, with the clocks that the hours are on. */
export const rules = Effect.gen(function* () {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const said = yield* read.query.replyTimes.findFirst({ columns: { id: false } });
  return { ...(said ?? unsaid), timeZone: settings.timeZone };
});

type Reply = typeof ticketReplies.$inferSelect;

/** A message of a ticket, be it seen by both sides or a note. */
export type Said = Pick<Reply, "author" | "createdAt" | "id" | "internal">;

/** What staff note as they open a ticket for somebody is what that one has asked. */
const isAsked = ({ author, internal }: Said) => author !== "staff" || internal;

/** Each time that somebody waited, from the first message that nobody had answered. */
const waitsIn = (said: ReadonlyArray<Said>) => {
  const turns = pipe(
    said,
    Array.filter(({ internal }, index) => !internal || index === 0),
    (talk) =>
      Array.isReadonlyArrayNonEmpty(talk) ? Array.groupWith(talk, (one, other) => isAsked(one) === isAsked(other)) : [],
  );
  return Array.flatMap(turns, ([begin], index) =>
    isAsked(begin)
      ? [
          {
            replyId: begin.id,
            begunAt: begin.createdAt,
            isFirst: index === 0,
            answeredAt: pipe(
              Array.get(turns, index + 1),
              Option.map(([answer]) => answer.createdAt),
              Option.getOrNull,
            ),
          },
        ]
      : [],
  );
};

const isIn = (ticketId: TicketId) =>
  sql`${ticketWaits.replyId} in (select ${ticketReplies.id} from ${ticketReplies} where ${eq(ticketReplies.ticketId, ticketId)})`;

/**
 * Takes from the messages of a ticket who waits there or has waited. An answer that is due stays so, whichever
 * department takes the ticket over, unless it is more or less urgent now.
 */
export const observe = Effect.fn("ReplyTimes.observe")(function* (ticketId: TicketId, said: ReadonlyArray<Said>) {
  const { read } = yield* Database;
  const writer = yield* Writer;
  const { department, priority } = yield* known(
    read.query.tickets.findFirst({
      where: { id: ticketId },
      columns: { priority: true },
      with: { department: { columns: { targets: true } } },
    }),
  );
  const usual = yield* rules;
  const waits = waitsIn(said);
  yield* writer
    .delete(ticketWaits)
    .where(and(isIn(ticketId), notInArray(ticketWaits.replyId, Array.map(waits, Struct.get("replyId")))));
  const former = yield* writer.select().from(ticketWaits).where(isIn(ticketId));
  yield* Effect.forEach(
    waits,
    Effect.fnUntraced(function* ({ answeredAt, begunAt, isFirst, replyId }) {
      const own = eq(ticketWaits.replyId, replyId);
      const wait = Option.getOrUndefined(Array.findFirst(former, (each) => each.replyId === replyId));
      const isSettled = wait !== undefined && wait.isFirst === isFirst && (!isFirst || wait.priority === priority);
      if (answeredAt !== null || isSettled) {
        // Whoever was answered before anybody counted is not counted.
        if (wait !== undefined && !Equal.equals(wait.answeredAt, answeredAt)) {
          yield* writer.update(ticketWaits).set({ answeredAt }).where(own);
        }
        return;
      }
      const minutes = targetOf(department.targets, usual.targets, { isFirst, priority });
      const values = {
        isFirst,
        priority,
        answeredAt,
        dueAt: minutes === null ? null : Option.getOrNull(after(usual, begunAt, Duration.minutes(minutes))),
      };
      yield* writer.delete(ticketReminders).where(eq(ticketReminders.replyId, replyId));
      yield* writer
        .insert(ticketWaits)
        .values({ replyId, ...values })
        .onConflictDoUpdate({ target: ticketWaits.replyId, set: values });
    }),
    { discard: true },
  );
});

/** Until when a ticket is to be answered, if it waits for staff and an answer is due at all. */
export const dueOf = ({ id, status }: Pick<typeof tickets, "id" | "status">): SQL =>
  sql`(select ${ticketWaits.dueAt} from ${ticketWaits}
    join ${ticketReplies} on ${ticketReplies.id} = ${ticketWaits.replyId}
    where ${ticketReplies.ticketId} = ${id} and ${ticketWaits.answeredAt} is null
      and ${status} in (select ${ticketStatuses.id} from ${ticketStatuses} where ${eq(ticketStatuses.meaning, "waiting")}))`;

const none: Kept = { inTime: 0, all: 0 };

/** How many answers were due, and came in time. Where nobody waits any more without an answer, none is counted. */
const keptByDepartment = Effect.gen(function* () {
  const { read } = yield* Database;
  const { now } = yield* Office;
  const isLate = and(
    isNull(ticketWaits.answeredAt),
    sql`${ticketWaits.dueAt} < ${sql.param(now, ticketWaits.dueAt)}`,
    eq(ticketStatuses.meaning, "waiting"),
  );
  return yield* read
    .select({
      departmentId: tickets.departmentId,
      all: count(),
      inTime: sql<number>`count(*) filter (where ${ticketWaits.answeredAt} <= ${ticketWaits.dueAt})`.mapWith(
        Number.Number,
      ),
    })
    .from(ticketWaits)
    .innerJoin(ticketReplies, eq(ticketReplies.id, ticketWaits.replyId))
    .innerJoin(tickets, eq(tickets.id, ticketReplies.ticketId))
    .innerJoin(ticketStatuses, eq(ticketStatuses.id, tickets.status))
    .where(
      and(
        isNotNull(ticketWaits.dueAt),
        gte(ticketReplies.createdAt, DateTime.subtractDuration(now, Duration.days(countedDays))),
        or(isNotNull(ticketWaits.answeredAt), isLate),
      ),
    )
    .groupBy(tickets.departmentId);
});

const readerOf = ({
  adminId,
  isForAll,
}: Pick<typeof replyReminders.$inferSelect, "adminId" | "isForAll">): ReminderReader => {
  if (adminId !== null) return { _tag: "Admin", adminId };
  return isForAll ? { _tag: "Department" } : { _tag: "Assignee" };
};

const reminderOf = ({ minutes, ...row }: typeof replyReminders.$inferSelect): ReplyReminder => ({
  minutes,
  reader: readerOf(row),
});

/** How well a department kept its times of late, and after how many minutes the first answer came on average. */
export const keptBy = Effect.fn("ReplyTimes.keptBy")(function* (id: DepartmentId) {
  const { read } = yield* Database;
  const { now } = yield* Office;
  const [found] = yield* read
    .select({
      firstReply:
        sql`round(avg(extract(epoch from ${ticketWaits.answeredAt} - ${ticketReplies.createdAt})) / 60)`.mapWith(
          Number.Number,
        ),
    })
    .from(ticketWaits)
    .innerJoin(ticketReplies, eq(ticketReplies.id, ticketWaits.replyId))
    .innerJoin(tickets, eq(tickets.id, ticketReplies.ticketId))
    .where(
      and(
        eq(tickets.departmentId, id),
        eq(ticketWaits.isFirst, true),
        isNotNull(ticketWaits.answeredAt),
        gte(ticketReplies.createdAt, DateTime.subtractDuration(now, Duration.days(countedDays))),
      ),
    );
  const kept = Array.findFirst(yield* keptByDepartment, ({ departmentId }) => departmentId === id);
  return {
    firstReply: found?.firstReply ?? null,
    kept: Option.match(kept, { onNone: () => none, onSome: Struct.pick(["inTime", "all"]) }),
  };
});

/** What the operator has said, and how well it is kept. */
export const view = Effect.gen(function* () {
  const { read } = yield* Database;
  const { timeZone, ...said } = yield* rules;
  const kept = yield* keptByDepartment;
  const found = yield* read.query.departments.findMany({
    orderBy: { position: "asc", id: "asc" },
    columns: { id: true, name: true, targets: true },
  });
  const reminders = yield* read.query.replyReminders.findMany({ orderBy: { minutes: "asc", id: "asc" } });
  return {
    ...said,
    timeZone: DateTime.zoneToString(timeZone),
    kept: Array.reduce(kept, none, (sum, each) => ({ inTime: sum.inTime + each.inTime, all: sum.all + each.all })),
    departments: Array.map(found, (department) => ({
      ...department,
      kept: pipe(
        Array.findFirst(kept, ({ departmentId }) => departmentId === department.id),
        Option.map(Struct.pick(["inTime", "all"])),
        Option.getOrElse(() => none),
      ),
    })),
    reminders: Array.map(reminders, reminderOf),
  } satisfies ReplyTimesView;
}).pipe(Effect.withSpan("ReplyTimes.view"));

/** Says it anew. Whoever waits already is answered as it was said before. */
export const save = Effect.fn("ReplyTimes.save")(function* ({
  departments: exceptions,
  reminders,
  ...said
}: ReplyTimesInput) {
  const writer = yield* Writer;
  yield* writer.insert(replyTimes).values(said).onConflictDoUpdate({ target: replyTimes.id, set: said });
  yield* writer.update(departments).set({ targets: noTargets });
  yield* Effect.forEach(
    exceptions,
    ({ id, targets }) =>
      asked(
        first(
          writer.update(departments).set({ targets }).where(eq(departments.id, id)).returning({ id: departments.id }),
        ),
      ),
    { discard: true },
  );
  // One that stays is known by what it says, so that nobody is reminded twice.
  const former = yield* writer.select().from(replyReminders);
  const gone = Array.filter(former, (row) => !Array.some(reminders, (each) => Equal.equals(each, reminderOf(row))));
  yield* writer.delete(replyReminders).where(inArray(replyReminders.id, Array.map(gone, Struct.get("id"))));
  if (Array.isReadonlyArrayNonEmpty(reminders)) {
    yield* writer
      .insert(replyReminders)
      .values(
        Array.map(reminders, ({ minutes, reader }) => ({
          minutes,
          isForAll: reader._tag === "Department",
          adminId: reader._tag === "Admin" ? reader.adminId : null,
        })),
      )
      .onConflictDoNothing();
  }
  const { messages } = yield* officeWording;
  yield* audit({ _tag: "RecordSaved", record: "settings", name: messages.settings.replyTimes });
});

/** When somebody is there to answer, if the operator tells customers. */
export const hours = Effect.gen(function* () {
  const { today } = yield* Office;
  const { restDays, showsHours, timeZone, week } = yield* rules;
  if (!showsHours) return null;
  return {
    week,
    timeZone: DateTime.zoneToString(timeZone),
    restDays: Array.filter(restDays, ({ day }) => day >= today && day <= addDays(today, daysAhead)),
  } satisfies SupportHours;
}).pipe(Effect.withSpan("ReplyTimes.hours"));

/** What was due so much working time before now, or is due so much after now, is due by this moment. */
const momentOf = Effect.fnUntraced(function* (minutes: number) {
  const { now } = yield* Office;
  const time = yield* rules;
  const distance = Duration.minutes(Math.abs(minutes));
  return minutes < 0 ? after(time, now, distance) : before(time, now, distance);
});

/** Of which answers somebody is to be reminded now, or of that one message. */
export const unreminded = Effect.fn("ReplyTimes.unreminded")(function* (only?: TicketReplyId) {
  const { read } = yield* Database;
  const reminders = yield* read.query.replyReminders.findMany({ orderBy: { minutes: "asc", id: "asc" } });
  const found = yield* Effect.forEach(
    reminders,
    Effect.fnUntraced(function* (reminder) {
      const moment = yield* momentOf(reminder.minutes);
      if (Option.isNone(moment)) return [];
      const waits = yield* read
        .select({ ticketId: tickets.id, replyId: ticketWaits.replyId, dueAt: ticketWaits.dueAt })
        .from(ticketWaits)
        .innerJoin(ticketReplies, eq(ticketReplies.id, ticketWaits.replyId))
        .innerJoin(tickets, eq(tickets.id, ticketReplies.ticketId))
        .innerJoin(ticketStatuses, eq(ticketStatuses.id, tickets.status))
        .where(
          and(
            only === undefined ? undefined : eq(ticketWaits.replyId, only),
            isNull(ticketWaits.answeredAt),
            lte(ticketWaits.dueAt, moment.value),
            eq(ticketStatuses.meaning, "waiting"),
            notInArray(
              ticketWaits.replyId,
              read
                .select({ id: ticketReminders.replyId })
                .from(ticketReminders)
                .where(eq(ticketReminders.reminderId, reminder.id)),
            ),
          ),
        )
        .orderBy(ticketWaits.dueAt, ticketWaits.replyId);
      return Array.flatMap(waits, ({ dueAt, ...wait }) =>
        dueAt === null ? [] : [{ ...wait, dueAt, reminderId: reminder.id, reader: readerOf(reminder) }],
      );
    }),
  );
  return Array.flatten(found);
});
export type Unreminded = Effect.Success<ReturnType<typeof unreminded>>[number];

/** Writes down that somebody is reminded of an answer, which happens once. */
export const remember = ({ reminderId, replyId }: Unreminded) =>
  Writer.use((writer) => writer.insert(ticketReminders).values({ replyId, reminderId }));
