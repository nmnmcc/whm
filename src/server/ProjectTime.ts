/**
 * The time that staff work on projects: timers that run while they work, time
 * that they enter afterwards, and the billable items that it becomes. Each
 * member of staff has one timer at most, and time that was billed stays as it
 * was billed.
 */
import { and, eq, gte, inArray, isNull } from "drizzle-orm";
import { Array, DateTime, Effect, Record, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { costOf, type Worth } from "#domain/Billables";
import { NotFound } from "#domain/Errors";
import type { ProjectId, TimeEntryId } from "#domain/Ids";
import { hoursOf, limitOf, minutesBetween, type TimeBilling, type TimeInput, type TimerInput } from "#domain/Projects";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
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

const fitting = Effect.fnUntraced(function* (project: Project, { adminId, endedAt, taskId }: TimeInput) {
  const { now } = yield* Office;
  yield* worker(adminId);
  if (taskId !== null) yield* taskOf(project, taskId);
  return DateTime.isGreaterThan(endedAt, now) ? yield* refuse("time_in_future") : undefined;
});

/**
 * Ends the timer of somebody, on whatever they work. They are locked until the operation ends, so that a timer that they
 * start in two windows at once runs once.
 */
const ended = Effect.fnUntraced(function* ({ id: adminId }: Member, on?: ProjectId) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  yield* writer.select({ id: admins.id }).from(admins).where(eq(admins.id, adminId)).for("no key update");
  const running = and(
    eq(timeEntries.adminId, adminId),
    isNull(timeEntries.endedAt),
    on === undefined ? undefined : eq(timeEntries.projectId, on),
  );
  // One that ran for no time has counted nothing.
  const empty = yield* writer
    .delete(timeEntries)
    .where(and(running, gte(timeEntries.startedAt, now)))
    .returning();
  return [...empty, ...(yield* writer.update(timeEntries).set({ endedAt: now }).where(running).returning())];
});

/**
 * Begins to count the time that whoever acts works on a project, perhaps on one of its tasks. They work on one thing at
 * a time, so their timer on another ends.
 */
export const start = Effect.fn("ProjectTime.start")(function* (id: ProjectId, { taskId }: TimerInput, member: Member) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const project = yield* locked(id, member);
  if (taskId !== null) yield* taskOf(project, taskId);
  yield* Effect.forEach(
    yield* ended(member),
    Effect.fnUntraced(function* ({ projectId, startedAt }) {
      const other = yield* asked(writer.query.projects.findFirst({ where: { id: projectId } }));
      yield* record(other, { _tag: "TimerStopped", ...named(other), minutes: minutesBetween(startedAt, now) });
    }),
    { discard: true },
  );
  yield* writer.insert(timeEntries).values({ projectId: id, taskId, adminId: member.id, startedAt: now });
  yield* record(project, { _tag: "TimerStarted", ...named(project) });
});

/** Stops the timer of whoever acts on a project. */
export const stop = Effect.fn("ProjectTime.stop")(function* (id: ProjectId, member: Member) {
  const { now } = yield* Office;
  const project = yield* locked(id, member);
  const [entry] = yield* ended(member, id);
  if (entry === undefined) return yield* new NotFound();
  return yield* record(project, {
    _tag: "TimerStopped",
    ...named(project),
    minutes: minutesBetween(entry.startedAt, now),
  });
});

/** Records time that was worked. Only those who may edit projects can do so for others. */
export const enter = Effect.fn("ProjectTime.enter")(function* (id: ProjectId, input: TimeInput, member: Member) {
  const writer = yield* Writer;
  const project = yield* locked(id, member);
  yield* ownOrEditor(member, [input.adminId]);
  yield* fitting(project, input);
  const { id: entryId } = yield* known(
    first(
      writer
        .insert(timeEntries)
        .values({ ...input, projectId: id })
        .returning({ id: timeEntries.id }),
    ),
  );
  yield* record(project, {
    _tag: "TimeEntered",
    ...named(project),
    minutes: minutesBetween(input.startedAt, input.endedAt),
  });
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
  if (entry.endedAt === null) return yield* refuse("time_running");
  yield* ownOrEditor(member, [input.adminId]);
  yield* fitting(project, input);
  yield* writer.update(timeEntries).set(input).where(eq(timeEntries.id, entryId));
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
      if (Array.some(found, (entry) => entry.endedAt === null)) return yield* refuse("time_running");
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
