/** What the staff have to do. */
import { Schema } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { AdminId, TodoId } from "./Ids.ts";
import { DomainJob } from "./Job.ts";
import { RecordId, Related } from "./Matter.ts";
import { Hit } from "./Search.ts";
import { some } from "./Several.ts";
import { Line, Notes } from "./Text.ts";

export const TodoStatus = Schema.Literals(["new", "pending", "in_progress", "postponed", "done"]);
export type TodoStatus = typeof TodoStatus.Type;

/** What somebody has to do about a domain if no registrar does it. */
export const HandWork = DomainJob.pick(["register", "transfer", "renew"]);
export type HandWork = typeof HandWork.Type;
export const isHandWork = Schema.is(HandWork);

export const TodoInput = Schema.Struct({
  title: Line,
  text: Notes,
  dueOn: Schema.NullOr(CalendarDate),
  /** Who does it. Everyone looks after what is given to nobody. */
  assigneeId: Schema.NullOr(AdminId),
  status: TodoStatus,
});
export type TodoInput = typeof TodoInput.Type;

/** One of the things that a to-do consists of. */
const StepInput = Schema.Struct({ title: Line, isDone: Schema.Boolean });

/** All steps of a to-do, in their order. */
export const TodoSteps = Schema.Struct({ steps: Schema.Array(StepInput).check(Schema.isMaxLength(100)) });
export type TodoSteps = typeof TodoSteps.Type;

export const TodoStep = Schema.Struct({ title: Line, doneAt: Schema.NullOr(Schema.DateTimeUtc) });
export type TodoStep = typeof TodoStep.Type;

/** A to-do that is written down now. What it is about stays the same as long as it is there. */
export const NewTodo = Schema.Struct({
  ...TodoInput.fields,
  /** The record that it is about, which shows it while it is not done. */
  about: Schema.optionalKey(Schema.NullOr(Related)),
  steps: Schema.optionalKey(TodoSteps.fields.steps),
});
export type NewTodo = typeof NewTodo.Type;

/** How far a to-do is, and nothing else of it. */
export const TodoProgress = Schema.Struct({ status: TodoStatus });

/** How far some to-dos are, which is the same for all of them. */
export const TodosProgress = Schema.Struct({ todos: some(TodoId), ...TodoProgress.fields });
export type TodosProgress = typeof TodosProgress.Type;

/** An administrator by name. */
export const Colleague = Schema.Struct({ id: AdminId, name: Schema.String });

export const TodoView = Schema.Struct({
  ...TodoInput.fields,
  id: TodoId,
  assignee: Schema.NullOr(Colleague),
  /** What it is about, as far as the one who asks may see that. */
  about: Schema.NullOr(Hit),
  /** Whether wsctl wrote this down, because it cannot do it itself. */
  isLeft: Schema.Boolean,
  steps: Schema.Array(TodoStep),
  createdAt: Schema.DateTimeUtc,
});
export type TodoView = typeof TodoView.Type;

export const TodoFilter = Schema.Struct({
  /** Without this, everything that is not done. */
  status: Schema.optionalKey(TodoStatus),
  /** Only what is given to the one who asks, or to nobody. */
  whose: Schema.optionalKey(Schema.Literal("mine")),
  /** Only what is about the record with this ID. */
  about: Schema.optionalKey(RecordId),
  before: Schema.optionalKey(TodoId),
});
export type TodoFilter = typeof TodoFilter.Type;
