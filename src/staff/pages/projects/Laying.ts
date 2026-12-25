/**
 * The tasks of a new project. A task list lays them out from the day on which the project begins, and staff change what
 * they like. Each task keeps what the list has said of it, so that the days move along with the start until somebody
 * writes one.
 */
import { Array, Option, Schema } from "effect";

import { CalendarDate } from "#domain/CalendarDate";
import { dueOf, lastDay, TaskInput, TaskListItem, type Workdays } from "#domain/Projects";

const { dueOn, title } = TaskInput.fields;

export const PlannedTask = Schema.Struct({
  title,
  dueOn,
  /** Whom the list has given it to, unless that is whoever is responsible for the project. */
  assigneeId: TaskListItem.fields.assigneeId,
  listed: Schema.NullOr(
    Schema.Struct({ title: Schema.String, days: TaskListItem.fields.days, dueOn: Schema.NullOr(Schema.String) }),
  ),
});
export type PlannedTask = typeof PlannedTask.Encoded;

export const blankTask: PlannedTask = { title: "", dueOn: null, assigneeId: null, listed: null };

export interface Plan {
  /** What stands in the field, which may be no day yet. */
  readonly startsOn: string;
  readonly dueOn: string | null;
  readonly tasks: ReadonlyArray<PlannedTask>;
}

const decodeDay = Schema.decodeOption(CalendarDate);

/** When a task of a list is due, or null as long as nobody knows when the project begins. */
const dayFrom = (days: number | null, startsOn: string, time: Workdays): string | null =>
  Option.getOrNull(Option.map(decodeDay(startsOn), (start) => dueOf({ days }, start, time)));

/** The last day that a list has given to one of the tasks. */
const lastListed = (tasks: Plan["tasks"]): string | null =>
  lastDay(Array.map(tasks, ({ listed }) => listed?.dueOn ?? null));

/** The project is due with its last task, unless staff have written another day. */
const planned = (before: Plan, startsOn: string, tasks: Plan["tasks"]): Plan => ({
  startsOn,
  dueOn: before.dueOn === lastListed(before.tasks) ? lastListed(tasks) : before.dueOn,
  tasks,
});

/** The plan if the project begins on another day. */
export const beginningOn = (plan: Plan, startsOn: string, time: Workdays): Plan =>
  Option.isNone(decodeDay(startsOn))
    ? { ...plan, startsOn }
    : planned(
        plan,
        startsOn,
        Array.map(plan.tasks, (task) => {
          if (task.listed === null) return task;
          const day = dayFrom(task.listed.days, startsOn, time);
          const listed = { ...task.listed, dueOn: day };
          return { ...task, listed, dueOn: task.dueOn === task.listed.dueOn ? day : task.dueOn };
        }),
      );

const isAsListed = ({ dueOn: day, listed, title: name }: PlannedTask) =>
  listed !== null && name === listed.title && day === listed.dueOn;

/** The plan with the tasks of another list in place of the former ones. What staff have written or changed stays. */
export const following = (plan: Plan, tasks: ReadonlyArray<TaskListItem>, time: Workdays): Plan =>
  planned(plan, plan.startsOn, [
    ...Array.map(tasks, ({ assigneeId, days, title: name }): PlannedTask => {
      const day = dayFrom(days, plan.startsOn, time);
      return { title: name, dueOn: day, assigneeId, listed: { title: name, days, dueOn: day } };
    }),
    ...Array.map(
      Array.filter(plan.tasks, (task) => task.title !== "" && !isAsListed(task)),
      (task) => ({ ...task, listed: null }),
    ),
  ]);
