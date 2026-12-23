/** What the staff have to do. */
import { Schema } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { AdminId, DomainId, TodoId } from "./Ids.ts";
import { DomainJob } from "./Job.ts";
import { HostName, Line, Notes } from "./Text.ts";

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

/** How far a to-do is, and nothing else of it. */
export const TodoProgress = Schema.Struct({ status: TodoStatus });

/** An administrator by name. */
export const Colleague = Schema.Struct({ id: AdminId, name: Schema.String });

export const TodoView = Schema.Struct({
  ...TodoInput.fields,
  id: TodoId,
  assignee: Schema.NullOr(Colleague),
  /** The domain, if wsctl wrote this down because it cannot do it. */
  domain: Schema.NullOr(Schema.Struct({ id: DomainId, name: HostName })),
  createdAt: Schema.DateTimeUtc,
});
export type TodoView = typeof TodoView.Type;

export const TodoFilter = Schema.Struct({
  /** Without this, everything that is not done. */
  status: Schema.optionalKey(TodoStatus),
  /** Only what is given to the one who asks, or to nobody. */
  whose: Schema.optionalKey(Schema.Literal("mine")),
  before: Schema.optionalKey(TodoId),
});
export type TodoFilter = typeof TodoFilter.Type;
