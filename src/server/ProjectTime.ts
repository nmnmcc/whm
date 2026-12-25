/**
 * The time that staff work on projects: timers that run while they work, time
 * that they enter afterwards, and the billable items that it becomes. Each
 * member of staff has one timer at most, and time that was billed stays as it
 * was billed.
 */
import { eq, inArray } from "drizzle-orm";
import { Array, DateTime, Effect, Record, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { costOf, type Worth } from "#domain/Billables";
import * as CalendarDate from "#domain/CalendarDate";
import { NotFound } from "#domain/Errors";
import type { ProjectId, TimeEntryId } from "#domain/Ids";
import {
  hoursOf,
  limitOf,
  minutesBetween,
  type TimeBilling,
  type TimeInput,
  type TimerInput,
  type TimeSpan,
} from "#domain/Projects";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { given } from "./database/Search.ts";
import { refuse } from "./Ledger.ts";
import { accountMoney, accountWording, asked, first, known, Office, withAccount } from "./Operation.ts";
import {
  billedOf,
  locked,
  type Member,
  minutesOf,
  named,
  ownOrEditor,
  type Project,
  record,
  seenBy,
  switchedOn,
  taskOf,
} from "./Projects.ts";
import { worker } from "./ProjectStaff.ts";
import * as Renewals from "./Renewals.ts";

const { admins, timeEntries } = tables;

/** The day of the operator on which a moment is. */
const dayOf = (moment: DateTime.Utc) =>
  Effect.map(Office, ({ settings }) => CalendarDate.ofInstant(DateTime.setZone(moment, settings.timeZone)));

/** Time as it is kept, which has not come yet at the earliest now. */
const kept = Effect.fnUntraced(function* (span: TimeSpan) {
  const { now, today } = yield* Office;
  if (span._tag === "Day") {
    if (CalendarDate.isAfter(span.day, today)) return yield* refuse("time_in_future");
    return { workedOn: span.day, startedAt: null, minutes: span.minutes };
  }
  const { endedAt, startedAt } = span;
  if (DateTime.isGreaterThan(endedAt, now)) return yield* refuse("time_in_future");
  return { workedOn: yield* dayOf(startedAt), startedAt, minutes: minutesBetween(startedAt, endedAt) };
});

/** What is entered, if whoever has worked may work on the project, and the task is one of it. */
const fitting = Effect.fnUntraced(function* (project: Project, { span, ...input }: TimeInput) {
  yield* worker(input.adminId);
  if (input.taskId !== null) yield* taskOf(project, input.taskId);
  return { ...input, ...(yield* kept(span)) };
});

/**
 * Ends the timer of somebody, on whatever they work. They are locked until the operation ends, so that a timer that they
 * start in two windows at once runs once.
 */
const ended = Effect.fnUntraced(function* ({ id: adminId }: Member, on?: ProjectId) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  yield* writer.select({ id: admins.id }).from(admins).where(eq(admins.id, adminId)).for("no key update");
  const running = yield* writer.query.timeEntries.findFirst({
    where: { adminId, minutes: { isNull: true }, projectId: given(on) },
  });
  if (running === undefined || running.startedAt === null) return null;
  const { id, projectId, startedAt } = running;
  const minutes = minutesBetween(startedAt, now);
  const it = eq(timeEntries.id, id);
  // One that ran for no minute has counted nothing.
  yield* minutes === 0 ? writer.delete(timeEntries).where(it) : writer.update(timeEntries).set({ minutes }).where(it);
  return { projectId, minutes };
});

/**
 * Begins to count the time that whoever acts works on a project, perhaps on one of its tasks. They work on one thing at
 * a time, so their timer on another ends.
 */
export const start = Effect.fn("ProjectTime.start")(function* (id: ProjectId, { taskId }: TimerInput, member: Member) {
  const writer = yield* Writer;
  const { now, today } = yield* Office;
  const project = yield* locked(id, member);
  if (taskId !== null) yield* taskOf(project, taskId);
  const before = yield* ended(member);
  if (before !== null) {
    const other = yield* asked(writer.query.projects.findFirst({ where: { id: before.projectId } }));
    yield* record(other, { _tag: "TimerStopped", ...named(other), minutes: before.minutes });
  }
  yield* writer
    .insert(timeEntries)
    .values({ projectId: id, taskId, adminId: member.id, workedOn: today, startedAt: now });
  yield* record(project, { _tag: "TimerStarted", ...named(project) });
});

/** Stops the timer of whoever acts on a project. */
export const stop = Effect.fn("ProjectTime.stop")(function* (id: ProjectId, member: Member) {
  const project = yield* locked(id, member);
  const entry = yield* ended(member, id);
  if (entry === null) return yield* new NotFound();
  return yield* record(project, { _tag: "TimerStopped", ...named(project), minutes: entry.minutes });
});

/** Records time that was worked. Only those who may edit projects can do so for others. */
export const enter = Effect.fn("ProjectTime.enter")(function* (id: ProjectId, input: TimeInput, member: Member) {
  const writer = yield* Writer;
  const project = yield* locked(id, member);
  yield* ownOrEditor(member, [input.adminId]);
  const entry = yield* fitting(project, input);
  const { id: entryId } = yield* known(
    first(
      writer
        .insert(timeEntries)
        .values({ ...entry, projectId: id })
        .returning({ id: timeEntries.id }),
    ),
  );
  yield* record(project, { _tag: "TimeEntered", ...named(project), minutes: entry.minutes });
  return entryId;
});

/** Time that can still change: it has ended, and it was not billed. */
const changeable = Effect.fnUntraced(function* (project: Project, entryId: TimeEntryId, member: Member) {
  const writer = yield* Writer;
  const entry = yield* asked(writer.query.timeEntries.findFirst({ where: { id: entryId, projectId: project.id } }));
  yield* ownOrEditor(member, [entry.adminId]);
  if (entry.billableId !== null) return yield* refuse("time_entries_billed");
  return entry;
});

export const edit = Effect.fn("ProjectTime.edit")(function* (
  id: ProjectId,
  entryId: TimeEntryId,
  input: TimeInput,
  member: Member,
) {
  const writer = yield* Writer;
  const project = yield* locked(id, member);
  const entry = yield* changeable(project, entryId, member);
  if (entry.minutes === null) return yield* refuse("time_running");
  yield* ownOrEditor(member, [input.adminId]);
  yield* writer
    .update(timeEntries)
    .set(yield* fitting(project, input))
    .where(eq(timeEntries.id, entryId));
  return yield* record(project, { _tag: "TimeEdited", ...named(project) });
});

/** Removes time that was not billed, or a timer that runs, which then counts nothing. */
export const remove = Effect.fn("ProjectTime.remove")(function* (id: ProjectId, entryId: TimeEntryId, member: Member) {
  const writer = yield* Writer;
  const project = yield* locked(id, member);
  yield* changeable(project, entryId, member);
  yield* writer.delete(timeEntries).where(eq(timeEntries.id, entryId));
  yield* record(project, { _tag: "TimeRemoved", ...named(project) });
});

/**
 * Makes billable items of time that has ended: one for each task, at a rate
 * per hour. They are invoiced at once, with the next invoice of the customer,
 * or when staff decide.
 */
export const bill = Effect.fn("ProjectTime.bill")(function* (
  id: ProjectId,
  { entries, invoicing, rate, taxable }: TimeBilling,
  member: Member,
) {
  yield* switchedOn;
  const { read } = yield* Database;
  // The lock of the customer comes before that of the project.
  const { customerId } = yield* asked(
    read.query.projects.findFirst({ where: { id, ...seenBy(member) }, columns: { customerId: true } }),
  );
  if (customerId === null) return yield* refuse("project_without_customer");
  return yield* withAccount(customerId)(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const project = yield* locked(id, member);
      if (project.customerId !== customerId) return yield* refuse("project_other_customer");
      if (project.terms._tag !== "Hours") return yield* refuse("project_not_hourly");
      const found = yield* writer.query.timeEntries.findMany({
        where: { projectId: id, id: { in: [...entries] } },
        with: { task: { columns: { title: true } } },
      });
      if (found.length !== entries.length) return yield* new NotFound();
      if (Array.some(found, (entry) => entry.minutes === null)) return yield* refuse("time_running");
      if (Array.some(found, (entry) => !entry.isCharged)) return yield* refuse("time_free");
      if (Array.some(found, (entry) => entry.billableId !== null)) return yield* refuse("time_entries_billed");
      const { messages } = yield* accountWording;
      const groups = Record.values(Array.groupBy(found, (entry): string => entry.taskId ?? ""));
      const items = Array.map(groups, (group) => {
        const task = group[0].task;
        const worth: Worth = { _tag: "Hours", hours: hoursOf(minutesOf(group)), rate };
        return {
          description: task === null ? project.title : messages.invoice.projectTask(project.title, task.title),
          worth,
          taxable,
        };
      });
      const amount = Amount.sumAll(Array.map(items, ({ worth }) => costOf(worth)));
      const limit = limitOf(project);
      if (limit !== null && Amount.sum((yield* billedOf([id]))(id).billed, amount) > limit) {
        return yield* refuse("agreed_limit");
      }
      const billables = yield* Renewals.charge(items, invoicing);
      yield* Effect.forEach(Array.zip(groups, billables), ([group, billableId]) =>
        writer
          .update(timeEntries)
          .set({ billableId })
          .where(inArray(timeEntries.id, Array.map(group, Struct.get("id")))),
      );
      return yield* record(project, {
        _tag: "TimeBilled",
        ...named(project),
        minutes: minutesOf(found),
        amount: yield* accountMoney(amount),
      });
    }),
  );
});
