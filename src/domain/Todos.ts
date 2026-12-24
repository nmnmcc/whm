/** What the staff have to do. */
import { Schema, Struct } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { DueBy } from "./DueBy.ts";
import { AdminId, TodoId, TodoStepId } from "./Ids.ts";
import { DomainJob } from "./Job.ts";
import { RecordId, Related } from "./Matter.ts";
import { Hit } from "./Search.ts";
import { some } from "./Several.ts";
import { Colleague } from "./Support.ts";
import { Line, Notes, OptionalLine } from "./Text.ts";
import { WhoseWork } from "./Workbench.ts";

/** What somebody has to do about a domain if no registrar does it. */
export const HandWork = DomainJob.pick(["register", "transfer", "renew"]);
export type HandWork = typeof HandWork.Type;
export const isHandWork = Schema.is(HandWork);

/** One of the things that a to-do consists of. One that is new has no ID yet. */
export const TodoStepInput = Schema.Struct({ id: Schema.optionalKey(TodoStepId), title: Line });
export type TodoStepInput = typeof TodoStepInput.Type;

export const TodoInput = Schema.Struct({
  title: Line,
  text: Notes,
  dueOn: Schema.NullOr(CalendarDate),
  /** Who does it. Everyone looks after what is given to nobody. */
  assigneeId: Schema.NullOr(AdminId),
  /**
   * The record that it is about. What wsctl wrote down itself stays about its domain, and somebody who may not see the
   * record that is there cannot take it away.
   */
  about: Schema.NullOr(Related),
  /** All of its steps, in their order. */
  steps: Schema.Array(TodoStepInput).check(Schema.isMaxLength(100)),
});
export type TodoInput = typeof TodoInput.Type;

/** Whether some to-dos are done, which is the same for all of them. */
export const TodosDone = Schema.Struct({ todos: some(TodoId), isDone: Schema.Boolean });
export type TodosDone = typeof TodosDone.Type;

export const StepDone = Schema.Struct({ isDone: Schema.Boolean });

export const TodoStep = Schema.Struct({ id: TodoStepId, title: Line, doneAt: Schema.NullOr(Schema.DateTimeUtc) });
export type TodoStep = typeof TodoStep.Type;

export const TodoView = Schema.Struct({
  ...Struct.omit(TodoInput.fields, ["about", "assigneeId", "steps"]),
  id: TodoId,
  assignee: Schema.NullOr(Colleague),
  /** What it is about, as far as the one who asks may see that. */
  about: Schema.NullOr(Hit),
  /** Whether wsctl wrote this down, because it cannot do it itself. */
  isLeft: Schema.Boolean,
  /** Who wrote it down, if that was somebody who is still there. */
  author: Schema.NullOr(Colleague),
  steps: Schema.Array(TodoStep),
  /** When it was done, if it is. */
  doneAt: Schema.NullOr(Schema.DateTimeUtc),
  createdAt: Schema.DateTimeUtc,
});
export type TodoView = typeof TodoView.Type;

export const TodoFilter = Schema.Struct({
  /** Each of these words has to be in it. */
  search: Schema.optionalKey(OptionalLine),
  /** Without this, everything that is not done. */
  state: Schema.optionalKey(Schema.Literal("done")),
  assignee: Schema.optionalKey(WhoseWork),
  due: Schema.optionalKey(DueBy),
  /** Only what wsctl wrote down itself, or only what a colleague did. */
  source: Schema.optionalKey(Schema.Literals(["system", "staff"])),
  /** Only what is about the record with this ID. */
  about: Schema.optionalKey(RecordId),
  before: Schema.optionalKey(TodoId),
});
export type TodoFilter = typeof TodoFilter.Type;
